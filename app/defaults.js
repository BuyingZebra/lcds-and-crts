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
 /** The content the vector screen starts with (app/main.js CARD_FILES): the Crystal Clear card (owner, v0.57.0). */
 content: 'character',

 /** The room: shared by every screen. */
 room: {
  // Room light: a lamp at the top left, tilted 19 degrees from straight on
  // (at 45 degrees the DMG-01's reflector shadow doubles thin lines), 15 degrees wide;
  // its diffuse bounces give 35% of the light on the screen (assumed: a room lit by
  // one lamp, typically 30-50%; not measured), at normal room brightness.
  // even: the lamp's tilt and direction set the shadows only, never the brightness
  // (art-directed shadows, the owner's choice since v0.52.0; not physical, see room.js slantLight).
  lighting: {angleDeg: 19, azimuthDeg: 315, sourceDeg: 15, diffuse: .35, exposure: 1, even: true},
  /** panel temperature (°C), on screens where it matters */
  celsius: 25,
  /** the frame's height above the LCD (mm), on screens that offer Frame inset: the lens gap, 1.0 mm
   * (assumed; the DMG's is unpublished). Sets the frame's shadow only. */
  insetMm: 1,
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
