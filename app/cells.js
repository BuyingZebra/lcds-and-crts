/* The Info tab's original DMG-01 panel: the cell screen, run under the defaults.
 *
 * It has no controls. Its room and knobs are app/defaults.js, read when it
 * starts, never the visitor's settings: moving a control on the DMG-01 LCD
 * screen changes nothing here, while a default improved in app/defaults.js
 * reaches both screens. It shows a blinking square until art is drawn for
 * the cells (screens/dmg-01-cells/model.js blinkingSquare). */

import {createRenderer, blinkingSquare} from '../screens/dmg-01-cells/index.js';
import {DEFAULTS} from './defaults.js';

/** The screen id whose knobs the cell screen shares: the same panel. */
export const CELL_KNOBS_FROM = 'dmg-01-lcd';

/** Give a cell renderer the default room and the DMG-01's default knobs. */
export function applyDefaults(renderer, profile) {
 const room = DEFAULTS.room, knobs = DEFAULTS.knobs[CELL_KNOBS_FROM] ?? {};
 const [lo, hi] = profile.temperature.range_C;
 renderer.setLighting(room.lighting);
 renderer.setTemperature(Math.min(hi, Math.max(lo, room.celsius)));
 renderer.setShadow(room.shadow);
 renderer.setPower(room.power);
 renderer.setCondition(room.used ? 'used' : 'box');
 renderer.setContrast(knobs.contrast ?? profile.contrast.value);
}

/** The cell screen on a canvas: frame(now) advances it, fit() sizes it to its box. */
export function createCellView(canvas, profile) {
 const renderer = createRenderer(canvas, {profile});
 applyDefaults(renderer, profile);
 let start = null, running = false;

 function fit() {
  const box = canvas.parentElement;
  if (!box?.clientWidth) return;
  const s = getComputedStyle(box), g = renderer.geometry;
  const w = box.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
  renderer.resize(w, w * g.heightMm / g.widthMm, window.devicePixelRatio || 1);
 }

 function tick(now) {
  if (!running) return;
  start ??= now;
  // The square starts on, so the first thing seen is a cell switching.
  renderer.setLevels(blinkingSquare(renderer.geometry, now - start));
  renderer.frame(now);
  requestAnimationFrame(tick);
 }

 return Object.freeze({
  renderer, fit,
  /** Run while visible; stopped, it keeps its last picture and resumes from where the panel was. */
  start() { if (running) return; running = true; fit(); requestAnimationFrame(tick); },
  stop() { running = false; },
  dispose() { running = false; renderer.dispose(); }
 });
}
