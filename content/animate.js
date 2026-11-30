/* Animated parts of the content, found by name (the id of a shape in the SVG).
 * Only colours change: every shape keeps the geometry it was drawn with.
 *
 *   screen-cell-N   the robot's monitor: each square changes to a random one of the
 *                   four drive levels, at its own random moments
 *   sparkle-N       stars that twinkle: on and off at random moments
 *   antenna-bolt-N  lightning that alternates: every ALTERNATE_MS the dark bolts
 *                   turn light and the light ones dark, then back
 *   spinner-N       parts that turn together about the centre of their combined
 *                   outline, one turn every SPIN_MS (a test of the crystal's smear)
 *   wave-N          a line redrawn as a sine wave across its outline, WAVE_CYCLES
 *                   waves wide, its ripple travelling one wavelength every WAVE_MS
 *
 * The spinners and the waves move; every other part keeps its place and changes
 * only its colour. *
 * animate(card, items, timeMs) returns the scene's items with a drive level ('value')
 * for each animated fill. The shapes themselves never change, so the painter keeps
 * their geometry (vector/draw.js caches it per shape); only the level changes.
 *
 * Timing: no part changes faster than every 0.4 s. The DMG-01's crystal takes about
 * 0.1-0.2 s to settle at room temperature, so faster changes would only smear; at this
 * pace each change is crisp, with the real panel's faint trail. Everything is a
 * function of time alone: the same moment always looks the same. */

/** Monitor squares: each picks a new random level every 0.4-1.4 s. */
const CELL_MIN_MS = 400, CELL_SPAN_MS = 1000;

/** Stars: each one decides on or off every 0.7-1.6 s; on most of the time. */
const TWINKLE_MIN_MS = 700, TWINKLE_SPAN_MS = 900, TWINKLE_ON = .7;

/** Alternating bolts: how long each colour holds (ms); light (1) and dark (2) swap. */
const ALTERNATE_MS = 1000, LIGHT = 1, DARK = 2;

/** Spinners: one turn (ms). Waves: waves across, the time for the ripple to travel one
 * wavelength (ms), and the wave's shapes cached per step of that time. */
const SPIN_MS = 4000, WAVE_CYCLES = 2.5, WAVE_MS = 2000, WAVE_STEPS = 60, WAVE_POINTS = 96;

/** A number in [0, 1) from integers: the same integers always give the same number. */
function noise(...ints) {
 let h = 0x9e3779b9;
 for (const n of ints) { h = Math.imul(h ^ (n | 0), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; }
 return (h >>> 0) / 4294967296;
}

const plans = new WeakMap();

/** The outline's box [x0, y0, x1, y1] round some shapes (their points; curves by their ends). */
function boxOf(shapes) {
 const b = [Infinity, Infinity, -Infinity, -Infinity];
 const add = ([x, y]) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); };
 for (const shape of shapes) for (const part of [shape.fill, shape.stroke]) for (const sp of part?.subpaths ?? []) {
  add(sp.start);
  for (const seg of sp.segs) add(seg.p);
 }
 return b;
}

/** a after b, for SVG matrices [a, b, c, d, e, f]. */
const after = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3],
 m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

/** Turning by angle a about (cx, cy). */
function turn(a, [cx, cy]) {
 const c = Math.cos(a), s = Math.sin(a);
 return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
}

/** A wave's shape at one step of its travel: a sine across its box, the same stroke. */
function waveAt(shape, wave, step) {
 if (!wave.frames.has(step)) {
  const [x0, y0, x1, y1] = wave.box, half = shape.stroke.width / 2;
  const amp = Math.max(0, (y1 - y0) / 2 - half), mid = (y0 + y1) / 2, phase = 2 * Math.PI * step / WAVE_STEPS;
  const at = i => { const x = x0 + (x1 - x0) * i / WAVE_POINTS; return [x, mid - amp * Math.sin(2 * Math.PI * WAVE_CYCLES * i / WAVE_POINTS - phase)]; };
  const segs = [];
  for (let i = 1; i <= WAVE_POINTS; i++) segs.push({type: 'L', p: at(i)});
  wave.frames.set(step, {...shape, stroke: {...shape.stroke, subpaths: [{start: at(0), segs, closed: false}]}});
 }
 return wave.frames.get(step);
}

/** What in this card moves: its monitor squares and its stars, each with its number. */
function planFor(card) {
 if (!plans.has(card)) {
  const cells = new Map(), stars = new Map(), bolts = new Set(), spinners = new Set(), waves = new Map();
  for (const shape of card.shapes) {
   if (!shape.fill) continue;
   const cell = shape.id?.match(/^screen-cell-(\d+)$/), star = shape.id?.match(/^sparkle-(\d+)$/);
   if (cell) cells.set(shape, +cell[1]);
   if (star) stars.set(shape, +star[1]);
   if (/^antenna-bolt-\d+$/.test(shape.id ?? '')) bolts.add(shape);
  }
  for (const shape of card.shapes) {
   if (/^spinner-\d+$/.test(shape.id ?? '')) spinners.add(shape);
   if (/^wave-\d+$/.test(shape.id ?? '') && shape.stroke) waves.set(shape, {box: boxOf([shape]), frames: new Map()});
  }
  const box = spinners.size ? boxOf([...spinners]) : null;
  const centre = box && [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  plans.set(card, {cells, stars, bolts, spinners, centre, waves,
   moving: cells.size + stars.size + bolts.size + spinners.size + waves.size > 0});
 }
 return plans.get(card);
}

/** Which of a part's time slots a moment falls in: each part has its own length and phase. */
function slotOf(n, salt, minMs, spanMs, timeMs) {
 const period = minMs + noise(n, salt) * spanMs;
 return Math.floor((timeMs + noise(n, salt, 1) * period) / period);
}

/** Drive level of a monitor square at a moment: random, one of the four. */
const cellValue = (n, timeMs) => Math.floor(noise(n, slotOf(n, 7, CELL_MIN_MS, CELL_SPAN_MS, timeMs), 5) * 4);

/** Drive level of a star at a moment: its own, or off (0, the background). */
const starValue = (shape, n, timeMs) =>
 noise(n, slotOf(n, 2, TWINKLE_MIN_MS, TWINKLE_SPAN_MS, timeMs), 3) < TWINKLE_ON ? shape.fill.value : 0;

/** An alternating bolt's level: as drawn, then swapped (light for dark, dark for light). */
const boltValue = (shape, timeMs) => {
 const v = shape.fill.value;
 return Math.floor(timeMs / ALTERNATE_MS) % 2 === 0 ? v : v === LIGHT ? DARK : v === DARK ? LIGHT : v;
};

/** The scene's items at timeMs, animated parts given their drive level for that moment. */
export function animate(card, items, timeMs) {
 const plan = planFor(card);
 if (!plan.moving) return items;
 return items.map(item => {
  const cell = plan.cells.get(item.shape);
  if (cell !== undefined) return {...item, value: cellValue(cell, timeMs)};
  if (plan.bolts.has(item.shape)) return {...item, value: boltValue(item.shape, timeMs)};
  if (plan.spinners.has(item.shape)) return {...item, matrix: after(item.matrix, turn(2 * Math.PI * (timeMs % SPIN_MS) / SPIN_MS, plan.centre))};
  const wave = plan.waves.get(item.shape);
  if (wave) return {...item, shape: waveAt(item.shape, wave, Math.floor(timeMs / WAVE_MS * WAVE_STEPS) % WAVE_STEPS)};
  const star = plan.stars.get(item.shape);
  if (star !== undefined) return {...item, value: starValue(item.shape, star, timeMs)};
  return item;
 });
}
