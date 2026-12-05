/* DMG-01 LCD screen, as the app presents it. Everything about the panel is
 * shared with every DMG-01 screen (panels/dmg-01/definition.js); this adds
 * how the picture arrives and how it is laid out. */

import {panel} from '../../panels/dmg-01/definition.js';

/** @type {import('../../app/screens.js').ScreenDefinition} */
export const definition = Object.freeze({
 ...panel,
 scene: true,                     // content as shapes in drive levels (renderer.setScene), not a picture
 cells: true,                     // the Info tab shows the original panel, cells and all (screens/dmg-01-cells/)

 driveNote: P => panel.driveNote(P) + ' The content arrives as vector shapes in the four drive levels, '
  + 'so nothing about it is read from brightness or rounded, and there is no 160 × 144 grid.',

 facts(P, renderer) {
  const rows = panel.facts(P, renderer), i = renderer.info();
  const input = ['Input', 'vector shapes, drawn on the GPU at points inside each screen pixel with no smoothing: each point takes the drive level '
   + 'of the shape under it, last shape on top. Paints must be one of 255, 170, 85, 0 at full opacity; they are looked up, never rounded, '
   + 'and a file with any other paint is refused. Filled curves are exact at every point (each point near a curve tests the curve itself); stroked curves are straightened to within 0.2 point at whatever size the panel is drawn'];
  const content = ['Content', 'a vector test card (content/test-card.svg, tools/vector_test_cards.py) with a star turning once every 12 s'];
  const memory = ['Memory', 'per point, not per screen pixel: ' + i.pointsPerPixel + ' × ' + i.pointsPerPixel + ' points inside each pixel ('
   + Math.round(i.dotPitchUm) + ' µm apart), each with its own crystal state (16 bits) and drive level, like a dot of the panel; one ion charge per pixel. '
   + 'A moving edge leaves every point its own history, so nothing is averaged. The cost grows with the points, not with the panel\'s size'];
  const grid = ['No cell grid', 'the original panel has 160 × 144 cells with gaps between them (shown above); this screen has none, '
   + 'so vector art keeps its own edges at any size'];
  rows.splice(2, 0, input, content, memory, grid);
  return rows;
 }
});
