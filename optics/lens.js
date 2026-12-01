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
import {directionVector, glareSigma, glareNorm, glareShown, lampShare, diffuseShare} from './room.js';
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
  /** The corners' radius, no larger than the narrowest border allows. */
  cornerMm: Math.min(print.corner_mm, bl, bt, br, bb),
  /** Each corner's radius: top left, top right, bottom right, bottom left. A frame may have
   * a larger bottom-right corner (as the real lens does); it must still cover the window. */
  cornersMm: [0, 0, 1, 0].map(big => big && frame.bottom_right_corner_mm ? frame.bottom_right_corner_mm : Math.min(print.corner_mm, bl, bt, br, bb)),
  ink: print.ink_reflectance,
  /** The power light, centred in the left border, below the window's top; its label under it. */
  led: led ? {x: bl / 2, y: bt + led.below_window_top_mm, d: led.diameter_mm, label: led.label ?? null} : null
 };
 if (g.led && g.led.d >= bl) throw new Error('The power light does not fit in the left border.');
 {
  // The window's bottom-right corner must stay inside the rounded outline, with ink round it.
  const r = g.cornersMm[2], cx = g.print.w - r, cy = g.print.h - r;
  const wx = g.window.x + g.window.w, wy = g.window.y + g.window.h;
  if (wx > cx && wy > cy && Math.hypot(wx - cx, wy - cy) > r - 1) throw new Error('The bottom-right corner cuts into the window.');
 }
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

/** The power light's circuit (profile.power_led.circuit):
 *
 *   rail --feed--+--R--zener--LED-- ground
 *                C
 *              ground
 *
 * The rail is the battery when the power switch is on and open when it is off.
 * The capacitor C holds the light's branch: switched on, it charges through the
 * feed resistor, so the light swells on; switched off, it drains only through
 * the light, so the light fades out. The LED's forward voltage follows the
 * diode law, V = n Vt ln(I / Is), with Is set from the datasheet point
 * (forward_V at at_mA), so at low currents it needs less voltage and the light
 * keeps a dim tail. Light output is taken as proportional to current.
 *
 * Stepped in small time steps (at most 0.5 ms, well under the 0.1 s and 0.5 s
 * time constants); the LED's current at each step is solved by bisection.
 * update(dtMs, on) -> brightness, 0 (dark) to 1 (steady on). */
