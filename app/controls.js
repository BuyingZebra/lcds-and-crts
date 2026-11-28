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
// The light: a pad for where it is, a slider for how hard or soft it is
// ---------------------------------------------------------------------------

const PAD_MAX_DEG = 75;                // the pad's rim: this far from straight on
const SOURCE_MIN_DEG = .5, SOURCE_MAX_DEG = 90;   // the sun, to an overcast sky

/** Hard-soft slider (0-100) to the light's width (degrees across), on a log scale. */
const sourceOf = v => +(SOURCE_MIN_DEG * (SOURCE_MAX_DEG / SOURCE_MIN_DEG) ** (v / 100)).toPrecision(3);
const softnessOf = deg => Math.round(100 * Math.log(Math.max(SOURCE_MIN_DEG, deg) / SOURCE_MIN_DEG) / Math.log(SOURCE_MAX_DEG / SOURCE_MIN_DEG));
const describeSource = deg => (deg < 1 ? 'sun' : deg < 6 ? 'bare bulb' : deg < 22 ? 'shaded lamp' : deg < 50 ? 'window' : 'overcast')
 + ' · ' + (deg < 10 ? deg.toFixed(1) : Math.round(deg)) + '°';

/** A round pad seen from above the screen, with the light as a dot: drag it (or use the
 * arrow keys). Its direction from the centre is where the light comes from; its distance
 * is how far from straight on (the centre is straight overhead, the rim 75 degrees). */
function lightPad({get, set}) {
 const row = Object.assign(document.createElement('div'), {className: 'row light-row'});
 const name = Object.assign(document.createElement('span'), {textContent: 'Light'});
 const out = document.createElement('output');
 const pad = Object.assign(document.createElement('div'), {className: 'light-pad', tabIndex: 0});
 pad.setAttribute('role', 'slider');
 pad.setAttribute('aria-label', 'Where the light is: drag, or use the arrow keys');
 const screen = Object.assign(document.createElement('span'), {className: 'light-pad-screen'});
 const dot = Object.assign(document.createElement('span'), {className: 'light-pad-dot'});
 pad.append(screen, dot);
 const show = () => {
  const {angleDeg, azimuthDeg} = get(), r = angleDeg / PAD_MAX_DEG, a = azimuthDeg * Math.PI / 180;
  dot.style.left = (50 + 50 * r * Math.sin(a)) + '%';
  dot.style.top = (50 - 50 * r * Math.cos(a)) + '%';
  const text = angleDeg < .5 ? 'straight on' : DIRECTIONS[Math.round(azimuthDeg / 45) % 8] + ' · ' + Math.round(angleDeg) + '°';
  out.textContent = text;
  pad.setAttribute('aria-valuetext', text);
 };
 /** Put the light at a point on the pad, x and y from -1 to 1 (y down). */
 const place = (x, y) => {
  const r = Math.min(1, Math.hypot(x, y));
  const azimuthDeg = r < 1e-3 ? get().azimuthDeg : (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360;
  set({angleDeg: Math.round(r * PAD_MAX_DEG), azimuthDeg: Math.round(azimuthDeg)});
  show();
 };
 const fromEvent = e => {
  const b = pad.getBoundingClientRect();
  place((e.clientX - b.left) / b.width * 2 - 1, (e.clientY - b.top) / b.height * 2 - 1);
 };
 pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); fromEvent(e); e.preventDefault(); });
 pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) fromEvent(e); });
 pad.addEventListener('keydown', e => {
  const step = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
  if (!step) return;
  e.preventDefault();
  const {angleDeg, azimuthDeg} = get(), r = angleDeg / PAD_MAX_DEG, a = azimuthDeg * Math.PI / 180;
  place(r * Math.sin(a) + step[0] * .05, -r * Math.cos(a) + step[1] * .05);
 });
 show();
 row.append(name, out, pad);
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
   // The room reflected in the glass, spun about the screen's up axis (as Blender's world rotation about Z).
   slider({label: 'Room', min: 0, max: 359, step: 1, value: settings.lighting.spinDeg ?? 0,
    format: v => 'turned ' + v + '°',
    onInput: v => setLight({spinDeg: v})}),
   // Where the light is: one drag sets its direction and its height above the screen.
   lightPad({get: () => settings.lighting, set: setLight}),
   // How big the light looks from the screen, from the sun (hard shadows, sharp glare,
   // bright glinting scratches) to an overcast sky (soft, almost no shadow, a broad sheen).
   slider({label: 'Softness', min: 0, max: 100, step: 1, value: softnessOf(settings.lighting.sourceDeg),
    format: v => describeSource(sourceOf(v)),
    onInput: v => setLight({sourceDeg: sourceOf(v)})}),
   // A viewing aid: hide the light mirrored in the glass when it gets in the way.
   toggle(() => settings.lighting.glare !== false,
    on => on ? 'Glare' : 'Glare off · viewing aid, not physical',
    () => setLight({glare: settings.lighting.glare === false})));

  // Inspection only: the reflector shadow off (light leaves where it entered).
  if (def.shadowSwitch) el.lighting.append(toggle(() => settings.shadow,
   on => on ? 'Reflector shadow' : 'Reflector shadow off · inspection, not physical',
   () => { settings.shadow = !settings.shadow; currentRenderer().setShadow(settings.shadow); }));

  // The lens's condition: in the box (as new), or used (procedural scratches; wear varies by unit).
  if (def.conditionSwitch) el.lighting.append(toggle(() => settings.used,
   on => on ? 'Used · scratches on the lens (typical, not measured)' : 'In the box · lens as new',
   () => { settings.used = !settings.used; currentRenderer().setCondition(settings.used ? 'used' : 'box'); }));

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
