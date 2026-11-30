/* Animated parts of the content, found by name (the id of a shape in the SVG).
 * Only colours change: every shape keeps the geometry it was drawn with.
 *
 *   screen-cell-N   the robot's monitor: each square changes to a random one of the
 *                   four drive levels, at its own random moments
 *   sparkle-N       stars that twinkle: on and off at random moments
 *   bulb-glass-N    a light bulb's glass: white while the light is on (the
 *                   brightest the screen can show), its drawn grey while off
 *   bulb-bolt-N     the lightning round the bulb: its drawn grey while the light
 *                   is on, the light grey of the faded lines while it is off
 *                   (the light snaps on and off together, every 1.5-3.5 s)
 *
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

/** The light: each spell on or off lasts 1.5-3.5 s. */
const LIGHT_MIN_MS = 1500, LIGHT_SPAN_MS = 2000;
/** Drive levels: the glass lit (white), and the bolts unlit (light grey, as the lines round the bulb). */
const GLASS_ON = 0, BOLT_OFF = 1;

/** A number in [0, 1) from integers: the same integers always give the same number. */
function noise(...ints) {
 let h = 0x9e3779b9;
 for (const n of ints) { h = Math.imul(h ^ (n | 0), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; }
 return (h >>> 0) / 4294967296;
}

const plans = new WeakMap();

/** What in this card moves: its monitor squares and its stars, each with its number. */
function planFor(card) {
 if (!plans.has(card)) {
  const cells = new Map(), stars = new Map(), glass = new Set(), bolts = new Set();
  for (const shape of card.shapes) {
   if (!shape.fill) continue;
   const cell = shape.id?.match(/^screen-cell-(\d+)$/), star = shape.id?.match(/^sparkle-(\d+)$/);
   if (cell) cells.set(shape, +cell[1]);
   if (star) stars.set(shape, +star[1]);
   if (/^bulb-glass-\d+$/.test(shape.id ?? '')) glass.add(shape);
   if (/^bulb-bolt-\d+$/.test(shape.id ?? '')) bolts.add(shape);
  }
  plans.set(card, {cells, stars, glass, bolts, moving: cells.size + stars.size + glass.size + bolts.size > 0});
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

/** Whether the light is on at a moment: spells of 1.5-3.5 s laid end to end from time 0,
 * on and off in turn (a pure function of time; the spells' start times are kept as found). */
const starts = [0];
function lightOn(timeMs) {
 const length = k => LIGHT_MIN_MS + noise(k, 11) * LIGHT_SPAN_MS;
 while (starts[starts.length - 1] <= timeMs) starts.push(starts[starts.length - 1] + length(starts.length - 1));
 let lo = 0, hi = starts.length - 1;          // the last start at or before timeMs
 while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (starts[mid] <= timeMs) lo = mid; else hi = mid; }
 return lo % 2 === 0;
}

/** The scene's items at timeMs, animated parts given their drive level for that moment. */
export function animate(card, items, timeMs) {
 const plan = planFor(card);
 if (!plan.moving) return items;
 return items.map(item => {
  const cell = plan.cells.get(item.shape);
  if (cell !== undefined) return {...item, value: cellValue(cell, timeMs)};
  if (plan.glass.has(item.shape)) return lightOn(timeMs) ? {...item, value: GLASS_ON} : item;
  if (plan.bolts.has(item.shape)) return lightOn(timeMs) ? item : {...item, value: BOLT_OFF};
  const star = plan.stars.get(item.shape);
  if (star !== undefined) return {...item, value: starValue(item.shape, star, timeMs)};
  return item;
 });
}
