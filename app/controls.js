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
import {refractionOffsetMm} from '../optics/room.js';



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

/** One labelled slider row: name and value on top, the slider below, and optional words
 * under its two ends (ends: ['hard', 'soft']). */
function slider({label, min, max, step, value, format, onInput, ends}) {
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
 if (ends) {
  const under = Object.assign(document.createElement('div'), {className: 'ends'});
  under.append(...ends.map(text => Object.assign(document.createElement('i'), {textContent: text})));
  row.append(under);
 }
 return row;
}


// ---------------------------------------------------------------------------
// The light: a lamp (direction, tilt, size, brightness), and its diffuse bounces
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
   currentRenderer().setLighting(lightingFor(def, profile, next));
   castShadow(settings.lighting);
  };
  // Art-directed shadows on even lighting (v0.52.0), with the lights laid out as a 3D program
  // has them (v0.53.0). The lamp lights the screen evenly (lighting.even) and its direction,
  // tilt and size are set for the shadows they cast; every shadow (the reflector's and the
  // frame's) still comes from that one lamp ray through the real glass. The room light fills
  // every shadow evenly; it has no shape of its own, so its only control is its brightness.
  const geometry = profile?.sources?.geometry;
  const reflective = !def.roomLight(profile);
  const pct = v => Math.round(100 * v);
  el.lighting.replaceChildren(
   // Lamp brightness: on a reflective screen. With the room light, 100% in all shows the measured colours.
   ...!reflective ? [] : [slider({label: 'Lamp brightness', min: LAMP[0], max: LAMP[1], step: 5, value: pct(lampOf(settings.lighting)),
    format: v => v + '%', onInput: v => setLight(mix(v / 100, roomOf(settings.lighting)))})],
   // Shadow direction: where the shadows fall; the lamp sits on the opposite side.
   slider({label: 'Shadow direction', min: 0, max: 355, step: 5, value: shadowDirOf(settings.lighting.azimuthDeg),
    format: showDirection, onInput: v => setLight({azimuthDeg: azimuthOf(v)})}),
   // Shadow depth: how far the shadows reach. Set as the lamp's tilt (even in shadow length
   // across a gap); shown, where the panel has one, as the reflector shadow's offset.
   slider({label: 'Shadow depth', min: 0, max: 100, step: 1, value: distanceOf(settings.lighting.angleDeg),
    format: v => geometry ? refractionOffsetMm(geometry, tiltOf(v)).toFixed(2) + ' mm' : String(v),
    onInput: v => setLight({angleDeg: tiltOf(v)})}),
   // Shadow softness: the lamp's size, from a point (hard edges) to a broad source (soft edges).
   // The only softness control, as in a 3D program (a sun's angle, an area light's size).
   slider({label: 'Shadow softness', min: 0, max: 100, step: 1, value: softnessOf(settings.lighting.sourceDeg),
    format: String, ends: ['hard', 'soft'], onInput: v => setLight({sourceDeg: sourceOf(v)})}),
   // Room light: the lamp's light off the walls and ceiling, from everywhere at once (a world
   // or skydome light). It lifts every shadow; it never goes out, so no shadow is ever black.
   ...!reflective ? [] : [slider({label: 'Room light', min: ROOM[0], max: ROOM[1], step: 5, value: pct(roomOf(settings.lighting)),
    format: v => v + '%', onInput: v => setLight(mix(lampOf(settings.lighting), v / 100))})]);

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
