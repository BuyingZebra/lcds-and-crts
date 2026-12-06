/* A screen under a printed lens, on the page: the screen's canvas in the lens
 * window, inside a frame.
 *
 * The frame is presentation, not physics (v0.57.0): the holder element itself,
 * a plain container in the page's dark (styles/screen.css .lens-mount: --dark,
 * the Info button's colour, with no edge, highlight or drop shadow; v0.62.1),
 * with the lens print's shape (optics/lens.js: borders and corners in millimetres). The screen's
 * lighting, glare and scratches are the screen's only; the frame does not
 * follow them. The frame's shadow on the screen is the screen's own (its
 * renderer, from the Frame inset), and is kept.
 *
 * Used by the stage (the DMG-01 LCD screen) and the Info tab's cell screen, so
 * both have the same frame. */

import {lensGeometry} from '../optics/lens.js';

/** Renderer options for a screen under this profile's lens, around a panel of
 * activeMm (default the profile's own dots): its canvas is the window. */
export function lensRendererOptions(profile, activeMm, style) {
 const g = lensGeometry(profile, activeMm, style);
 return g && {
  widthMm: g.window.w, heightMm: g.window.h, active: g.active,
  lens: {offsetMm: [g.window.x, g.window.y], sizeMm: [g.print.w, g.print.h]}
 };
}

/** Move a scene drawn on the active area (mm) onto the window's canvas. */
export function onWindow(scene, profile, activeMm) {
 const a = profile && lensGeometry(profile, activeMm)?.active;
 if (!a) return scene;
 return scene.map(({matrix: m, ...item}) => ({...item, matrix: [m[0], m[1], m[2], m[3], m[4] + a.x, m[5] + a.y]}));
}

/**
 * @param {HTMLElement} holder  the element that becomes the frame (class lens-mount)
 * @param {HTMLCanvasElement} screenCanvas  the screen's canvas, placed in the window
 * @param {number[]} [activeMm]  the panel it frames (default the profile's own dots)
 * @param {'screen'|'info'} [style]  the frame style (profile.lens.print.frames)
 */
export function createLensMount(holder, screenCanvas, profile, activeMm, style = 'screen') {
 const g = lensGeometry(profile, activeMm, style);
 // The screen's canvas is whole CSS pixels and can fall a sliver short of the window:
 // the frame's own background fills it, so the page never shows there.
 holder.classList.add('lens-mount');
 screenCanvas.classList.add('lens-screen');

 /** Fit the frame in cssWidth x cssHeight; the screen is resized to the window by resizeScreen(w, h, dpr). */
 function fit(cssWidth, cssHeight, dpr, resizeScreen) {
  const scale = Math.max(1e-6, Math.min(cssWidth / g.print.w, cssHeight / g.print.h));
  const width = Math.max(1, Math.floor(g.print.w * scale)), height = Math.max(1, Math.floor(g.print.h * scale));
  const k = width / g.print.w;                         // CSS pixels per mm
  holder.style.width = width + 'px';
  holder.style.height = height + 'px';
  // The corners (top left, top right, bottom right, bottom left): the page's box corner, like the
  // figures and the screen switch (v0.63.0), except the lens's one large corner, kept to scale.
  holder.style.borderRadius = g.cornersMm.map(r => r > g.cornerMm ? (r * k).toFixed(2) + 'px' : 'var(--radius-l)').join(' ');
  resizeScreen(g.window.w * k, g.window.h * k, dpr);
  screenCanvas.style.left = Math.round(g.window.x * k) + 'px';
  screenCanvas.style.top = Math.round(g.window.y * k) + 'px';
  return {width, height, pxPerMm: k * (dpr || 1)};
 }

 return Object.freeze({
  geometry: g, fit,
  /** Nothing to follow: the frame does not change with the screen's room, lens or power. */
  sync() {},
  dispose() {
   holder.classList.remove('lens-mount');
   holder.style.width = holder.style.height = holder.style.borderRadius = '';
   screenCanvas.classList.remove('lens-screen');
   screenCanvas.style.left = screenCanvas.style.top = '';
  }
 });
}
