/* Vector input, the GPU part: shapes drawn straight into the processor's input,
 * at the panel's dot size, with no smoothing.
 *
 *   createVectorPainter(gl) -> {draw(framebuffer, [w, h], items, rects?), box(item)}
 *   item = {shape, matrix, value?}: a shape from svg.js (or built in code), and the
 *          matrix from its units to panel dots (x right, y down); value, if given,
 *          is the fill's drive level for this draw (content/animate.js), in place of its own
 *
 * Each dot takes the drive level of the shape at its centre, last shape on top.
 * The GPU samples dot centres and the target has no multisampling, so no dot
 * ever gets a value between two shapes: there is nothing to round.
 *
 * Fills: a convex outline is drawn directly; any other outline (holes,
 * overlaps, self-crossing, either fill rule) by stencil-then-cover: count the
 * windings at each dot in the stencil buffer, then paint where the rule says
 * inside. Strokes: triangles from geometry.js, all of one value.
 * Fills with curves are exact (v0.61.0): the straightened outline (within a fifth of
 * a dot) fills the stencil except a strip along the curves, where each dot counts the
 * true curve's crossings (EXACT_FRAG; twin geometry.js windingAt). Stroke curves are
 * still flattened to within a fifth of a dot. Output: r = drive level / 3 (0 white .. 1 black).
 *
 * Speed: each shape's triangles are built once, in the shape's own units, and
 * kept on the GPU; the matrix is applied there, per shape. A shape is rebuilt
 * only when its flattening tolerance crosses a power of two (the panel enlarged
 * or shrunk about two-fold), and dropped after SWEEP_DRAWS draws unused. The
 * triangles are the same ones, moved by the same matrix: strokes keep their
 * width under rotation and even scaling, and under uneven scaling are drawn
 * as SVG specifies (the outline transformed with the shape). */

import {flatten, fanTriangles, convexTriangles, strokeTriangles, maxScale, hasCurves, curvePieces, pieceBands, CROSSING_STEPS} from './geometry.js';

/** Largest distance (dots) between a curve and its flattened outline. */
const TOLERANCE_DOTS = .2;
/** Draws a stored shape may go unused before its GPU copy is released. */
const SWEEP_DRAWS = 120;

const VERT = `#version 300 es
in vec2 aPos;uniform vec2 uSize,uT;uniform vec4 uM;
void main(){
 vec2 d=vec2(uM.x*aPos.x+uM.z*aPos.y,uM.y*aPos.x+uM.w*aPos.y)+uT;
 gl_Position=vec4(d.x/uSize.x*2.0-1.0,1.0-d.y/uSize.y*2.0,0.0,1.0);
}`;
const FRAG = `#version 300 es
precision highp float;uniform float uValue;out vec4 o;
void main(){o=vec4(uValue/3.0,0.0,0.0,1.0);}`;

/** Texels per row of a shape's piece texture. */
const PIECE_ROW = 1024;

/* Exact fill (geometry.js windingAt is its twin): each dot counts the outline's pieces that
 * cross a ray from its centre to +x, in the shape's own units. Drawn over the outline's box.
 * Only the pieces of the dot's band are tested (geometry.js pieceBands): texel b of the piece
 * texture gives band b's lines (first, count) and cubics (first, count). */
