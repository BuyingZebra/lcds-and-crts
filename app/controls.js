/* The control panel, built from the screen's definition.
 *
 *   On the device   only the controls the real hardware has (definition.device)
 *   Surroundings    the room light, and the panel's temperature where it matters
 *
 * Settings live here, not in the renderer, so they survive switching screens:
 * the room is shared by every screen; each device keeps its own knob positions.
 * They start from app/defaults.js and stay in this session: nothing here
 * changes the defaults, or the Info tab's cell screen, which uses them. */

import {kindOf} from './screens.js';
import {DEFAULTS, defaultKnobs} from './defaults.js';

const DIRECTIONS = ['top', 'top right', 'right', 'bottom right', 'bottom', 'bottom left', 'left', 'top left'];
const describeDirection = v => DIRECTIONS[Math.round(v / 45) % 8] + ' (' + Math.round(v) + '°)';


// ===========================================================================
// Settings
// ===========================================================================

/** A fresh copy of the defaults (app/defaults.js): this session's settings start there. */
const defaults = () => ({...structuredClone(DEFAULTS.room), knobs: {}});

const settings = defaults();

/** The settings in use for a screen, for the diagnostic report. */
export function currentSettings(screen) {
 return {lighting: {...settings.lighting}, celsius: settings.celsius, shadow: settings.shadow, used: settings.used, power: settings.power, knobs: {...settings.knobs[screen.id]}};
}

/** Every control back to its default: the room and this device's knobs. */
export function resetSettings(screen) {
 const {knobs, ...room} = defaults();
 Object.assign(settings, room);
 delete settings.knobs[screen.id];
}

/** A device's knob positions in this session, starting from its defaults. */
function knobsFor(screen, profile) {
 settings.knobs[screen.id] ??= defaultKnobs(screen, kindOf(screen).definition.device(profile));
 return settings.knobs[screen.id];
}

const clampTo = ([lo, hi], v) => Math.min(hi, Math.max(lo, v));

/** The device's shadow on the page falls away from the room light: as long as
 * the old fixed shadow at 45 degrees, none with the light straight on, at most twice. */
function castShadow({angleDeg, azimuthDeg}) {
 const length = Math.min(2, Math.tan(angleDeg * Math.PI / 180)), az = azimuthDeg * Math.PI / 180;
 const root = document.documentElement.style;
 root.setProperty('--shadow-x', (-Math.sin(az) * length).toFixed(3));
 root.setProperty('--shadow-y', (Math.cos(az) * length).toFixed(3));
}


// ===========================================================================
// Applying settings to a renderer
// ===========================================================================

/** Give a renderer the room and its device's knob positions. */
export function applySettings(screen, profile, renderer) {
 const def = kindOf(screen).definition;
 def.prepare(renderer);
 renderer.setLighting(settings.lighting);
 castShadow(settings.lighting);
 const range = def.temperatureRange(profile);
 if (range) renderer.setTemperature(clampTo(range, settings.celsius));
 if (def.shadowSwitch) renderer.setShadow(settings.shadow);
 if (def.powerSwitch) renderer.setPower(settings.power);
 if (def.conditionSwitch) renderer.setCondition(settings.used ? 'used' : 'box');
 const room = def.roomLight(profile);
 if (room) room.apply(renderer, settings.roomLux ??= room.initial);
 const knobs = knobsFor(screen, profile);
 for (const control of def.device(profile)) control.apply(renderer, knobs[control.key]);
}


// ===========================================================================
// Building the panel
// ===========================================================================

/** One labelled slider row: name and value on top, the slider below. */
function slider({label, min, max, step, value, format, onInput}) {
 const row = document.createElement('label');
 row.className = 'row';
 const name = Object.assign(document.createElement('span'), {textContent: label});
 const input = Object.assign(document.createElement('input'), {type: 'range', min, max, step, value});
 const out = document.createElement('output');
 const show = () => {
  out.textContent = format(Number(input.value));
  input.style.setProperty('--fill', ((input.value - min) / (max - min) * 100) + '%');
 };
 input.addEventListener('input', () => { onInput(Number(input.value)); show(); });
 show();
 row.append(name, input, out);
 return row;
}


// ---------------------------------------------------------------------------
// The light, as Photoshop's drop shadow: Angle, Distance, Size
// ---------------------------------------------------------------------------

const MAX_TILT_DEG = 75;                          // Distance at its end: the light 75 degrees off straight on
const SOURCE_MIN_DEG = .5, SOURCE_MAX_DEG = 90;   // Size: the sun, to an overcast sky

/** Distance (0-100) to the light's tilt from straight on. A shadow cast across a gap is
 * the gap times tan(tilt), so the slider is even in shadow length, not in angle. */
const tiltOf = v => +(Math.atan(v / 100 * Math.tan(MAX_TILT_DEG * Math.PI / 180)) * 180 / Math.PI).toFixed(2);
const distanceOf = deg => Math.round(100 * Math.tan(Math.min(MAX_TILT_DEG, deg) * Math.PI / 180) / Math.tan(MAX_TILT_DEG * Math.PI / 180));

/** Size (0-100) to the light's width (degrees across), on a log scale. */
const sourceOf = v => +(SOURCE_MIN_DEG * (SOURCE_MAX_DEG / SOURCE_MIN_DEG) ** (v / 100)).toPrecision(3);
const softnessOf = deg => Math.round(100 * Math.log(Math.max(SOURCE_MIN_DEG, deg) / SOURCE_MIN_DEG) / Math.log(SOURCE_MAX_DEG / SOURCE_MIN_DEG));
const describeSource = deg => deg < 1 ? 'hard · sun' : deg < 6 ? 'hard · bare bulb' : deg < 22 ? 'shaded lamp' : deg < 50 ? 'soft · window' : 'soft · overcast';

