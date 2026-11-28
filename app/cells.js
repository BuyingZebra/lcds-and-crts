/* The Info tab's original DMG-01 panel: the cell screen, run under the defaults.
 *
 * It has no controls. Its room and knobs are app/defaults.js, read when it
 * starts, never the visitor's settings: moving a control on the DMG-01 LCD
 * screen changes nothing here, while a default improved in app/defaults.js
 * reaches both screens. It shows a blinking square until art is drawn for
 * the cells (screens/dmg-01-cells/model.js blinkingSquare). */

import {createRenderer, blinkingSquare} from '../screens/dmg-01-cells/index.js';
import {DEFAULTS} from './defaults.js';
import {lensRendererOptions, createLensMount} from './lens-mount.js';
import {withRoom} from './room.js';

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

/** The cell screen on a canvas, under the same lens frame as the DMG-01 LCD
 * screen: frame(now) advances it, fit() sizes it to its box. */
export function createCellView(canvas, profile) {
 const box = canvas.parentElement;
 const holder = document.createElement('div');
 canvas.replaceWith(holder);
 holder.append(canvas);
 const renderer = createRenderer(canvas, {profile, ...lensRendererOptions(profile, undefined, 'info')});
 applyDefaults(renderer, profile);
 const mount = createLensMount(holder, canvas, profile, undefined, 'info');
 const stopRoom = withRoom(room => renderer.setRoom(room));
 let start = null, running = false;

 function fit() {
  if (!box?.clientWidth) return;
  const s = getComputedStyle(box), g = mount.geometry;
  const w = box.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
  mount.fit(w, w * g.print.h / g.print.w, window.devicePixelRatio || 1, (cw, ch, dpr) => renderer.resize(cw, ch, dpr));
 }

 function tick(now) {
  if (!running) return;
  start ??= now;
  // The square starts on, so the first thing seen is a cell switching.
  renderer.setLevels(blinkingSquare(renderer.geometry, now - start));
  renderer.frame(now);
  mount.sync(renderer, now);
  requestAnimationFrame(tick);
 }

 return Object.freeze({
  renderer, fit,
  /** Run while visible; stopped, it keeps its last picture and resumes from where the panel was. */
  start() { if (running) return; running = true; fit(); requestAnimationFrame(tick); },
  stop() { running = false; },
  dispose() { running = false; stopRoom(); mount.dispose(); renderer.dispose(); holder.replaceWith(canvas); }
 });
}
