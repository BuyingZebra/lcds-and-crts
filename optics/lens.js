/* The screen lens of a handheld: its printed frame, its window and the power
 * light behind it, shared by every screen that sits under that lens.
 *
 *   lensGeometry(profile)        the print, the window, the active area inside the
 *                                window, the corners and the light, in millimetres
 *   createPowerLight(profile)    the power light's circuit: brightness over time
 *   createLensFrame(canvas, P)   the print drawn on the GPU: ink, the lens front's
 *                                glare and scratches, the light in its hole
 *
 * The print is fitted around the panel it frames (the DMG-01's 47 x 43 mm dots
 * on the cell screen, the vector screen's own panel), in one of the frame
 * styles in profile.lens.print.frames: the owner's design after the real lens.
 *
 * Coordinates: lens millimetres from the print's top left, x right, y down.
 * A screen under the lens is drawn at the window's size; its own millimetres
 * plus geometry.window.x/y are lens millimetres. The glare and the scratches
 * use the same eye, light and scratch set in both, so they run on across the
 * edge of the window. All values are in profile.lens.print and profile.power_led,
 * each labelled measured or assumed there. */

import {createGPU, createSurface} from '../gpu/webgl.js';
import {FRESNEL, TO_SRGB} from '../gpu/glsl.js';
import {directionVector, glareSigma, glareNorm} from './room.js';
import {SCRATCH_GLSL, lensScratches, uploadScratches, MAX_PER_CELL} from './scratches.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));


// ===========================================================================
// Geometry
// ===========================================================================

/** The lens print fitted around a panel: the active area (activeMm, the
 * driven dots; default the profile's own), an undriven strip around it inside
 * the window, and the print's borders around the window (mm), in one of the
 * profile's frame styles ('screen': the main screen, with the power light;
 * 'info': the Info tab's cell screen, even borders). Returns null for a
 * profile without a printed lens. */
export function lensGeometry(profile, activeMm = profile.panel?.active_mm, style = 'screen') {
 const print = profile.lens?.print;
 if (!print) return null;
 const frame = print.frames[style];
 if (!frame) throw new Error('No lens frame style ' + style);
 const [aw, ah] = activeMm, [sx, sy] = print.strip_mm, [bl, bt, br, bb] = frame.borders_mm;
 const ww = aw + 2 * sx, wh = ah + 2 * sy;
 const led = frame.power_light ? profile.power_led : null;
 const g = {
  style,
  print: {w: bl + ww + br, h: bt + wh + bb},
  window: {x: bl, y: bt, w: ww, h: wh},
  /** The active area in window millimetres: centred, the rest an undriven strip. */
  active: {x: sx, y: sy, w: aw, h: ah},
  /** All four corners the same, no larger than the narrowest border allows. */
  cornerMm: Math.min(print.corner_mm, bl, bt, br, bb),
  ink: print.ink_reflectance,
  /** The power light, centred in the left border, below the window's top; its label under it. */
  led: led ? {x: bl / 2, y: bt + led.below_window_top_mm, d: led.diameter_mm, label: led.label ?? null} : null
 };
 if (g.led && g.led.d >= bl) throw new Error('The power light does not fit in the left border.');
 return Object.freeze(g);
}

/** The window's centre in lens millimetres: where the eye looks from. */
export const windowCentre = g => [g.window.x + g.window.w / 2, g.window.y + g.window.h / 2];

/** True when a point (window mm) lies on the driven 160 x 144 area, not the undriven strip. */
export function onActiveArea(g, xMm, yMm) {
 const a = g.active;
 return xMm >= a.x && xMm < a.x + a.w && yMm >= a.y && yMm < a.y + a.h;
}


// ===========================================================================
// The power light
// ===========================================================================

/** The power light's circuit: switched battery rail -> resistor -> zener -> LED.
 *
 * On, the rail sits at the battery voltage and the LED carries
 * (V - zener - forward) / R. Off, the rail's capacitance is drained by the
 * console's load at a steady current, so the rail falls in a straight line and
 * the light goes out once it drops below zener + forward. Switched on, the
 * batteries charge the capacitors at once (their internal resistance times the
 * capacitance is microseconds). Light output follows the current.
 *
 * update(dtMs, on) -> brightness, 0 (dark) to 1 (full, at the battery voltage). */
