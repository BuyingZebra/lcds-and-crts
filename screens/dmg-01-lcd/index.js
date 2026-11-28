/* DMG-01 LCD screen: the kind's public entry.
 *
 * The Nintendo DMG-01 panel (panels/dmg-01/: its measured data and physics,
 * shared with the cell screen on the Info tab), fed vector shapes in its four
 * drive levels. Each point's level is looked up, never derived from
 * brightness, and the memory is per point inside each screen pixel, so the
 * panel is as sharp enlarged as small (renderer.js). There is no 160 × 144
 * grid: that is the difference from the original panel.
 * The app and the tests import from here, never from the files behind it. */

export * from '../../panels/dmg-01/model.js';
export {createRenderer, VERSION} from './renderer.js';
export {definition} from './definition.js';