/** Photoshop's angle dial: a circle with a needle pointing to where the light comes from.
 * Drag round it, or use the arrow keys (5 degrees a step). 0 is the top, clockwise. */
function angleDial({get, set}) {
 const row = Object.assign(document.createElement('div'), {className: 'row dial-row'});
 const name = Object.assign(document.createElement('span'), {textContent: 'Angle'});
 const out = document.createElement('output');
 const dial = Object.assign(document.createElement('div'), {className: 'dial', tabIndex: 0});
 dial.setAttribute('role', 'slider');
 dial.setAttribute('aria-label', 'Angle: where the light comes from');
 dial.setAttribute('aria-valuemin', '0');
 dial.setAttribute('aria-valuemax', '359');
 const needle = Object.assign(document.createElement('span'), {className: 'dial-needle'});
 dial.append(needle);
 const show = () => {
  const a = Math.round(get()) % 360;
  needle.style.transform = `rotate(${a}deg)`;
  out.textContent = describeDirection(a);
  dial.setAttribute('aria-valuenow', String(a));
  dial.setAttribute('aria-valuetext', out.textContent);
 };
 const put = deg => { set(Math.round((deg % 360 + 360) % 360)); show(); };
 const fromEvent = e => {
  const b = dial.getBoundingClientRect();
  const x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2;
  if (Math.hypot(x, y) > 2) put(Math.atan2(x, -y) * 180 / Math.PI);
 };
 dial.addEventListener('pointerdown', e => { dial.setPointerCapture(e.pointerId); fromEvent(e); e.preventDefault(); });
 dial.addEventListener('pointermove', e => { if (dial.hasPointerCapture(e.pointerId)) fromEvent(e); });
 dial.addEventListener('keydown', e => {
  const step = {ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5}[e.key];
  if (step) { e.preventDefault(); put(get() + step); }
 });
 show();
 row.append(name, dial, out);
 return row;
}

/** An on/off switch: its state, its label for that state, and what a click does. */
function toggle(get, text, flip) {
 const button = Object.assign(document.createElement('button'), {type: 'button', className: 'switch'});
 button.setAttribute('role', 'switch');
 const label = document.createElement('span');
 button.append(Object.assign(document.createElement('span'), {className: 'track'}), label);
 const showState = () => { button.setAttribute('aria-checked', String(get())); label.textContent = text(get()); };
 button.addEventListener('click', () => { flip(); showState(); });
 showState();
 return button;
}

/**
 * @param {Object<string, HTMLElement>} el  device, deviceNote, lighting, lightNote, room, roomNote, environment, envNote
 * @param {() => Object} currentRenderer   the stage's renderer at the time of the input
 */
export function createControls(el, currentRenderer) {

 /** Rebuild the panel for one screen, from the current settings. */
 function show(screen, profile) {
  const def = kindOf(screen).definition, knobs = knobsFor(screen, profile);

  // ---- Room light: the same for every screen
  const setLight = next => {
   Object.assign(settings.lighting, next);
   currentRenderer().setLighting(next);
   castShadow(settings.lighting);
  };
  el.lighting.replaceChildren(
   // Angle: where the light comes from; the shadows fall the other way.
   angleDial({get: () => settings.lighting.azimuthDeg, set: v => setLight({azimuthDeg: v})}),
   // Distance: how far the shadows reach. The light tilts away from straight on; the
   // panel's own gaps (the rear glass, the lens above the screen) turn that into length.
   slider({label: 'Distance', min: 0, max: 100, step: 1, value: distanceOf(settings.lighting.angleDeg),
    format: v => v ? String(v) : '0 · light straight on',
    onInput: v => setLight({angleDeg: tiltOf(v)})}),
   // Size: how big the light is, from the sun (hard shadows) to an overcast sky (soft).
   slider({label: 'Size', min: 0, max: 100, step: 1, value: softnessOf(settings.lighting.sourceDeg),
    format: v => describeSource(sourceOf(v)),
    onInput: v => setLight({sourceDeg: sourceOf(v)})}));

  // ---- On the device
  el.device.replaceChildren(...def.device(profile).map(control => slider({
   ...control, value: knobs[control.key],
   onInput: v => { knobs[control.key] = v; control.apply(currentRenderer(), v); }
  })));
  if (def.powerSwitch) el.device.append(toggle(() => settings.power, on => on ? 'Power on' : 'Power off · the panel relaxes, the light goes out',
   () => { settings.power = !settings.power; currentRenderer().setPower(settings.power); }));
  el.deviceNote.textContent = def.deviceNote(profile);

  // ---- Surroundings
  el.lightNote.textContent = def.lightNote;
  const room = def.roomLight(profile);
  el.room.replaceChildren();
  if (room) el.room.append(slider({
   ...room, label: 'Room brightness', value: settings.roomLux ?? room.initial,
   onInput: v => { settings.roomLux = v; room.apply(currentRenderer(), v); }
  }));
  el.roomNote.textContent = def.roomNote;
  el.roomNote.hidden = !room;
  const range = def.temperatureRange(profile);
  el.environment.replaceChildren();
  if (range) el.environment.append(slider({
   label: 'Panel temperature', min: range[0], max: range[1], step: 1, value: clampTo(range, settings.celsius),
   format: v => v + ' °C',
   onInput: v => { settings.celsius = v; currentRenderer().setTemperature(v); }
  }));
  el.envNote.textContent = def.temperatureNote;
  el.envNote.hidden = !range;
 }

 return Object.freeze({show});
}