const EXACT_FRAG = `#version 300 es
precision highp float;precision highp int;
uniform float uValue,uHeight;uniform vec4 uInv;uniform vec2 uT;
uniform vec3 uBands;uniform bool uEvenOdd;uniform highp sampler2D uPieces;
out vec4 o;
vec4 piece(int i){return texelFetch(uPieces,ivec2(i%${PIECE_ROW},i/${PIECE_ROW}),0);}
void main(){
 // The dot's centre (x right, y down), back to the shape's units.
 vec2 d=vec2(gl_FragCoord.x,uHeight-gl_FragCoord.y)-uT;
 float x=uInv.x*d.x+uInv.z*d.y,y=uInv.y*d.x+uInv.w*d.y;
 int w=0;
 ivec4 band=ivec4(piece(clamp(int(floor((y-uBands.x)*uBands.y)),0,int(uBands.z)-1)));
 ivec2 uLines=band.xy,uCubics=band.zw;
 for(int i=0;i<uLines.y;i++){
  vec4 l=piece(uLines.x+i);bool up=l.w>l.y;
  if(y<min(l.y,l.w)||y>=max(l.y,l.w))continue;
  float cx=l.x+(y-l.y)*(l.z-l.x)/(l.w-l.y);
  if(cx>x)w+=up?1:-1;
 }
 for(int i=0;i<uCubics.y;i++){
  vec4 e=piece(uCubics.x+2*i),c=piece(uCubics.x+2*i+1);bool up=e.w>e.y;
  if(y<min(e.y,e.w)||y>=max(e.y,e.w))continue;
  if(x>=max(max(e.x,e.z),max(c.x,c.z)))continue;
  if(x<min(min(e.x,e.z),min(c.x,c.z))){w+=up?1:-1;continue;}
  float lo=0.0,hi=1.0;
  for(int k=0;k<${CROSSING_STEPS};k++){
   float t=0.5*(lo+hi),u=1.0-t,yt=u*u*u*e.y+3.0*u*u*t*c.y+3.0*u*t*t*c.w+t*t*t*e.w;
   if((yt<y)==up)lo=t;else hi=t;
  }
  float t=0.5*(lo+hi),u=1.0-t,xt=u*u*u*e.x+3.0*u*u*t*c.x+3.0*u*t*t*c.z+t*t*t*e.z;
  if(xt>x)w+=up?1:-1;
 }
 if(uEvenOdd?(w&1)==0:w==0)discard;
 o=vec4(uValue/3.0,0.0,0.0,1.0);
}`;

/** The shape's triangles in its own units, at a tolerance (own units):
 * {fill: [x0,y0,...] or null, stencil (true: fill is a winding fan, then cover),
 *  cover: the outline's bounding box, stroke: [x0,y0,...]}. */
export function shapeTriangles(shape, tolerance, exact = false) {
 const out = {fill: null, stencil: false, cover: [], stroke: [], strip: [], pieces: null};
 if (shape.fill && exact && hasCurves(shape.fill.subpaths)) {
  // A fill with curves (Vello's sparse strips, in stencil form): the straightened outline
  // fills the stencil as below, except in a strip along it; there each dot tests the exact
  // outline (EXACT_FRAG). Outside the strip the two outlines agree: the curve never strays
  // further than the tolerance from its straightened copy, and the strip is wider than that.
  const polys = flatten(shape.fill.subpaths, tolerance);
  out.fill = fanTriangles(polys);
  out.stencil = true;
  out.pieces = curvePieces(shape.fill.subpaths);
  // The strip runs along the curves only (straight segments are exact as they are). Its
  // half-width is two tolerances: the curve strays at most one from its straightened copy,
  // and the second (at least a tenth of a dot) covers the GPU snapping the strip's edges
  // (WebGL places edges to at least 1/16 of a pixel).
  const h = 2 * tolerance;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const {points} of polys) for (const [px, py] of points) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  for (const sub of shape.fill.subpaths) {
   let at = sub.start;
   for (const g of sub.segs) {
    if (g.type === 'C') {
     const [{points}] = flatten([{start: at, segs: [g], closed: false}], tolerance);
     for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], b = points[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len === 0) continue;
      // A rectangle round the edge, reaching h past each end (covering its rounded ends).
      const ux = dx / len * h, uy = dy / len * h, p = [a[0] - ux, a[1] - uy], q = [b[0] + ux, b[1] + uy];
      const c1 = [p[0] - uy, p[1] + ux], c2 = [q[0] - uy, q[1] + ux], c3 = [q[0] + uy, q[1] - ux], c4 = [p[0] + uy, p[1] - ux];
      out.strip.push(...c1, ...c2, ...c3, ...c1, ...c3, ...c4);
     }
    }
    at = g.p;
   }
  }
  if (x0 <= x1) out.cover = [x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1];
 } else if (shape.fill) {
  const polys = flatten(shape.fill.subpaths, tolerance), convex = convexTriangles(polys);
  if (convex) out.fill = convex;
  else {
   out.fill = fanTriangles(polys);
   out.stencil = true;
   let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
   for (const p of polys) for (const [x, y] of p.points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
   if (x0 <= x1) out.cover = [x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1];
  }
 }
 if (shape.stroke) out.stroke = strokeTriangles(flatten(shape.stroke.subpaths, tolerance), shape.stroke, tolerance);
 return out;
}

