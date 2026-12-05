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



// ===========================================================================
// Settings
// ===========================================================================

/** A fresh copy of the defaults (app/defaults.js): this session's settings start there. */
const defaults = () => ({...structuredClone(DEFAULTS.room), knobs: {}});

const settings = defaults();

/** The settings in use for a screen, for the diagnostic report. */
export function currentSettings(screen) {
 return {lighting: {...settings.lighting}, insetMm: settings.insetMm, celsius: settings.celsius, shadow: settings.shadow, used: settings.used, power: settings.power, knobs: {...settings.knobs[screen.id]}};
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

/** The room light as a screen takes it. Brightness (exposure) is the lamp's on a reflective
 * screen; a screen that makes its own light (one with a room-brightness control) keeps 1. */
const lightingFor = (def, profile, lighting = settings.lighting) =>
 def.roomLight(profile) ? {...lighting, exposure: 1} : {...lighting};

/** Give a renderer the room and its device's knob positions. */
export function applySettings(screen, profile, renderer) {
 const def = kindOf(screen).definition;
 def.prepare(renderer);
 renderer.setLighting(lightingFor(def, profile));
 castShadow(settings.lighting);
 const range = def.temperatureRange(profile);
 if (range) renderer.setTemperature(clampTo(range, settings.celsius));
 if (def.shadowSwitch) renderer.setShadow(settings.shadow);
 if (def.frameInset) renderer.setInset(settings.insetMm);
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

/** One short line under a control: what it does (the full story is in Info). */
const hintLine = text => Object.assign(document.createElement('small'), {className: 'hint', textContent: text});

/** One labelled slider row: name and value on top, the slider below, optional words
 * under its two ends (ends: ['hard', 'soft']; by default its lowest and highest values, as
 * the value is shown), and a one-line hint. */
function slider({label, min, max, step, value, format, onInput, ends = [format(Number(min)), format(Number(max))], hint}) {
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
 {
  const under = Object.assign(document.createElement('div'), {className: 'ends'});
  under.append(...ends.map(text => Object.assign(document.createElement('i'), {textContent: text})));
  row.append(under);
 }
 if (hint) row.append(hintLine(hint));
 return row;
}


// ---------------------------------------------------------------------------
// The light: a lamp (direction, tilt, size, brightness), and its diffuse bounces
// ---------------------------------------------------------------------------

// The lamp's angle is fixed at the default (19°): the pixels' shadows keep one length, set by
// the fixed rear glass. The frame's shadow is set with Frame inset instead (v0.55.0).
const SOURCE_MIN_DEG = .5, SOURCE_MAX_DEG = 30;   // Size: the sun, to a large lamp close by. Wider is the room light.

/** Size (0-100) to the light's width (degrees across), on a log scale. */
const sourceOf = v => +(SOURCE_MIN_DEG * (SOURCE_MAX_DEG / SOURCE_MIN_DEG) ** (v / 100)).toPrecision(3);
const softnessOf = deg => Math.round(100 * Math.log(Math.max(SOURCE_MIN_DEG, deg) / SOURCE_MIN_DEG) / Math.log(SOURCE_MAX_DEG / SOURCE_MIN_DEG));

/** Shadow direction (where the shadows fall, degrees clockwise from up) to and from the
 * lamp's azimuth (where the light comes from): opposite sides. */
const azimuthOf = shadowDeg => (shadowDeg + 180) % 360;
const shadowDirOf = azimuthDeg => Math.round((azimuthDeg + 180) % 360);
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const showDirection = deg => ARROWS[Math.round(deg / 45) % 8] + ' ' + deg + '°';

/** The two lights, as a 3D program has them: the lamp (a sun or distant light: brightness,
 * direction, tilt, size) and the room light (a world or skydome light: brightness only).
 * Each brightness is a percentage of the light that shows the measured colours; together
 * they are lighting.exposure, and the room light's part of it is lighting.diffuse. */
const LAMP = [0, 200], ROOM = [10, 100];
/** The room light never goes below 10%: no real room is black, so no shadow is either (assumed floor). */
const lampOf = l => (l.exposure ?? 1) * (1 - (l.diffuse ?? 0));
const roomOf = l => (l.exposure ?? 1) * (l.diffuse ?? 0);
const mix = (lamp, room) => ({exposure: lamp + room, diffuse: room / (lamp + room)});

/** An on/off switch: its state, its label for that state, what a click does, and a one-line hint. */
function toggle(get, text, flip, hint) {
 const button = Object.assign(document.createElement('button'), {type: 'button', className: 'switch'});
 button.setAttribute('role', 'switch');
 const label = document.createElement('span');
 button.append(Object.assign(document.createElement('span'), {className: 'track'}), label);
 const showState = () => { button.setAttribute('aria-checked', String(get())); label.textContent = text(get()); };
 button.addEventListener('click', () => { flip(); showState(); });
 showState();
 if (!hint) return button;
 const row = Object.assign(document.createElement('div'), {className: 'switch-row'});
 row.append(button, hintLine(hint));
 return row;
}

/**
 * @param {Object<string, HTMLElement>} el  device, lighting, lightNote, room, environment
 * @param {() => Object} currentRenderer   the stage's renderer at the time of the input
 */
export function createControls(el, currentRenderer) {

 /** Rebuild the panel for one screen, from the current settings. */
 function show(screen, profile) {
  const def = kindOf(screen).definition, knobs = knobsFor(screen, profile);

  // ---- Room light: the same for every screen
  const setLight = next => {
   Object.assign(settings.lighting, next);
   currentRenderer().setLighting(lightingFor(def, profile, next));
   castShadow(settings.lighting);
  };
  // The lights as a 3D program has them (v0.53.0). The lamp lights the screen evenly
  // (lighting.even) from a fixed angle, so the pixels' shadows keep the one length the fixed
  // rear glass gives them; its direction and size are set here, and the frame's shadow with
  // Frame inset (v0.55.0). Soft shadows come from the lamp's disc (v0.54.0). The room light
  // fills every shadow evenly; it has no shape of its own, so its only control is its brightness.
  const reflective = !def.roomLight(profile);
  const pct = v => Math.round(100 * v);
  el.lighting.replaceChildren(
   // Lamp brightness: on a reflective screen. With the room light, 100% in all shows the measured colours.
   ...!reflective ? [] : [slider({label: 'Lamp brightness', min: LAMP[0], max: LAMP[1], step: 5, value: pct(lampOf(settings.lighting)),
    format: v => v + '%', hint: 'The lamp\'s strength. With 35% room light, 65% shows the measured colours.',
    onInput: v => setLight(mix(v / 100, roomOf(settings.lighting)))})],
   // Shadow direction: where the shadows fall; the lamp sits on the opposite side.
   slider({label: 'Shadow direction', min: 0, max: 355, step: 5, value: shadowDirOf(settings.lighting.azimuthDeg),
    format: showDirection, ends: ['0°', '355°'], hint: 'Which way shadows fall; the light comes from the other side.', onInput: v => setLight({azimuthDeg: azimuthOf(v)})}),
   // Shadow softness: the lamp's size, from a point (hard edges) to a broad source (soft edges).
   // The only softness control, as in a 3D program (a sun's angle, an area light's size).
   slider({label: 'Shadow softness', min: 0, max: 100, step: 1, value: softnessOf(settings.lighting.sourceDeg),
    format: String, ends: ['hard', 'soft'], hint: 'The light\'s size: small gives crisp edges, large soft ones.', onInput: v => setLight({sourceDeg: sourceOf(v)})}),
   // Frame inset: how far the image sits below the black frame. A deeper inset lengthens the
   // frame's shadow and darkens the room light near the frame; the pixels' shadows stay put.
   ...!def.frameInset ? [] : [(() => { const r = def.frameInset(profile); return slider({label: 'Frame inset', min: r.min, max: r.max, step: .1,
    value: settings.insetMm ?? r.initial, format: v => v.toFixed(1) + ' mm', hint: 'How deep the screen sits under the frame: sets the frame\'s shadow.',
    onInput: v => { settings.insetMm = v; currentRenderer().setInset(v); }}); })()],
   // Room light: the lamp's light off the walls and ceiling, from everywhere at once (a world
   // or skydome light). It lifts every shadow; it never goes out, so no shadow is ever black.
   ...!reflective ? [] : [slider({label: 'Room light', min: ROOM[0], max: ROOM[1], step: 5, value: pct(roomOf(settings.lighting)),
    format: v => v + '%', hint: 'Light bounced off the room. It fills every shadow.',
    onInput: v => setLight(mix(lampOf(settings.lighting), v / 100))})]);

  // ---- On the device
  el.device.replaceChildren(...def.device(profile).map(control => slider({
   ...control, value: knobs[control.key],
   onInput: v => { knobs[control.key] = v; control.apply(currentRenderer(), v); }
  })));
  if (def.powerSwitch) el.device.append(toggle(() => settings.power, on => on ? 'Power on' : 'Power off',
   () => { settings.power = !settings.power; currentRenderer().setPower(settings.power); },
   'Off cuts the drive: the image fades as the crystal relaxes.'));

  // ---- Surroundings
  el.lightNote.textContent = def.lightNote;
  el.lightNote.hidden = !def.lightNote;
  const room = def.roomLight(profile);
  el.room.replaceChildren();
  if (room) el.room.append(slider({
   ...room, label: 'Room brightness', value: settings.roomLux ?? room.initial, hint: def.roomNote,
   onInput: v => { settings.roomLux = v; room.apply(currentRenderer(), v); }
  }));
  const range = def.temperatureRange(profile);
  el.environment.replaceChildren();
  if (range) el.environment.append(slider({
   label: 'Panel temperature', min: range[0], max: range[1], step: 1, value: clampTo(range, settings.celsius),
   format: v => v + ' °C', hint: def.temperatureNote,
   onInput: v => { settings.celsius = v; currentRenderer().setTemperature(v); }
  }));
 }

 return Object.freeze({show});
}