export function createPowerLight(profile, initiallyOn = true) {
 const c = profile.power_led.circuit;
 const threshold = c.zener_V + c.led_forward_V;
 const full = Math.max(1e-9, c.battery_V - threshold);
 const fallPerMs = c.load_mA * 1e-3 / (c.capacitance_uF * 1e-6) / 1000;   // volts per millisecond
 let rail = initiallyOn ? c.battery_V : 0;
 const level = () => clamp((rail - threshold) / full, 0, 1);
 return Object.freeze({
  update(dtMs, on) {
   rail = on ? c.battery_V : Math.max(0, rail - fallPerMs * Math.max(0, dtMs));
   return level();
  },
  get level() { return level(); },
  /** Time (ms) from switching off until the light is dark. */
  get darkAfterMs() { return full / fallPerMs; }
 });
}


// ===========================================================================
// The print on the GPU
// ===========================================================================

const FRAME_FS = `#version 300 es
precision highp float;precision highp int;
uniform vec2 uSize,uPrintMm;uniform vec4 uWindow;uniform vec3 uLed;
uniform float uPxPerMm,uCorner,uInk,uExposure,uGlareSigma,uGlareNorm,uFront,uLed1;
uniform vec3 uEye,uLight;
out vec4 o;
${FRESNEL}
float fresnelN(float ci,float n){
 float st=sqrt(max(0.0,1.0-ci*ci))/n,ct=sqrt(max(0.0,1.0-st*st));
 float rs=(ci-n*ct)/(ci+n*ct),rp=(n*ci-ct)/(n*ci+ct);
 return 0.5*(rs*rs+rp*rp);
}
${SCRATCH_GLSL}
${TO_SRGB}
// Signed distance to the print's outline: a rectangle with four equal rounded corners.
float outline(vec2 q){
 vec2 h=0.5*uPrintMm,d=abs(q-h)-h+uCorner;
 return min(max(d.x,d.y),0.0)+length(max(d,0.0))-uCorner;
}
void main(){
 vec2 p=gl_FragCoord.xy,q=vec2(p.x,uSize.y-p.y)/uPxPerMm;
 float pix=1.0/uPxPerMm;
 // The print covers the lens except its window, which shows the LCD beneath.
 vec2 wc=uWindow.xy+0.5*uWindow.zw,wd=abs(q-wc)-0.5*uWindow.zw;
 float inWindow=clamp(0.5-max(wd.x,wd.y)/pix,0.0,1.0);
 float inside=clamp(0.5-outline(q)/pix,0.0,1.0)*(1.0-inWindow);
 if(inside<=0.0){o=vec4(0.0);return;}
 // Ink under the lens: lit through the lens front, twice.
 vec3 v=normalize(uEye-vec3(q,0.0));
 float t=1.0-fresnel(v.z);
 vec3 r=vec3(uInk*t*t);
 // The power light in its hole: a red LED, dark plastic when off.
 if(uLed.z>0.0){
  float d=length(q-uLed.xy),body=clamp(0.5-(d-0.5*uLed.z)/pix,0.0,1.0);
  vec3 lit=vec3(1.0,0.05,0.03)*1.6*uLed1, dark=vec3(0.06,0.012,0.01);
  r=mix(r,dark+lit,body);
  // Light from the LED spreading in the lens around its hole.
  float s=0.6*uLed.z;r+=vec3(1.0,0.05,0.03)*0.18*uLed1*exp(-d*d/(2.0*s*s))*(1.0-body);
 }
 // The lens front mirrors the room light; scratches on it catch the lamp.
 vec3 m=vec3(-v.x,-v.y,v.z);
 float a=acos(clamp(dot(m,uLight),-1.0,1.0));
 float g=fresnel(v.z)*exp(-a*a/(2.0*uGlareSigma*uGlareSigma))*uGlareNorm;
 g+=scratchesGlint(q,pix,v,uLight,uGlareSigma,uGlareNorm,uFront);
 // Premultiplied alpha (createGPU's alpha canvas): colour times coverage.
 o=vec4(toSRGB((r+vec3(g))*uExposure)*inside,inside);
}`;

/** The lens print on a canvas of its own, laid over the screen's canvas as the
 * print lies over the LCD: clear in the window, so the screen shows through.
 * It redraws only when something it shows changed. */
