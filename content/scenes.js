/* What the screens show, placed in panel millimetres. The design decisions
 * live here, before any screen:
 *
 *   PANEL                          the panel the test card fills (mm)
 *   cardScene(card, star, timeMs)  the test card from an SVG file, with a turning star
 *   paintScene(ctx, scene)         the same shapes painted on a 2D canvas, for
 *                                  screens that take a picture (the P39 CRT)
 *
 * A scene is [{shape, matrix}]: a shape as vector/svg.js reads it, and the
 * matrix from its units to panel millimetres. Each shape's paint is one of the
 * four drive levels (0 white, 1 light, 2 dark, 3 black). */

import {DRIVE_GREYS} from '../vector/geometry.js';

/** The panel the test card is drawn for: the DMG-01's active area, 47 × 43 mm
 * (tools/vector_test_cards.py: 470 × 430 units, 10 per mm). */
export const PANEL = Object.freeze({w: 47, h: 43});

/** Where the turning star sits on the card (card units): its circle's centre, and
 * the star's diameter, 10 units inside the circle (tools/vector_test_cards.py STAR_*). */
const STAR = Object.freeze({cx: 362, cy: 128, d: 164});

/** STAR_PERIOD_MS: one turn of the star. Moving edges show each screen's response. */
const STAR_PERIOD_MS = 12000;

/** A test card (read by vector/svg.js) filling the panel, with the star turning
 * once every 12 s at its centre: moving edges show the screen's response. */
export function cardScene(card, star, timeMs) {
 const sx = PANEL.w / card.width, sy = PANEL.h / card.height, out = [];
 for (const shape of card.shapes) out.push({shape, matrix: [sx, 0, 0, sy, 0, 0]});
 if (star) {
  const a = timeMs / STAR_PERIOD_MS * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
  // The star fills its circle on the card (STAR); its own centre is (h, h) once
  // its viewBox origin is moved to (0, 0).
  const k = STAR.d * sx / star.width, cx = STAR.cx * sx, cy = STAR.cy * sy, h = star.width / 2;
  out.push(...star.shapes.map(shape => ({shape, matrix: [k * c, k * s, -k * s, k * c,
   cx - k * (c * h - s * h), cy - k * (s * h + c * h)]})));
 }
 return out;
}

/** Subpaths (vector/geometry.js parsePath) as a Path2D. */
function path2D(subpaths) {
 const p = new Path2D();
 for (const sp of subpaths) {
  p.moveTo(sp.start[0], sp.start[1]);
  for (const seg of sp.segs) {
   if (seg.type === 'L') p.lineTo(seg.p[0], seg.p[1]);
   else p.bezierCurveTo(seg.c1[0], seg.c1[1], seg.c2[0], seg.c2[1], seg.p[0], seg.p[1]);
  }
  if (sp.closed) p.closePath();
 }
 return p;
}

const grey = value => { const g = DRIVE_GREYS[value]; return 'rgb(' + g + ',' + g + ',' + g + ')'; };

/** Paint a scene on a 2D context already scaled to millimetres, each shape in
 * its drive level's grey (255, 170, 85, 0), in order, last on top. A picture
 * screen then reads the greys back as its own levels (the P39's TTL mapping). */
export function paintScene(ctx, scene) {
 for (const {shape, matrix} of scene) {
  ctx.save();
  ctx.transform(...matrix);
  if (shape.fill) {
   ctx.fillStyle = grey(shape.fill.value);
   ctx.fill(path2D(shape.fill.subpaths), shape.fill.rule === 'evenodd' ? 'evenodd' : 'nonzero');
  }
  if (shape.stroke) {
   const s = shape.stroke;
   ctx.strokeStyle = grey(s.value);
   ctx.lineWidth = s.width;
   ctx.lineCap = s.cap;
   ctx.lineJoin = s.join;
   ctx.miterLimit = s.miterLimit;
   ctx.stroke(path2D(s.subpaths));
  }
  ctx.restore();
 }
}