export function createPowerLight(profile, initiallyOn = true) {
 const c = profile.power_led.circuit, led = c.led, fade = c.fade;
 const nVt = led.ideality * .025693;                                  // n kT/q at 25 °C (V)
 const Is = led.at_mA * 1e-3 / Math.exp(led.forward_V / nVt);        // from the datasheet point
 const Cf = fade.capacitor_uF * 1e-6, R = c.resistor_ohm, Rf = fade.feed_ohm;
 /** Current (A) through R, the zener and the LED with the capacitor at v volts. */
 function ledCurrent(v) {
  const head = v - c.zener_V;
  if (head <= 0) return 0;
  // R I + n Vt ln(1 + I / Is) = head: the left side rises with I, so bisect.
  let lo = 0, hi = head / R;
  for (let k = 0; k < 48; k++) {
   const mid = (lo + hi) / 2;
   if (R * mid + nVt * Math.log1p(mid / Is) > head) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
 }
 // The steady state when on: the capacitor's voltage where the feed supplies the light.
 let steady = c.battery_V;
 for (let k = 0; k < 60; k++) steady = c.battery_V - Rf * ledCurrent(steady);
 const full = ledCurrent(steady);
 let v = initiallyOn ? steady : 0;
 const level = () => Math.min(1, ledCurrent(v) / full);
 return Object.freeze({
  update(dtMs, on) {
   let t = Math.max(0, Math.min(dtMs, 2000)) / 1000;
   while (t > 0) {
    const h = Math.min(t, 5e-4);
    const into = on ? (c.battery_V - v) / Rf : 0;
    v = Math.max(0, v + h * (into - ledCurrent(v)) / Cf);
    t -= h;
   }
   return level();
  },
  get level() { return level(); },
  /** The steady LED current (mA) when on. */
  get onMilliamps() { return full * 1000; }
 });
}


// ===========================================================================
// The print on the GPU
// ===========================================================================

const FRAME_FS = `#version 300 es
precision highp float;precision highp int;
uniform vec2 uSize,uPrintMm;uniform vec4 uWindow;uniform vec3 uLed;
uniform vec4 uCorners;uniform float uBevel,uRoom;uniform float uPxPerMm,uInk,uExposure,uGlareSigma,uGlareNorm,uFront,uLed1,uLedDepth;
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
// Signed distance to the print's outline: a rectangle with rounded corners, each its own
// radius (uCorners: top left, top right, bottom right, bottom left; y down).
float outline(vec2 q){
 vec2 h=0.5*uPrintMm,c=q-h;
 float r=c.x>0.0?(c.y>0.0?uCorners.z:uCorners.y):(c.y>0.0?uCorners.w:uCorners.x);
 vec2 d=abs(c)-h+r;
 return min(max(d.x,d.y),0.0)+length(max(d,0.0))-r;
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
 // A small bevel round the window and the print's outer edge (presentation, not physics: the
 // print is a flat sticker). Lit by a fixed studio light from the top left, like the page's
 // cards, so it never changes with the room. uBevel is its width (mm).
 if(uBevel>0.0){
  float ew=max(wd.x,wd.y);                                    // outside the window's edge (mm)
  vec2 gw=wd.x>wd.y?vec2(sign(q.x-wc.x),0.0):vec2(0.0,sign(q.y-wc.y));
  float eo=-outline(q);                                        // inside the outer edge (mm)
  vec2 e=vec2(pix,0.0);
  vec2 go=-normalize(vec2(outline(q+e.xy)-outline(q-e.xy),outline(q+e.yx)-outline(q-e.yx))+1e-6);
  vec3 L=normalize(vec3(-0.55,-0.75,1.0));                     // y down: from the top left
  float shade=0.0;
  // Window edge: the print slopes down into the window (its face tilts toward the window).
  if(ew>0.0&&ew<uBevel){float k=1.0-ew/uBevel;vec3 n=normalize(vec3(-gw*0.9*k,1.0));shade+=dot(n,L)-L.z;}
  // Outer edge: the print rounds off outward.
  if(eo>0.0&&eo<uBevel){float k=1.0-eo/uBevel;vec3 n=normalize(vec3(-go*0.9*k,1.0));shade+=dot(n,L)-L.z;}
  r+=vec3(max(shade,0.0)*0.10+min(shade,0.0)*0.02);
 }
 // The power light: a round hole in the print, and below it, uLedDepth down, a
 // domed red LED. What shows through the hole is the dome where the eye's ray
 // reaches its depth; the hole's rim shades the dome from the lamp.
 if(uLed.z>0.0){
  float R=0.5*uLed.z,d=length(q-uLed.xy);
  float hole=clamp(0.5-(d-R)/pix,0.0,1.0);
  if(hole>0.0){
   vec2 at=q-uLed.xy-uLedDepth*v.xy/max(v.z,0.2);        // where the eye's ray, going on down, meets the dome's depth
   float rd=length(at),Rd=0.92*R;
   // The dome and the dark hole around it, blended across the dome's edge over a pixel
   // (a hard test here aliased: every other edge on the page is smoothed).
   float dome=clamp((Rd-rd)/pix+0.5,0.0,1.0);
   vec3 col=vec3(0.012,0.010,0.010)*uRoom+uLed1*vec3(1.0,0.06,0.02)*0.08;
   if(dome>0.0){
    vec3 cd;
    // A low dome (cap height 0.55 of its radius): its surface normal.
    float h=0.55;
    vec2 ad=rd<Rd?at:at*(Rd*0.999/rd);
    float rr=min(rd,Rd*0.999);
    vec3 n=normalize(vec3(h*ad/Rd,sqrt(max(Rd*Rd-rr*rr,1e-6))));
    // Lit by the lamp where the rim lets it through (the lamp seen from the dome passes inside the hole).
    vec2 toward=at+uLedDepth*uLight.xy/max(uLight.z,0.2);
    float lit=clamp((R-length(toward))/(0.25*R)+0.5,0.0,1.0);
    vec3 plastic=vec3(0.16,0.018,0.012);                  // red diffused epoxy, unlit
    // The room's light on the dome follows the room (uRoom); the chip's own glow does not.
    cd=plastic*(0.25+0.75*max(dot(n,uLight),0.0)*lit)*uRoom;
    // The glow from the chip inside: brightest at the centre, through the diffused dome.
    float core=max(0.0,1.0-rd/Rd);
    cd+=uLed1*vec3(1.0,0.06,0.02)*(0.30+0.85*core*core);
    cd+=uLed1*vec3(1.0,0.35,0.20)*0.18*smoothstep(0.75,1.0,core);
    // The lamp mirrored in the dome's glossy surface.
    vec3 hv=normalize(uLight+v);
    float a=acos(clamp(dot(n,hv),-1.0,1.0));
    cd+=vec3(0.9)*fresnelN(max(dot(n,v),0.0),1.5)*exp(-a*a/(2.0*uGlareSigma*uGlareSigma))*uGlareNorm*0.25*lit*uRoom;
    col=mix(col,cd,dome);
   }
   r=mix(r,col,hole);
  }
  // Light from the LED spreading in the lens around its hole.
  float s=0.7*uLed.z;r+=vec3(1.0,0.06,0.02)*0.06*uLed1*exp(-d*d/(2.0*s*s))*(1.0-hole);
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
 let insetMm = null;               // the frame's height above the LCD: the light's depth in its hole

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
   // The light sits in its hole as deep as the image sits below the print (Frame inset).
   gl.uniform1f(p.u('uLedDepth'), insetMm ?? profile.power_led?.depth_mm ?? 1);
   gl.uniform1f(p.u('uBevel'), profile.lens?.print?.bevel_mm ?? .35);
   gl.uniform1f(p.u('uPxPerMm'), pxPerMm);
   gl.uniform4fv(p.u('uCorners'), g.cornersMm);
   gl.uniform1f(p.u('uInk'), g.ink);
   // The print is presentation, not the subject: it keeps one exposure whatever the room's
   // brightness (owner, v0.56.0). Only the screen answers Lamp brightness and Room light.
   gl.uniform1f(p.u('uExposure'), 1);
   // The power light is part of the device: the room's light on its dome follows the room.
   gl.uniform1f(p.u('uRoom'), (lighting.exposure ?? 1) * (lampShare(lighting) + diffuseShare(lighting)));
   gl.uniform1f(p.u('uFront'), n);
   const [cx, cy] = windowCentre(g), e = directionVector(viewing.polarDeg, viewing.azimuthDeg), D = viewing.distanceMm;
   gl.uniform3f(p.u('uEye'), cx + e[0] * D, cy + e[1] * D, e[2] * D);
   gl.uniform3fv(p.u('uLight'), directionVector(lighting.angleDeg, lighting.azimuthDeg));
   const sigma = glareSigma(lighting.sourceDeg);
   gl.uniform1f(p.u('uGlareSigma'), sigma);
   gl.uniform1f(p.u('uGlareNorm'), glareNorm(sigma, lighting.angleDeg) * glareShown(lighting));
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
  /** The frame's height above the LCD (mm): the power light sits this deep in its hole. */
  setInset(mm) { const v = mm == null ? null : Number(mm); if (v !== insetMm) { insetMm = v; dirty = true; } },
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
