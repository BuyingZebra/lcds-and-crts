/* The screen lens of a handheld: its printed frame and its window, shared by
 * every screen that sits under that lens.
 *
 *   lensGeometry(profile)        the print, the window, the active area inside the
 *                                window and the corners, in millimetres
 *
 * The frame itself is drawn by the page (app/lens-mount.js, styles/screen.css
 * .lens-mount) as a plain container in the page's dark, with no edge, highlight
 * or drop shadow (v0.62.1): it is presentation, not physics (v0.57.0). Its height above the LCD still casts the frame's shadow on
 * the screen, which the screen's renderer draws.
 *
 * The print is fitted around the panel it frames (the DMG-01's 47 x 43 mm dots
 * on the cell screen, the vector screen's own panel), in one of the frame
 * styles in profile.lens.print.frames: the owner's design after the real lens.
 *
 * Coordinates: lens millimetres from the print's top left, x right, y down.
 * A screen under the lens is drawn at the window's size; its own millimetres
 * plus geometry.window.x/y are lens millimetres. All values are in
 * profile.lens.print, each labelled measured or assumed there. */


// ===========================================================================
// Geometry
// ===========================================================================

/** The undriven strip inside the window (mm, [sides, top and bottom]): a whole number of the
 * panel's cells (profile.lens.print.strip_cells), one cell pitch from Nintendo's figures
 * (47/160 and 43/144 mm), the same on every screen under this lens (owner, v0.62.3). */
export function stripMm(profile) {
 const {active_mm: [w, h], dots: [cols, rows]} = profile.panel, n = profile.lens.print.strip_cells;
 return [n * w / cols, n * h / rows];
}

/** The lens print fitted around a panel: the active area (activeMm, the
 * driven dots; default the profile's own), an undriven strip around it inside
 * the window, and the print's borders around the window (mm), in one of the
 * profile's frame styles ('screen': the main screen; 'info': the Info tab's
 * cell screen, even borders). Returns null for a
 * profile without a printed lens. */
export function lensGeometry(profile, activeMm = profile.panel?.active_mm, style = 'screen') {
 const print = profile.lens?.print;
 if (!print) return null;
 const frame = print.frames[style];
 if (!frame) throw new Error('No lens frame style ' + style);
 const [aw, ah] = activeMm, [sx, sy] = stripMm(profile), [bl, bt, br, bb] = frame.borders_mm;
 const ww = aw + 2 * sx, wh = ah + 2 * sy;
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
  ink: print.ink_reflectance
 };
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
