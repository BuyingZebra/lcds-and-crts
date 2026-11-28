/* The room around the screen: an HDRI, reflected in the glass.
 *
 * Set up as in Blender: the screen lies on the ground plane facing +Z (up), the
 * HDRI is the world around it at its original orientation, and the only control
 * spins the world about Z. The glass mirrors the room: each point shows the
 * room's radiance in the mirror direction, weighted by Fresnel reflectance.
 *
 *   loadRoom(url)            a room (optics/rooms/<name>.json and its .hdr)
 *   createEnvTexture(gl, r)  the room on one GPU context
 *   ENV_GLSL                 envRadiance(dir): the room's light from a direction
 *   bindEnv(gpu, p, ...)     its uniforms
 *   ENV_CAMERA, envEye(...)  where the eye is, for the reflections
 *
 * Units: the room's radiance times pi over its irradiance on an upward-facing
 * surface, per channel, so a white diffuser lying where the screen is shows 1:
 * the same scale as everything else the screens draw (relative to a white
 * diffuser under the same light; white-balanced to the room).
 *
 * The room file holds only the part of the HDRI the glass can mirror: the dome
 * within radius_deg of straight up, in an azimuthal-equidistant projection (the
 * centre straight up, distance from it the angle from the zenith). */

/** The eye for the reflections: 300 mm from the screen's centre, tilted 25 degrees
 * from straight above toward the screen's bottom edge, like looking at a device on a
 * desk in front of you. A fixed choice (straight above, the glass mirrors only the
 * ceiling within 12 degrees of the zenith, missing the room's lights). */
export const ENV_CAMERA = Object.freeze({tiltDeg: 25, distanceMm: 300});

/** The eye's position (screen mm: x right, y down, z out of the glass) for a surface
 * whose centre is at (cx, cy). */
export function envEye(cx, cy) {
 const t = ENV_CAMERA.tiltDeg * Math.PI / 180, D = ENV_CAMERA.distanceMm;
 return [cx, cy + D * Math.sin(t), D * Math.cos(t)];
}


// ===========================================================================
// Reading the room
// ===========================================================================

/** Radiance .hdr (RGBE, new-style run-length scanlines) to floats. */
export function parseHDR(buffer) {
 const bytes = new Uint8Array(buffer);
 let pos = 0, w = 0, h = 0;
 const line = () => { let s = ''; while (pos < bytes.length && bytes[pos] !== 10) s += String.fromCharCode(bytes[pos++]); pos++; return s; };
 for (;;) {
  const l = line();
  if (pos >= bytes.length) throw new Error('Not a Radiance .hdr file');
  const m = /^-Y (\d+) \+X (\d+)$/.exec(l);
  if (m) { h = +m[1]; w = +m[2]; break; }
 }
 const out = new Float32Array(w * h * 4), row = new Uint8Array(w * 4);
 for (let y = 0; y < h; y++) {
  if (bytes[pos] === 2 && bytes[pos + 1] === 2 && ((bytes[pos + 2] << 8) | bytes[pos + 3]) === w) {
   pos += 4;
   for (let c = 0; c < 4; c++) {
    for (let x = 0; x < w;) {
     let n = bytes[pos++];
     if (n > 128) { n -= 128; const v = bytes[pos++]; for (let k = 0; k < n; k++) row[(x++) * 4 + c] = v; }
     else for (let k = 0; k < n; k++) row[(x++) * 4 + c] = bytes[pos++];
    }
   }
  } else {
   row.set(bytes.subarray(pos, pos + w * 4));
   pos += w * 4;
  }
  for (let x = 0; x < w; x++) {
   const e = row[x * 4 + 3], f = e ? Math.pow(2, e - 136) : 0, o = (y * w + x) * 4;
   out[o] = row[x * 4] * f; out[o + 1] = row[x * 4 + 1] * f; out[o + 2] = row[x * 4 + 2] * f; out[o + 3] = 1;
  }
 }
 return {width: w, height: h, data: out};
}

/** Float to half float (for an RGBA16F texture, which every WebGL2 can filter). */
function toHalf(values) {
 const out = new Uint16Array(values.length), f = new Float32Array(1), i = new Uint32Array(f.buffer);
 for (let k = 0; k < values.length; k++) {
  f[0] = values[k];
  const x = i[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = x & 0x7fffff;
  out[k] = e <= 0 ? sign : e >= 31 ? sign | 0x7bff : sign | (e << 10) | ((m + 0x1000) >>> 13);
 }
 return out;
}

/** A room: its description (json) and its dome image, as half floats ready for the GPU. */
export async function loadRoom(jsonUrl) {
 const meta = await (await fetch(jsonUrl)).json();
 const image = parseHDR(await (await fetch(new URL(meta.file, jsonUrl))).arrayBuffer());
 return Object.freeze({
  ...meta, width: image.width, height: image.height, half: toHalf(image.data),
  radiusRad: meta.radius_deg * Math.PI / 180,
  /** pi over the irradiance on an upward surface, per channel: radiance to diffuser units. */
  scale: meta.irradiance_up_rgb.map(e => Math.PI / e)
 });
}

/** The room's dome on a GPU context: linear filtering, clamped at its rim. */
export function createEnvTexture(gl, room) {
 const tex = gl.createTexture();
 gl.bindTexture(gl.TEXTURE_2D, tex);
 gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, room.width, room.height, 0, gl.RGBA, gl.HALF_FLOAT, room.half);
 for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
  gl.texParameteri(gl.TEXTURE_2D, k, v);
 return tex;
}


// ===========================================================================
// On the GPU
// ===========================================================================

/** envRadiance(d): the room's light arriving from direction d (screen axes: x right,
 * y down, z out of the glass, which is up), in diffuser units. uEnvOn false: no room. */
export const ENV_GLSL = `
uniform sampler2D uEnv;uniform bool uEnvOn;uniform float uEnvRadius,uEnvSpin,uEnvGain;uniform vec3 uEnvScale,uEnvEye;
vec3 envRadiance(vec3 d){
 vec3 w=vec3(d.x,-d.y,d.z);                                   // screen axes to the world's (y north, z up)
 float t=acos(clamp(w.z,-1.0,1.0)),lon=atan(w.y,w.x)-uEnvSpin;
 vec2 uv=0.5+0.5*min(t/uEnvRadius,1.0)*vec2(cos(lon),sin(lon));
 return texture(uEnv,uv).rgb*uEnvScale*uEnvGain;
}`;

/** Set the room's uniforms on a program (unit: the texture unit to use; gain 0 hides the
 * reflections: the Glare switch). */
export function bindEnv(gpu, p, unit, tex, room, spinDeg, eye, gain = 1) {
 const {gl} = gpu, on = Boolean(tex && room);
 gl.uniform1i(p.u('uEnvOn'), on ? 1 : 0);
 gpu.bind(p, unit, 'uEnv', tex);
 if (!on) return;
 gl.uniform1f(p.u('uEnvRadius'), room.radiusRad);
 gl.uniform1f(p.u('uEnvSpin'), spinDeg * Math.PI / 180);
 gl.uniform3fv(p.u('uEnvScale'), room.scale);
 gl.uniform3fv(p.u('uEnvEye'), eye);
 gl.uniform1f(p.u('uEnvGain'), gain);
}
