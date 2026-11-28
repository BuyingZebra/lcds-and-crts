/* A screen under a printed lens, on the page: the screen's canvas in the lens
 * window, with the lens frame's canvas laid over it (clear in the window), as
 * the print lies over the LCD.
 *
 * The frame (optics/lens.js) and the screen share one scale (CSS pixels per
 * millimetre), one room light, one lens condition and one set of scratches, so
 * the glare and the scratches run on across the window's edge. The power light
 * follows the screen's power switch through its circuit (createPowerLight).
 *
 * Used by the stage (the DMG-01 LCD screen) and the Info tab's cell screen, so
 * both have the same frame. */

import {lensGeometry, createLensFrame, createPowerLight} from '../optics/lens.js';

/** Renderer options for a screen under this profile's lens, around a panel of
 * activeMm (default the profile's own dots): its canvas is the window. */
export function lensRendererOptions(profile, activeMm) {
 const g = lensGeometry(profile, activeMm);
 return g && {
  widthMm: g.window.w, heightMm: g.window.h, active: g.active,
  lens: {offsetMm: [g.window.x, g.window.y], sizeMm: [g.print.w, g.print.h]}
 };
}

/** Move a scene drawn on the active area (mm) onto the window's canvas. */
export function onWindow(scene, profile, activeMm) {
 const a = profile && lensGeometry(profile, activeMm)?.active;
 if (!a) return scene;
 return scene.map(({shape, matrix: m}) => ({shape, matrix: [m[0], m[1], m[2], m[3], m[4] + a.x, m[5] + a.y]}));
}

/**
 * @param {HTMLElement} holder  the element the lens goes in (position: relative is set)
 * @param {HTMLCanvasElement} screenCanvas  the screen's canvas, placed in the window
 * @param {number[]} [activeMm]  the panel it frames (default the profile's own dots)
 */
export function createLensMount(holder, screenCanvas, profile, activeMm) {
 const g = lensGeometry(profile, activeMm);
 const frameCanvas = document.createElement('canvas');
 frameCanvas.className = 'lens-frame';
 frameCanvas.setAttribute('aria-hidden', 'true');
 holder.classList.add('lens-mount');
 holder.append(frameCanvas);
 screenCanvas.classList.add('lens-screen');
 const frame = createLensFrame(frameCanvas, profile, activeMm);
 const light = createPowerLight(profile);
 let last = null, seen = '';

 /** Fit the lens in cssWidth x cssHeight; the screen is resized to the window by resizeScreen(w, h, dpr). */
 function fit(cssWidth, cssHeight, dpr, resizeScreen) {
  const out = frame.resize(cssWidth, cssHeight, dpr);
  const k = out.width / g.print.w;                     // CSS pixels per mm
  holder.style.width = out.width + 'px';
  holder.style.height = out.height + 'px';
  resizeScreen(g.window.w * k, g.window.h * k, dpr);
  screenCanvas.style.left = Math.round(g.window.x * k) + 'px';
  screenCanvas.style.top = Math.round(g.window.y * k) + 'px';
  return out;
 }

 /** Follow the screen's room, lens and power; redraw the frame if anything it shows changed. */
 function sync(renderer, now = performance.now()) {
  const dt = last === null ? 0 : now - last;
  last = now;
  const state = JSON.stringify([renderer.lighting, renderer.viewing, renderer.condition]);
  if (state !== seen) {
   seen = state;
   frame.setLighting(renderer.lighting);
   frame.setViewing(renderer.viewing);
   frame.setCondition(renderer.condition);
  }
  frame.setLight(light.update(dt, renderer.power));
  frame.frame();
 }

 return Object.freeze({
  geometry: g, fit, sync,
  get light() { return light.level; },
  dispose() {
   frame.dispose();
   frameCanvas.remove();
   holder.classList.remove('lens-mount');
   holder.style.width = holder.style.height = '';
   screenCanvas.classList.remove('lens-screen');
   screenCanvas.style.left = screenCanvas.style.top = '';
  }
 });
}