export function createVectorPainter(gl, {exactCurves = true} = {}) {
 const compile = (type, src) => {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Vector input shader: ' + gl.getShaderInfoLog(s));
  return s;
 };
 const program = gl.createProgram();
 gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
 gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
 gl.bindAttribLocation(program, 0, 'aPos');
 gl.linkProgram(program);
 if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Vector input program: ' + gl.getProgramInfoLog(program));
 const u = name => gl.getUniformLocation(program, name);
 const uSize = u('uSize'), uM = u('uM'), uT = u('uT'), uValue = u('uValue');
 const exactProgram = gl.createProgram();
 gl.attachShader(exactProgram, compile(gl.VERTEX_SHADER, VERT));
 gl.attachShader(exactProgram, compile(gl.FRAGMENT_SHADER, EXACT_FRAG));
 gl.bindAttribLocation(exactProgram, 0, 'aPos');
 gl.linkProgram(exactProgram);
 if (!gl.getProgramParameter(exactProgram, gl.LINK_STATUS)) throw new Error('Vector input program (exact fill): ' + gl.getProgramInfoLog(exactProgram));
 const x = Object.fromEntries(['uSize', 'uM', 'uT', 'uValue', 'uHeight', 'uInv', 'uBands', 'uEvenOdd', 'uPieces'].map(n => [n, gl.getUniformLocation(exactProgram, n)]));

 /** shape -> {tolerance, vao, buffer, fill: [first, count], stencil, cover, stroke, used} */
 const stored = new Map();
 let draws = 0;
 let stats = {shapes: 0, stencilled: 0, triangles: 0, stored: 0, built: 0};

 /** The shape's GPU copy at this tolerance, building it if needed. */
 function copyOf(shape, tolerance) {
  let e = stored.get(shape);
  if (e && e.tolerance === tolerance) { e.used = draws; return e; }
  if (!e) {
   e = {vao: gl.createVertexArray(), buffer: gl.createBuffer()};
   gl.bindVertexArray(e.vao);
   gl.bindBuffer(gl.ARRAY_BUFFER, e.buffer);
   gl.enableVertexAttribArray(0);
   gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
   stored.set(shape, e);
  }
  const t = shapeTriangles(shape, tolerance, exactCurves), all = [...(t.fill ?? []), ...t.cover, ...t.stroke, ...t.strip];
  const range = (from, list) => [from / 2, list.length / 2];
  e.fill = range(0, t.fill ?? []);
  e.cover = range(e.fill[1] * 2, t.cover);
  e.stroke = range((e.fill[1] + e.cover[1]) * 2, t.stroke);
  e.strip = range((e.fill[1] + e.cover[1] + e.stroke[1]) * 2, t.strip);
  e.stencil = t.stencil;
  e.tolerance = tolerance;
  if (e.pieces) { gl.deleteTexture(e.pieces); e.pieces = null; }
  if (t.pieces) {
   // A texel per band (its pieces: first line, lines, first cubic, cubics), then each band's
   // lines, one texel each (x0, y0, x3, y3), and cubics, two each (x0, y0, x3, y3), (c1, c2).
   const banded = pieceBands(t.pieces), header = [], body = [];
   let at = banded.count;
   for (const b of banded.bands) {
    header.push(at, b.lines.length / 4, at + b.lines.length / 4, b.cubics.length / 8);
    body.push(...b.lines, ...b.cubics);
    at += b.lines.length / 4 + b.cubics.length / 4;
   }
   const rows = Math.max(1, Math.ceil(at / PIECE_ROW)), data = new Float32Array(rows * PIECE_ROW * 4);
   data.set(header, 0); data.set(body, header.length);
   e.pieces = gl.createTexture();
   gl.bindTexture(gl.TEXTURE_2D, e.pieces);
   gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, PIECE_ROW, rows, 0, gl.RGBA, gl.FLOAT, data);
   gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
   gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
   e.bands = [banded.y0, banded.scale, banded.count];
  }
  // Every vertex's box (own units): no dot outside it is ever painted by this shape.
  e.bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < all.length; i += 2) {
   e.bounds[0] = Math.min(e.bounds[0], all[i]); e.bounds[1] = Math.min(e.bounds[1], all[i + 1]);
   e.bounds[2] = Math.max(e.bounds[2], all[i]); e.bounds[3] = Math.max(e.bounds[3], all[i + 1]);
  }
  e.used = draws;
  gl.bindVertexArray(e.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, e.buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(all), gl.STATIC_DRAW);
  stats.built++;
  return e;
 }

 function send([first, count]) {
  if (!count) return;
  gl.drawArrays(gl.TRIANGLES, first, count);
  stats.triangles += count / 3;
 }

 /** Tolerance in the shape's own units, kept to a power of two so a steady size keeps its copy. */
 const toleranceFor = m => Math.pow(2, Math.floor(Math.log2(TOLERANCE_DOTS / Math.max(maxScale(m), 1e-9))));

 /** The dots an item can paint: [x0, y0, x1, y1] (x right, y down; whole dots, with a dot of
  * margin round its triangles' box); empty for a shape with no triangles; null if the shape
  * is not stored at this size (the caller then paints everything). */
 function box({shape, matrix: m}) {
  const e = stored.get(shape);
  if (!e || e.tolerance !== toleranceFor(m)) return null;
  if (!(e.bounds[0] <= e.bounds[2])) return [0, 0, 0, 0];
  const [a, b, c, d] = e.bounds, xs = [], ys = [];
  for (const [x, y] of [[a, b], [c, b], [a, d], [c, d]]) { xs.push(m[0] * x + m[2] * y + m[4]); ys.push(m[1] * x + m[3] * y + m[5]); }
  return [Math.floor(Math.min(...xs)) - 1, Math.floor(Math.min(...ys)) - 1, Math.ceil(Math.max(...xs)) + 1, Math.ceil(Math.max(...ys)) + 1];
 }

 /** Paint the items into a framebuffer of w x h dots that has a stencil buffer.
  * The panel starts unlit (drive level 0) wherever nothing is drawn.
  * rects: paint again only these areas ([x0, y0, x1, y1] dots, y down), with the items that
  * reach them; every other dot keeps its value. The caller gives the areas where items changed. */
 function draw(framebuffer, [w, h], items, rects = null) {
  draws++;
  stats = {shapes: 0, stencilled: 0, triangles: 0, stored: 0, built: 0};
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.viewport(0, 0, w, h);
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
  gl.colorMask(true, true, true, true);
  gl.stencilMask(0xff);
  gl.clearColor(0, 0, 0, 1);
  gl.clearStencil(0);
  gl.useProgram(exactProgram);
  gl.uniform2f(x.uSize, w, h);
  gl.uniform1f(x.uHeight, h);
  gl.uniform1i(x.uPieces, 0);
  gl.useProgram(program);
  gl.uniform2f(uSize, w, h);
  if (!rects) { gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); paint(items, null); }
  else {
   gl.enable(gl.SCISSOR_TEST);
   for (const r of rects) {
    const x0 = Math.max(0, r[0]), y0 = Math.max(0, r[1]), x1 = Math.min(w, r[2]), y1 = Math.min(h, r[3]);
    if (x1 <= x0 || y1 <= y0) continue;
    gl.scissor(x0, h - y1, x1 - x0, y1 - y0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    paint(items, [x0, y0, x1, y1]);
   }
   gl.disable(gl.SCISSOR_TEST);
  }
  // Release shapes no longer shown.
  for (const [shape, e] of stored) if (draws - e.used > SWEEP_DRAWS) {
   gl.deleteBuffer(e.buffer); gl.deleteVertexArray(e.vao); if (e.pieces) gl.deleteTexture(e.pieces); stored.delete(shape);
  }
  stats.stored = stored.size;
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
 }

 /** The items in order; within an area (dots), those that cannot reach it are left out. */
 function paint(items, area) {
  for (const item of items) {
   const {shape, matrix: m, value} = item;
   const e = copyOf(shape, toleranceFor(m));
   if (area) {
    const b = box(item);
    if (b[2] <= area[0] || b[0] >= area[2] || b[3] <= area[1] || b[1] >= area[3]) continue;
   }
   stats.shapes++;
   gl.bindVertexArray(e.vao);
   gl.uniform4f(uM, m[0], m[1], m[2], m[3]);
   gl.uniform2f(uT, m[4], m[5]);
   if (shape.fill) {
    // An item may give its own drive level (content/animate.js); the geometry stays cached.
    gl.uniform1f(uValue, value ?? shape.fill.value);
    if (!e.stencil) send(e.fill);
    else {
     // Stencil-then-cover: count windings, then paint the inside and clear the count.
     stats.stencilled++;
     gl.enable(gl.STENCIL_TEST);
     gl.colorMask(false, false, false, false);
     gl.stencilFunc(gl.ALWAYS, 0, 0xff);
     if (shape.fill.rule === 'evenodd') {
      gl.stencilMask(0x01);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
     } else {
      gl.stencilMask(0xff);
      gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP);
      gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP);
     }
     send(e.fill);
     if (e.pieces) {
      // The strip along the outline is left to the exact test: no winding there.
      gl.stencilMask(0xff);
      gl.stencilFunc(gl.ALWAYS, 0, 0xff);
      gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
      send(e.strip);
     }
     gl.colorMask(true, true, true, true);
     gl.stencilMask(0xff);
     gl.stencilFunc(gl.NOTEQUAL, 0, shape.fill.rule === 'evenodd' ? 0x01 : 0xff);
     gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
     send(e.cover);
     gl.disable(gl.STENCIL_TEST);
     if (e.pieces) {
      // The strip: every dot tests the exact outline itself.
      stats.exact = (stats.exact ?? 0) + 1;
      const det = m[0] * m[3] - m[1] * m[2];
      gl.useProgram(exactProgram);
      gl.uniform4f(x.uM, m[0], m[1], m[2], m[3]);
      gl.uniform2f(x.uT, m[4], m[5]);
      gl.uniform4f(x.uInv, m[3] / det, -m[1] / det, -m[2] / det, m[0] / det);
      gl.uniform1f(x.uValue, value ?? shape.fill.value);
      gl.uniform3f(x.uBands, ...e.bands);
      gl.uniform1i(x.uEvenOdd, shape.fill.rule === 'evenodd' ? 1 : 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, e.pieces);
      send(e.strip);
      gl.useProgram(program);
     }
    }
   }
   if (shape.stroke) {
    gl.uniform1f(uValue, shape.stroke.value);
    send(e.stroke);
   }
  }
 }

 return Object.freeze({draw, box, get stats() { return {...stats}; }});
}
