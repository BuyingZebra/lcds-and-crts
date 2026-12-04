/* The screens the app offers, and how to load them.
 *
 * To add a screen (a new phosphor, say): build its profile into profiles/,
 * give it its defaults (app/defaults.js), add an entry to SCREENS with the kind
 * that renders it, and list the profile in sw.js. Its button appears under its
 * family on its own. */

import * as dmg from '../screens/dmg-01-lcd/index.js';
import * as crt from '../screens/crt/index.js';


/**
 * What a screen kind tells the app (screens/<kind>/definition.js).
 * @typedef {Object} ScreenDefinition
 * @property {boolean} [scene]                       content as shapes in drive levels (renderer.setScene), not a picture
 * @property {boolean} [cells]                       the Info tab shows the original panel's cells (screens/dmg-01-cells/)
 * @property {boolean} [conditionSwitch]             a lens condition switch (renderer.setCondition: in the box / used)
 * @property {(profile: Object) => {min:number, max:number, initial:number}} [frameInset]  the frame's height above the LCD (renderer.setInset)
 * @property {boolean} [shadowSwitch]                the reflector-shadow inspection switch (renderer.setShadow)
 * @property {boolean} [powerSwitch]                 the LCD power switch (renderer.setPower)
 * @property {(renderer:Object) => void} prepare        reset settings that only some profiles change
 * @property {(P:Object) => DeviceControl[]} device     the real device's controls, and only those
 * @property {(P:Object) => (DeviceControl|null)} roomLight  room brightness control, or null where it changes nothing
 * @property {string} roomNote                      one line under the room brightness control
 * @property {(P:Object) => (number[]|null)} temperatureRange  valid panel temperatures, or null
 * @property {string} temperatureNote               one line under Panel temperature
 * @property {string} lightNote                     one line above the light's controls (the full story goes in facts)
 * @property {(P:Object) => string} driveNote           shown on the Info tab
 * @property {(P:Object, renderer:Object) => string[][]} facts  [label, value] rows for the Info tab
 *
 * @typedef {Object} DeviceControl
 * @property {string} key  @property {string} label
 * @property {number} min  @property {number} max  @property {number} step  @property {number} initial
 * @property {(v:number) => string} format
 * @property {string} hint  one short line under the control: what it does
 * @property {(renderer:Object, v:number) => void} apply
 *
 * @typedef {Object} Screen
 * @property {string} id        the screen's id; also its profile's (profiles/<id>.json) unless profile says otherwise
 * @property {string} [profile] the profile's id, where several screens share one
 * @property {'dmg'|'crt'} kind
 * @property {'lcd'|'crt'} family
 * @property {string} short     its button
 * @property {string[]} sub     the two lines beside the card title
 * @property {string} label     its full name
 */

export const KINDS = Object.freeze({dmg, crt});

export const FAMILIES = Object.freeze({
 lcd: Object.freeze({title: 'LCD', picker: 'Panel'}),
 crt: Object.freeze({title: 'CRT', picker: 'Phosphor'})
});

/** @type {readonly Screen[]} */
export const SCREENS = Object.freeze([
 {id: 'dmg-01-lcd', profile: 'dmg-01-stn', kind: 'dmg', family: 'lcd', short: 'DMG-01', sub: ['Reflective STN', '4 shades · DMG-01'],
  label: 'DMG-01 LCD screen'},
 {id: 'p39-crt', profile: 'crt-5151-p39', kind: 'crt', family: 'crt', short: 'P39', sub: ['Green phosphor', 'P39 · IBM 5151'],
  label: 'P39 Phosphor CRT screen'}
].map(Object.freeze));


// ---------------------------------------------------------------------------
// Lookup
// ---------------------------------------------------------------------------

export const screenById = id => SCREENS.find(s => s.id === id) ?? SCREENS[0];
export const screensIn = family => SCREENS.filter(s => s.family === family);
export const kindOf = screen => KINDS[screen.kind];
export const profileId = screen => screen.profile ?? screen.id;


// ---------------------------------------------------------------------------
// Profiles: fetched once, checked against their kind's required fields
// ---------------------------------------------------------------------------

const profiles = new Map();

export async function loadProfile(screen) {
 const id = profileId(screen);
 if (!profiles.has(id)) {
  const response = await fetch(new URL('../profiles/' + id + '.json', import.meta.url));
  if (!response.ok) throw new Error('Could not load the screen profile ' + id + ' (' + response.status + ')');
  profiles.set(id, kindOf(screen).checkProfile(await response.json()));
 }
 return profiles.get(id);
}
