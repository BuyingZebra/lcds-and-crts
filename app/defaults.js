/* The defaults: one place for every setting a screen starts from.
 *
 * The control panel starts here and Reset settings returns here. A visitor's
 * changes stay in their own session and never touch these values.
 *
 * Screens without controls read these values directly: the DMG-01 cell screen
 * on the Info tab shows the original panel under the room and the knob
 * positions below, never under a visitor's settings. So when a default is
 * improved here, every screen that uses it follows on the next release.
 *
 * Knob values are per screen id (app/screens.js SCREENS); a knob not listed
 * here starts at its profile's value. tests/app.test.mjs checks that every
 * value lies within its control's range. */

const freeze = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); };

export const DEFAULTS = freeze({
 /** The room: shared by every screen. */
 room: {
  // Room light: 19 degrees from straight on (a lamp above and a little behind the
  // viewer; at 45 degrees the DMG-01's reflector shadow doubled thin lines), from
  // 307 degrees (top left, a little toward the left), 15 degrees wide (a typical
  // lamp), at normal room brightness.
  lighting: {angleDeg: 19, azimuthDeg: 307, sourceDeg: 15, exposure: 1, glare: true, spinDeg: 0},
  /** panel temperature (°C), on screens where it matters */
  celsius: 25,
  /** reflector shadow, on screens that offer the inspection switch; off is not physical */
  shadow: true,
  /** the lens's condition, on screens that offer it: false = in the box, true = used (scratches) */
  used: false,
  /** the LCD switched on, on screens that have a power switch */
  power: true,
  /** room illuminance (lux), on screens that use it; null = the profile's own value */
  roomLux: null
 },

 /** Knob positions on each device, by screen id. */
 knobs: {
  'dmg-01-lcd': {contrast: 1},
  'p39-crt': {brightness: 0, contrast: 1}
 }
});

/** A screen's default knob positions: the listed ones, else each control's profile value. */
export function defaultKnobs(screen, controls) {
 const listed = DEFAULTS.knobs[screen.id] ?? {};
 return Object.fromEntries(controls.map(c => [c.key, listed[c.key] ?? c.initial]));
}
