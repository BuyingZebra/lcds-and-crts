/* The original DMG-01 panel's cell layout, as pure functions (the shaders'
 * twins), and the content it shows for now.
 *
 * Everything about the crystal is the DMG-01 panel's (panels/dmg-01/model.js),
 * shared with the DMG-01 LCD screen. This adds only what the vector screen
 * leaves out: the 160 × 144 cells and the gaps between them (profile.cells). */

import {colorAt} from '../../panels/dmg-01/model.js';

/** Cells across and down, their pitch (mm) and the aperture's share of the pitch on each axis. */
export function cellGeometry(profile) {
 const [cols, rows] = profile.panel.dots, [w, h] = profile.panel.active_mm;
 return {cols, rows, widthMm: w, heightMm: h, pitchMm: [w / cols, h / rows], fill: profile.cells.fill};
}

/** Share of [x - foot/2, x + foot/2] (x and foot in cell pitches) that falls
 * inside an aperture, this cell's or a neighbour's: Retro Display Lab's
 * apertureCoverage1d (reference/aperture-geometry.mjs). GLSL twin: shaders.js cover1. */
export function apertureCoverage(x, foot, fill) {
 foot = Math.max(foot, 1e-4);
 const c = x - Math.floor(x), lo = .5 - fill / 2, hi = .5 + fill / 2, a = c - foot / 2, b = c + foot / 2;
 let s = 0;
 for (const k of [-1, 0, 1]) s += Math.max(Math.min(b, hi + k) - Math.max(a, lo + k), 0);
 return Math.min(1, Math.max(0, s / foot));
}

/** The aperture's share of the panel's area: fill² (0.766 for 0.875). */
export const apertureArea = profile => profile.cells.fill ** 2;

/** A cell's own colour (linear RGB) at shown coordinate c. The measured colours
 * are averages over cells and their gaps, as the eye sees a flat area; the gaps
 * rest unpowered (coordinate 0, the disabled colour), so a cell's own colour is
 * the average with the gaps' share taken out. A channel that would go below
 * zero is held at zero: then no cell colour can give the measured average with
 * gaps this wide (dark shades' red at fill 0.875), and the area comes out a
 * little lighter than measured. GLSL twin: shaders.js dotColor. */
export function dotColor(profile, c) {
 const gap = 1 - apertureArea(profile), avg = colorAt(profile, c), off = colorAt(profile, 0);
 return avg.map((v, i) => Math.max(0, (v - gap * off[i]) / (1 - gap)));
}

/** What a flat area averages to (linear RGB): cells and gaps together. */
export function flatAverage(profile, c) {
 const a = apertureArea(profile), dot = dotColor(profile, c), off = colorAt(profile, 0);
 return dot.map((v, i) => a * v + (1 - a) * off[i]);
}


// ---------------------------------------------------------------------------
// Content: a blinking square, until art is drawn for the cells
// ---------------------------------------------------------------------------

/** The square: cells on each side, the time it stays on and off (ms), and its drive level when on. */
export const SQUARE = Object.freeze({size: 48, onMs: 1000, offMs: 1000, level: 3});

/** Drive level (0 white … 3 black) of every cell at timeMs, row by row from the
 * top left: a black square in the middle of a white panel, on for a second,
 * off for a second. Wide margins keep plenty of empty cells around it, so the
 * gaps show against both the square and the unlit panel. */
export function blinkingSquare(geometry, timeMs, square = SQUARE) {
 const {cols, rows} = geometry, levels = new Uint8Array(cols * rows);
 const period = square.onMs + square.offMs;
 const on = ((timeMs % period) + period) % period < square.onMs;
 if (!on) return levels;
 const x0 = Math.floor((cols - square.size) / 2), y0 = Math.floor((rows - square.size) / 2);
 for (let y = y0; y < y0 + square.size; y++) levels.fill(square.level, y * cols + x0, y * cols + x0 + square.size);
 return levels;
}