export function createLensFrame(canvas, profile, activeMm, style = 'screen') {
 const g = lensGeometry(profile, activeMm, style);
 if (!g) throw new Error('This profile has no printed lens.');
 const surface = createSurface(canvas, {widthMm: g.print.w, heightMm: g.print.h, maxPixels: 4e6, canvasContent: false});
 const gpu = createGPU(canvas, 'lens frame', {alpha: true}), {gl} = gpu;
 let res = null, dirty = true, led = 1;
 let lighting = {angleDeg: 45, azimuthDeg: 315, sourceDeg: 15, exposure: 1};
 let viewing = {polarDeg: 0, azimuthDeg: 0, distanceMm: 300};
 let condition = 'box', scratches = null;

 function setup() {
  const none = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, none);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));
  res = {prog: gpu.program(FRAME_FS), none, scratchTex: scratches ? uploadScratches(gl, scratches) : null};
  dirty = true;
 }

 function frame() {
  if (!dirty || gpu.lost || !res || !surface.W) return;
  dirty = false;
  const {W, H, pxPerMm} = surface, n = profile.lens.n;
  gpu.draw(res.prog, null, [W, H], p => {
   gl.uniform2f(p.u('uSize'), W, H);
   gl.uniform2f(p.u('uPrintMm'), g.print.w, g.print.h);
   gl.uniform4f(p.u('uWindow'), g.window.x, g.window.y, g.window.w, g.window.h);
   gl.uniform3f(p.u('uLed'), g.led?.x ?? 0, g.led?.y ?? 0, g.led?.d ?? 0);
   gl.uniform1f(p.u('uLed1'), led);
   gl.uniform1f(p.u('uPxPerMm'), pxPerMm);
   gl.uniform1f(p.u('uCorner'), g.cornerMm);
   gl.uniform1f(p.u('uInk'), g.ink);
   gl.uniform1f(p.u('uExposure'), lighting.exposure);
   gl.uniform1f(p.u('uFront'), n);
   const [cx, cy] = windowCentre(g), e = directionVector(viewing.polarDeg, viewing.azimuthDeg), D = viewing.distanceMm;
   gl.uniform3f(p.u('uEye'), cx + e[0] * D, cy + e[1] * D, e[2] * D);
   gl.uniform3fv(p.u('uLight'), directionVector(lighting.angleDeg, lighting.azimuthDeg));
   const sigma = glareSigma(lighting.sourceDeg);
   gl.uniform1f(p.u('uGlareSigma'), sigma);
   gl.uniform1f(p.u('uGlareNorm'), glareNorm(sigma, lighting.angleDeg));
   gl.uniform1i(p.u('uScratchOn'), scratches && res.scratchTex ? 1 : 0);
   if (scratches && res.scratchTex) {
    gpu.bind(p, 0, 'uScratchData', res.scratchTex.data);
    gpu.bind(p, 1, 'uScratchGrid', res.scratchTex.grid);
    gpu.bind(p, 2, 'uScratchIndex', res.scratchTex.index);
    gl.uniform1f(p.u('uScratchCell'), scratches.cellMm);
    gl.uniform1f(p.u('uScratchRough'), scratches.rough);
    gl.uniform2f(p.u('uScratchOrigin'), scratches.origin[0], scratches.origin[1]);
   } else {
    for (const [u, name] of [[0, 'uScratchData'], [1, 'uScratchGrid'], [2, 'uScratchIndex']]) gpu.bind(p, u, name, res.none);
   }
  });
 }

 gpu.onRestored = setup;
 setup();

 return Object.freeze({
  geometry: g,
  /** Fit the print inside cssWidth x cssHeight; returns its CSS size and pixels per mm. */
  resize(cssWidth, cssHeight, dpr = 1) {
   const fit = surface.fit(cssWidth, cssHeight, dpr, gpu.maxTextureSize);
   dirty = true;
   return {width: fit.width, height: fit.height, pxPerMm: fit.pxPerMm};
  },
  setLighting(next) { lighting = {...lighting, ...next}; dirty = true; },
  setViewing(next) { viewing = {...viewing, ...next}; dirty = true; },
  /** The power light's brightness, 0 to 1 (createPowerLight). */
  setLight(level) { if (level !== led) { led = level; dirty = true; } },
  get light() { return led; },
  setCondition(c) {
   condition = c === 'used' ? 'used' : 'box';
   scratches = condition === 'box' ? null : lensScratches(profile, condition, [g.print.w, g.print.h]);
   if (scratches && scratches.maxPerCell > MAX_PER_CELL) throw new Error('Too many scratches in one lens cell: ' + scratches.maxPerCell);
   if (res && !gpu.lost) res.scratchTex = scratches ? uploadScratches(gl, scratches, res.scratchTex ?? {}) : res.scratchTex;
   dirty = true;
  },
  frame,
  dispose: gpu.dispose
 });
}
