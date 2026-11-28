/* The original DMG-01 panel, cells and all: the public entry.
 *
 * Shown on the Info tab of the DMG-01 LCD screen. The physics is the DMG-01
 * panel's (panels/dmg-01/), shared with that screen; this adds the 160 × 144
 * cells and the gaps between them. It has no controls of its own: the app
 * runs it under the defaults (app/cells.js).
 * The app and the tests import from here, never from the files behind it. */

export * from './model.js';
export {createRenderer, VERSION} from './renderer.js';
