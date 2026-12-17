/* DMG-01 LCD screen: runs the passes in shaders.js every frame.
 *
 * The panel's memory is per point: n x n points inside each screen pixel, each
 * with its own crystal state (16 bits) and drive level (2 bits), plus one ion
 * charge per pixel. Edges stay as fine as the points however far the panel is
 * enlarged, and a moving edge keeps every point's own history. The shapes are
 * drawn at the points each frame (vector/draw.js).
 *
 * Points per pixel: enough that they sit no further apart than POINT_PITCH_MM
 * on the panel, at most 4 x 4, within the GPU's texture limit and a budget.
 * The physics is the DMG-01 panel's (panels/dmg-01/model.js), run per drive level. */

import {createGPU, createSurface, createMeter} from '../../gpu/webgl.js';
import {clamp, directionVector, bezelShiftMm, bezelPenumbraMm, glareSigma, glareNorm, glareShown, shadowKernel, entryOffsetMm, lampShare, diffuseShare, diffuseGeometry, frameEdgeSigmaMm, lampSamples} from '../../optics/room.js';
import {PENUMBRA_FS, MAX_LAMP_SAMPLES} from '../../gpu/glsl.js';
import {checkProfile, contrastConditions, temperatureScale, powerFactor, stickingVolts, metastableChance} from '../../panels/dmg-01/model.js';
import {lensScratches, uploadScratches, MAX_PER_CELL} from '../../optics/scratches.js';
import {UPDATE_FS, ENTRY_FS, BLUR_FS, DISPLAY_FS, TILES_FS, DILATE_FS, TILE_VERT, MAX_POINTS, TILE, RUN, ION} from './shaders.js';
import {createVectorPainter} from '../../vector/draw.js';

export const VERSION = '0.16.0';

const MAX_STEPS_PER_FRAME = 8;     // DMG frames advanced in one display frame, at most
const POINT_PITCH_MM = .025;       // points no further apart than this on the panel (40 per mm)
const POINT_BUDGET = 2.4e7;        // points in all (one byte each, plus a stencil byte)
const RECLASS_UPDATES = 600;       // every so many updates, ION tiles run whole once (to find any now STILL)
const MAX_RECTS = 32;              // more changed shapes than this in one frame: draw them all again


/** Whether two scenes ([{shape, matrix, value?, ...}]) draw the same: the same shapes in the
 * same order, each with the same matrix, drive level and other fields. */
function sameScene(a, b) {
 if (a === b) return true;
 if (!a || !b || a.length !== b.length) return false;
 for (let i = 0; i < a.length; i++) {
  const x = a[i], y = b[i];
  if (x === y) continue;
  const keys = Object.keys(x);
  if (keys.length !== Object.keys(y).length) return false;
  for (const key of keys) {
   const u = x[key], v = y[key];
   if (u === v) continue;
   if (!Array.isArray(u) || !Array.isArray(v) || u.length !== v.length || u.some((e, j) => e !== v[j])) return false;
  }
 }
 return true;
}

/** @returns {import('../contract.js').ScreenRenderer} */
/**
 * widthMm x heightMm is the canvas: the panel, or under a printed lens the lens
 * window (optics/lens.js). Shapes, sample() and the scene are in those mm.
 * active: the driven area within it, {x, y, w, h} mm (default: all of it); the
 * rest is an undriven strip of LCD that rests unpowered, whatever the drive.
 * lens: {offsetMm: [x, y], sizeMm: [w, h]}: where the canvas sits on the lens
 * and the lens's size, so the lens scratches are the same set as the frame's. */
export function createRenderer(canvas, {profile: initialProfile, widthMm, heightMm, maxPixels = 6e6, maxPoints = MAX_POINTS, bezelLipMm = 1, active = null, lens = null} = {}) {
 const activeMm = active ?? {x: 0, y: 0, w: widthMm, h: heightMm};
 const lensOffset = lens?.offsetMm ?? [0, 0], lensSize = lens?.sizeMm ?? [widthMm, heightMm];
 // The frame printed on the lens's underside sits an air gap above the LCD.
 // The frame's height above the LCD: the lens gap (profile, assumed), or the Frame inset
 // setting (v0.55.0). It sets the frame's shadow and how much room light the frame hides;
 // the pixels' own shadows (the fixed rear glass) do not depend on it.
 let insetMm = null;
 const frameHeightMm = () => insetMm ?? profile.lens?.gap_mm ?? bezelLipMm;
 let profile = checkProfile(initialProfile);
 // The pixel cap only guards against absurd sizes: memory per pixel is small.
 const surface = createSurface(canvas, {widthMm, heightMm, maxPixels, canvasContent: false});
 const gpu = createGPU(canvas, 'LCD'), {gl} = gpu;
 const meter = createMeter();
 if (!gl.getExtension('EXT_color_buffer_float'))
  throw new Error('The DMG-01 LCD screen needs 32-bit float render targets, which this browser does not provide.');


 // ===========================================================================
 // State
 // ===========================================================================

 let res = null;                   // GPU resources; rebuilt after a context loss
 let current = 0;                  // which of the two state sets holds the present
 let last = null;                  // time of the previous frame (ms)
 let init = 0;                     // next update: 1 = settle to the image, 2 = blank panel
 let phase = 0;                    // fraction of a DMG frame carried to the next display frame
 let condition = 'box';             // the lens: 'box' (as new) or 'used' (scratches, lens.scratches.used)
 let scratches = null;              // the lens's scratch tables for the condition (optics/scratches.js)
 let grainOn = true;                // the reflector's grain (reflector.grain_*)
 let dmgFrame = 0;                 // DMG frames run so far: the fade's draws (model.js decayDraw)
 let lighting = {angleDeg: 45, azimuthDeg: 315, sourceDeg: 15, exposure: 1};
 let viewing = {polarDeg: 0, azimuthDeg: 0, distanceMm: 300};
 let celsius = 25;
 let power = true;                 // the LCD switched on
 let unpowered = 0;                // how far the panel has relaxed toward its unpowered rest (0 to 1)
 let contrast = profile.contrast.value;
 let scene = [];                   // [{shape, matrix}] in panel millimetres
 let shadow = true;                // false: light leaves where it entered (for inspection; not physical)
 let lampSampleCount = 0;           // directions sampled on the lamp's disc, last frame
 let points = 1;                   // points per pixel, each way
 let visible = true;               // false: the canvas is out of sight (setVisible); the panel still runs
 // Work skipped when its result would be the same bits as last time (v0.59.0): the shapes when
 // the scene is the same, the screen's picture when nothing it reads has changed.
 let drawnScene = null;            // the scene last drawn at the points
 let drawnItems = null;            // its items as drawn (matrices to points)
 let profileCount = 0;             // profiles set so far: a new one runs every tile
 let shownKey = null;              // everything the picture on the canvas was drawn from


 // ===========================================================================
 // GPU resources
 // ===========================================================================

 function setup() {
  res = {
   // The update and the light fields are drawn tile by tile (TILE_VERT), all tiles or those a
   // tile code names; one program each, so every pixel of a pass comes from the same code.
   update: gpu.program(UPDATE_FS, TILE_VERT), entry: gpu.program(ENTRY_FS, TILE_VERT), blur: gpu.program(BLUR_FS, TILE_VERT), penumbra: gpu.program(PENUMBRA_FS, TILE_VERT),
   display: gpu.program(DISPLAY_FS), tiles: gpu.program(TILES_FS), dilate: gpu.program(DILATE_FS), tileSets: [], masks: [], tileVao: gl.createVertexArray(),
   drift: gpu.texture(), optical: gpu.texture(), targetQ: gpu.texture(), metaQ: gpu.texture(), color: gpu.texture(), painter: createVectorPainter(gl),
   content: null, contentFb: null, stencil: null, sets: [], fields: [], size: null,
   none: gpu.texture()   // a 1 x 1 stand-in for Q1 when there are at most 8 points
  };
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, 1, 1, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, new Uint32Array(4));
  uploadTables();
  res.scratchTex = null;
  drawnScene = drawnItems = shownKey = null;
  if (scratches) res.scratchTex = uploadScratches(gl, scratches);
  if (surface.W && surface.H) allocate();
 }

 function uploadTables() {
  const S = profile.stn;
  gl.bindTexture(gl.TEXTURE_2D, res.drift);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, S.director_bins, profile.contrast.conditions.length * 4, 0, gl.RED, gl.FLOAT, new Float32Array(S.drift_per_frame));
  gl.bindTexture(gl.TEXTURE_2D, res.optical);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, S.optical_bins, 1, 0, gl.RED, gl.FLOAT, new Float32Array(S.optical));
  // Target director for each shade at each solved wheel position: 4 wide, one row per position.
  gl.bindTexture(gl.TEXTURE_2D, res.targetQ);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 4, profile.contrast.conditions.length, 0, gl.RED, gl.FLOAT, new Float32Array(S.target_q));
  // The temporary resting state, the same layout (-1 where a shade has one state).
  gl.bindTexture(gl.TEXTURE_2D, res.metaQ);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 4, profile.contrast.conditions.length, 0, gl.RED, gl.FLOAT, new Float32Array(S.meta_q));
  // Colour per director coordinate (linear RGB): BGB's colours at the solver's brightness.
  gl.bindTexture(gl.TEXTURE_2D, res.color);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB32F, S.color_bins, 1, 0, gl.RGB, gl.FLOAT, new Float32Array(S.color));
 }

 /** The fade of temporary resting states over this update's DMG frames (model.js
  * settleTemporary): the table, the chance, and the frame number for the draws. */
 function bindFade(p, frames) {
  gpu.bind(p, 11, 'uMetaQ', res.metaQ);
  gl.uniform1f(p.u('uMetaP'), frames > 0 && power ? metastableChance(profile, celsius, frames) : 0);
  gl.uniform1ui(p.u('uFrame'), dmgFrame);
 }

 function bindColor(p) {
  gpu.bind(p, 10, 'uColor', res.color);
  gl.uniform1i(p.u('uColorBins'), profile.stn.color_bins);
 }

 function storage(w, h, internal, format, type) {
  const tex = gpu.texture();
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
  return tex;
 }

 /** One set of state targets, drawn together (multiple render targets). Points
  * 8-15 get storage only when there are more than 8 points per pixel. */
 function stateSet(w, h, n) {
  const big = n * n > 8;
  const tex = [
   storage(w, h, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT),               // Q0: points 0-7, 16 bits each
   big ? storage(w, h, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT) : null,  // Q1: points 8-15
   storage(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT),                          // MEAN: first-pass transmission
   storage(w, h, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT)                // META: levels, ion, mean colour
  ];
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  tex.forEach((t, i) => t && gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers(tex.map((t, i) => t ? gl.COLOR_ATTACHMENT0 + i : gl.NONE));
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('The state targets of the DMG-01 LCD screen are not supported here.');
  // META alone, for updates of the ion charge only (the update shader's fourth output).
  const ionFb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, ionFb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT3, gl.TEXTURE_2D, tex[3], 0);
  gl.drawBuffers([gl.NONE, gl.NONE, gl.NONE, gl.COLOR_ATTACHMENT3]);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('The state targets of the DMG-01 LCD screen are not supported here.');
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {tex, fb, ionFb};
 }

 /** Points per pixel for the current size: fine enough, within the limits. */
 function pointsFor(W, H) {
  let n = clamp(Math.ceil(1 / (POINT_PITCH_MM * surface.pxPerMm)), 1, clamp(Math.floor(maxPoints) || MAX_POINTS, 1, MAX_POINTS));
  while (n > 1 && (W * n > gpu.maxTextureSize || H * n > gpu.maxTextureSize || W * H * n * n > POINT_BUDGET)) n--;
  return n;
 }

 /** Size-dependent targets. A new size settles straight to the current image. */
 function allocate() {
  const {W, H} = surface;
  for (const set of res.sets) { gl.deleteFramebuffer(set.fb); gl.deleteFramebuffer(set.ionFb); set.tex.forEach(t => t && gl.deleteTexture(t)); }
  gpu.release(...res.fields, ...res.tileSets, ...res.masks);
  if (res.content) gl.deleteTexture(res.content);
  if (res.contentFb) gl.deleteFramebuffer(res.contentFb);
  if (res.stencil) gl.deleteRenderbuffer(res.stencil);

  points = pointsFor(W, H);
  res.sets = [stateSet(W, H, points), stateSet(W, H, points)];
  const fieldFmt = {internal: gl.RGBA16F, type: gl.HALF_FLOAT, name: '16-bit float'};
  // The lamp's light entering, the lamp's light (the shadow), the diffuse bounces' light, the
  // diffuse light entering, and the blur's half-way target. Each keeps its own values, so a
  // frame may compute them again only where the state changed (TILE).
  res.fields = [0, 1, 2, 3, 4].map(() => gpu.target(W, H, fieldFmt));
  // Tiles: their codes (two, read one and write the other) and the light fields' masks.
  res.tileSize = [Math.ceil(W / TILE), Math.ceil(H / TILE)];
  res.tileSets = [0, 1].map(() => gpu.target(...res.tileSize, {internal: gl.RG8UI, format: gl.RG_INTEGER, type: gl.UNSIGNED_BYTE, name: 'tiles'}));
  res.masks = [0, 1, 2, 3].map(() => gpu.target(...res.tileSize, {internal: gl.R8UI, format: gl.RED_INTEGER, type: gl.UNSIGNED_BYTE, name: 'mask'}));
  res.tileCur = 0; res.updateKey = null; res.updates = 0; res.fieldsReady = false;
  for (const f of res.fields) {
   gl.bindTexture(gl.TEXTURE_2D, f.tex);
   gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  // The shapes are drawn at the points: one byte per point, with a stencil for any outline.
  const PW = W * points, PH = H * points;
  res.content = storage(PW, PH, gl.R8, gl.RED, gl.UNSIGNED_BYTE);
  res.stencil = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, res.stencil);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.STENCIL_INDEX8, PW, PH);
  res.contentFb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, res.contentFb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, res.content, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.STENCIL_ATTACHMENT, gl.RENDERBUFFER, res.stencil);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  res.size = [W, H];
  last = null;
  init = 1;
  drawnScene = drawnItems = shownKey = null;
 }

 function reset() {
  if (res && !gpu.lost) { init = 2; phase = 0; }
 }

 function bindTables(p) {
  const S = profile.stn, c = contrastConditions(profile, contrast);
  gpu.bind(p, 4, 'uDrift', res.drift);
  gpu.bind(p, 5, 'uOptical', res.optical);
  gpu.bind(p, 7, 'uTargetQ', res.targetQ);
  gl.uniform1fv(p.u('uAnchorQ'), S.optical_anchor_q);
  gl.uniform1fv(p.u('uCorr'), S.optical_correction);
  gl.uniform1i(p.u('uLo'), c.low);
  gl.uniform1i(p.u('uHi'), c.high);
  gl.uniform1f(p.u('uCondF'), c.fraction);
  gl.uniform1i(p.u('uBins'), S.director_bins);
 }


 /** Where the scene changed, in points ([x0, y0, x1, y1], y down): every changed item's
  * dots before and after. null when that cannot be told (a different list of shapes, a
  * shape not yet stored at this size, too many changes): then everything is drawn again. */
 function changedRects(before, after) {
  if (!before || before.length !== after.length) return null;
  const rects = [];
  for (let i = 0; i < after.length; i++) {
   if (sameScene([before[i]], [after[i]])) continue;
   if (before[i].shape !== after[i].shape && after[i].shape.id !== before[i].shape.id) return null;
   const a = res.painter.box(before[i]), b = res.painter.box(after[i]);
   if (!a || !b || rects.length >= MAX_RECTS) return null;
   rects.push([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  }
  return rects;
 }

 /** Set the tiles under these point rects (y down) to RUN: their content changed. */
 function markRun(tiles, rects) {
  const {H} = surface, PH = H * points, [TW, TH] = res.tileSize;
  gl.bindFramebuffer(gl.FRAMEBUFFER, tiles.fb);
  gl.enable(gl.SCISSOR_TEST);
  for (const [x0, y0, x1, y1] of rects) {
   // Points to pixels (GL rows run up), pixels to tiles; every tile touched.
   const tx0 = Math.max(0, Math.floor(Math.floor(x0 / points) / TILE)), tx1 = Math.min(TW, Math.ceil(Math.ceil(x1 / points) / TILE));
   const ty0 = Math.max(0, Math.floor(Math.floor((PH - y1) / points) / TILE)), ty1 = Math.min(TH, Math.ceil(Math.ceil((PH - y0) / points) / TILE));
   if (tx1 <= tx0 || ty1 <= ty0) continue;
   gl.scissor(tx0, ty0, tx1 - tx0, ty1 - ty0);
   gl.clearBufferuiv(gl.COLOR, 0, new Uint32Array([RUN, 0, 0, 0]));
  }
  gl.disable(gl.SCISSOR_TEST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
 }

 /** Draw a pass on the tiles whose value lies in lo..hi (channel chan of codes); with no
  * tiles given, on every tile. */
 function drawWhere(name, fb, size, tiles, setUniforms) {
  const prog = res[name], [codes, chan, lo, hi] = tiles ?? [res.tileSets[0], 0, 0, 255], [TW, TH] = res.tileSize;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.viewport(0, 0, size[0], size[1]);
  gl.useProgram(prog.p);
  setUniforms(prog);
  gpu.bind(prog, 14, 'uTileCodes', codes.tex);
  gl.uniform1i(prog.u('uTileChan'), chan);
  gl.uniform1ui(prog.u('uTileLo'), lo);
  gl.uniform1ui(prog.u('uTileHi'), hi);
  gl.uniform2i(prog.u('uTileGrid'), TW, TH);
  gl.uniform2i(prog.u('uTileTarget'), size[0], size[1]);
  gl.bindVertexArray(res.tileVao);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, TW * TH);
  gl.bindVertexArray(null);
 }

 /** A tile mask grown by r tiles along dir: from channel chan of src into dst. */
 function dilate(src, chan, dst, dir, r) {
  gpu.draw(res.dilate, dst.fb, res.tileSize, p => {
   gpu.bind(p, 0, 'uSrc', src.tex);
   gl.uniform1i(p.u('uChan'), chan);
   gl.uniform1i(p.u('uR'), Math.min(64, r));
   gl.uniform2i(p.u('uDir'), dir[0], dir[1]);
   gl.uniform2i(p.u('uTiles'), ...res.tileSize);
  });
 }


 // ===========================================================================
 // Frame
 // ===========================================================================

 function frame(now = performance.now()) {
  if (gpu.lost || !res || !surface.W) return;
  const {W, H, pxPerMm} = surface, size = [W, H];
  const dt = last === null ? 0 : clamp(now - last, 0, 100);
  last = now;
  meter.tick(dt);

  phase += dt * profile.panel.refresh_hz / 1000;
  const steps = Math.min(MAX_STEPS_PER_FRAME, Math.floor(phase));
  phase = Math.min(phase - steps, 1);

  // A display frame with no whole DMG frame due (a screen faster than the panel's 59.73 Hz)
  // leaves the panel's state as it was: the shapes are read only by the crystal update, and
  // the light fields depend only on the state and the light, so both are skipped then.
  const updating = steps > 0 || Boolean(init);

  // ---- 0. The shapes, at every point of every pixel
  gpu.section('shapes');
  // The same scene at the same size draws the same points: the content target already holds
  // them. A changed scene is drawn again only where an item changed (dirty: rects in points,
  // y down; 'all' when everything was drawn).
  let dirty = [];
  if (updating && !sameScene(drawnScene, scene)) {
   const k = pxPerMm * points, toPoints = m => [m[0] * k, m[1] * k, m[2] * k, m[3] * k, m[4] * k, m[5] * k];
   const items = scene.map(item => ({...item, matrix: toPoints(item.matrix)}));
   dirty = changedRects(drawnItems, items) ?? 'all';
   res.painter.draw(res.contentFb, [W * points, H * points], items, dirty === 'all' ? null : dirty);
   drawnScene = scene; drawnItems = items;
  }

  // ---- 1. Levels, moving states, and whole DMG frames of physics per level
  gpu.section('crystal');
  let runMax = 2;
  if (updating) {
   const from = res.sets[current], to = res.sets[1 - current], R = profile.retention;
   const n = init === 1 ? 0 : steps, u0 = init === 1 ? (power ? 0 : 1) : unpowered;
   const metaP = n > 0 && power ? metastableChance(profile, celsius, n) : 0;
   // Every input of the update besides the state, the content and the frame number (whose
   // draws matter only to points that can still give way: those keep their tile running).
   const c = contrastConditions(profile, contrast);
   const updateKey = [profileCount, W, H, pxPerMm, points, n, c.low, c.high, c.fraction, temperatureScale(profile, celsius), power, u0,
    powerFactor(profile, celsius, power), metaP, activeMm.x, activeMm.y, activeMm.w, activeMm.h].join('|');
   // Every tile runs after any change of those, a new panel or a whole new content; otherwise
   // the tiles' codes say, with the tiles under changed shapes set to RUN.
   runMax = init || dirty === 'all' || updateKey !== res.updateKey ? 2 : ++res.updates % RECLASS_UPDATES === 0 ? 1 : 0;
   res.updateKey = updateKey;
   const tilesIn = res.tileSets[res.tileCur], tilesOut = res.tileSets[1 - res.tileCur];
   if (runMax < 2 && dirty.length) markRun(tilesIn, dirty);
   const uniforms = mode => p => {
    gpu.bind(p, 0, 'uContent', res.content);
    gpu.bind(p, 1, 'uQ0', from.tex[0]);
    gpu.bind(p, 2, 'uQ1', from.tex[1] ?? res.none);
    gpu.bind(p, 3, 'uMeta', from.tex[3]);
    gl.uniform1i(p.u('uMode'), mode);
    bindTables(p);
    bindColor(p);
    bindFade(p, n);
    gl.uniform1i(p.u('uN'), points);
    gl.uniform4f(p.u('uActive'), activeMm.x, activeMm.y, activeMm.x + activeMm.w, activeMm.y + activeMm.h);
    gl.uniform1f(p.u('uPointsPerMm'), pxPerMm * points);
    gl.uniform1f(p.u('uHeightMm'), H / pxPerMm);
    gl.uniform1i(p.u('uSteps'), n);
    gl.uniform1i(p.u('uInit'), init);
    gl.uniform1f(p.u('uTscale'), temperatureScale(profile, celsius));
    gl.uniform1i(p.u('uOff'), power ? 0 : 1);
    gl.uniform1f(p.u('uU0'), u0);
    gl.uniform1f(p.u('uUk'), powerFactor(profile, celsius, power));
    gl.uniform1f(p.u('uCharge'), R.charge_per_frame);
    gl.uniform1f(p.u('uRelease'), R.release_per_frame);
    gl.uniform1f(p.u('uSticking'), stickingVolts(profile) * R.sticking_optical_gain);
   };
   drawWhere('update', to.fb, size, runMax === 2 ? null : [tilesIn, 0, RUN, runMax], uniforms(0));
   // ION tiles: the charge alone (their other values are the same in both sets).
   if (runMax === 0) drawWhere('update', to.ionFb, size, [tilesIn, 0, ION, ION], uniforms(1));
   // Each tile's code for the next update, and where the stored light changed.
   gpu.draw(res.tiles, tilesOut.fb, res.tileSize, p => {
    gpu.bind(p, 0, 'uTiles', tilesIn.tex);
    gpu.bind(p, 1, 'uMeanNew', to.tex[2]);
    gpu.bind(p, 2, 'uMeanOld', from.tex[2]);
    gl.uniform1i(p.u('uRunMax'), runMax);
    gl.uniform2i(p.u('uSize'), W, H);
   });
   res.tileCur = 1 - res.tileCur;
   dmgFrame = (dmgFrame + n) >>> 0;
   const kp = powerFactor(profile, celsius, power);
   if (init === 1) unpowered = power ? 0 : 1;
   else if (init === 2 && power) unpowered = 0;
   unpowered = power ? unpowered * kp ** n : 1 - (1 - unpowered) * kp ** n;
   current = 1 - current;
   init = 0;
  }
  const state = res.sets[current];
  const sky = diffuseGeometry(profile, frameHeightMm());
  const kernel = shadowKernel(profile, lighting);
  // Everything the light fields (passes 2 and 3) depend on besides the state.
  const key = [W, H, pxPerMm, frameHeightMm(), shadow, JSON.stringify(lighting)].join('|');
  const sameLight = res.fieldsReady && res.fieldsKey === key && res.fieldsProfile === profile;
  const fieldsValid = !updating && sameLight;
  // Out of sight, the light fields and the picture wait: they depend only on the state and the
  // room, so the first frame back in sight computes them as they would have been.
  if (!visible) { res.fieldsReady = false; shownKey = null; gpu.section(null); return; }
  res.fieldsKey = key; res.fieldsProfile = profile; res.fieldsReady = true;
  if (!fieldsValid) {
   // With the same light, the fields change only where the stored light changed (the tiles'
   // second channel), as far as each pass reaches from there; elsewhere they keep their values.
   const changed = res.tileSets[res.tileCur];
   const sigmaPx = sky.spreadMm * pxPerMm, samples = lampSamples(profile, lighting, frameHeightMm(), pxPerMm, MAX_LAMP_SAMPLES);
   // Reach in pixels: the blur's taps (gpu/glsl.js BLUR_FS) and the lamp's entry shifts, each
   // plus the linear filter's neighbour and a pixel to spare; in tiles, rounded up.
   const blurReach = Math.min(48, Math.ceil(sigmaPx * 3)) + 2;
   const lampReach = Math.ceil(Math.max(0, ...samples.map(s => Math.max(Math.abs(s.entry.x), Math.abs(s.entry.y)) * pxPerMm))) + 2;
   const [Mh, Mv, Mp1, Mp] = res.masks;
   const masks = sameLight ? {entry: [changed, 1], blurX: [Mh, 0], blurY: [Mv, 0], lamp: [Mp, 0]} : null;
   if (masks && shadow) {
    dilate(changed, 1, Mh, [1, 0], Math.ceil(blurReach / TILE));
    dilate(Mh, 0, Mv, [0, 1], Math.ceil(blurReach / TILE));
    dilate(changed, 1, Mp1, [1, 0], Math.ceil(lampReach / TILE));
    dilate(Mp1, 0, Mp, [0, 1], Math.ceil(lampReach / TILE));
   }
   const where = which => masks && [masks[which][0], masks[which][1], 1, 255];

   // ---- 2. First pass through the pixel, shaded by the bezel
   gpu.section('first pass');
   const entry = (target, diffuse) => drawWhere('entry', target.fb, size, where('entry'), p => {
    gpu.bind(p, 0, 'uMean', state.tex[2]);
    const shift = bezelShiftMm(profile, lighting, frameHeightMm());
    gl.uniform2f(p.u('uPanelMm'), W / pxPerMm, H / pxPerMm);
    gl.uniform2f(p.u('uBezelShift'), shift.x, shift.y);
    gl.uniform1f(p.u('uBezelSigma'), Math.max(1e-3, frameEdgeSigmaMm(profile, lighting, frameHeightMm())));
    gl.uniform1f(p.u('uPxPerMm'), pxPerMm);
    gl.uniform1f(p.u('uHeightPx'), H);
    gl.uniform1i(p.u('uDiffuse'), diffuse ? 1 : 0);
    gl.uniform1i(p.u('uBare'), !diffuse && shadow ? 1 : 0);
    gl.uniform1f(p.u('uViewH'), sky.heightMm);
   });
   entry(res.fields[0], false);
   entry(res.fields[3], true);

   // ---- 3. The lamp's disc and the diffuse bounces' spread (only with the shadow on)
   gpu.section('shadow');
   if (shadow) {
    // The diffuse bounces enter from every direction: an even spread all round.
    const blur = (src, dst, dir, which) => drawWhere('blur', dst.fb, size, where(which), p => {
     gpu.bind(p, 0, 'uSrc', src.tex);
     gl.uniform2f(p.u('uDir'), dir[0], dir[1]);
     gl.uniform2f(p.u('uSize'), W, H);
     gl.uniform1f(p.u('uSigma'), sigmaPx);
    });
    blur(res.fields[3], res.fields[4], [1, 0], 'blurX');
    blur(res.fields[4], res.fields[2], [0, 1], 'blurY');
    // The lamp: every direction on its disc casts its own sharp shadow through the glass and
    // past the frame; their average is the soft shadow (solid core, fade at the edge).
    const S = new Float32Array(4 * MAX_LAMP_SAMPLES), Wt = new Float32Array(MAX_LAMP_SAMPLES);
    samples.forEach((s, i) => { S.set([s.entry.x * pxPerMm, -s.entry.y * pxPerMm, s.frame.x, s.frame.y], 4 * i); Wt[i] = s.weight; });
    lampSampleCount = samples.length;
    drawWhere('penumbra', res.fields[1].fb, size, where('lamp'), p => {
     gpu.bind(p, 0, 'uSrc', res.fields[0].tex);
     gl.uniform2f(p.u('uSize'), W, H);
     gl.uniform2f(p.u('uPanelMm'), W / pxPerMm, H / pxPerMm);
     gl.uniform1f(p.u('uPxPerMm'), pxPerMm);
     gl.uniform1f(p.u('uHeightPx'), H);
     gl.uniform1i(p.u('uN'), samples.length);
     gl.uniform4fv(p.u('uS'), S);
     gl.uniform1fv(p.u('uW'), Wt);
    });
   }
  }

  // ---- 4. Second pass, weighted by coverage, plus glare
  // The canvas keeps showing its last picture when nothing is drawn: if the state, the light
  // fields and every setting the picture reads are as they were, that picture is this one.
  const pictureKey = [current, key, JSON.stringify(viewing), grainOn, condition, scratches ? 1 : 0, res.scratchTex ? 1 : 0].join('|');
  if (fieldsValid && shownKey === pictureKey && res.shownProfile === profile) { gpu.section(null); return; }
  shownKey = pictureKey; res.shownProfile = profile;
  gpu.section('second pass + glare');
  const toView = entryOffsetMm(profile, viewing.polarDeg, viewing.azimuthDeg);
  const mean = {x: kernel.mean.x - toView.x, y: kernel.mean.y - toView.y};
  gpu.draw(res.display, null, size, p => {
   gpu.bind(p, 0, 'uMean', state.tex[2]);
   gpu.bind(p, 1, 'uField', res.fields[shadow ? 1 : 0].tex);
   gpu.bind(p, 9, 'uDiffuseField', res.fields[shadow ? 2 : 3].tex);
   gpu.bind(p, 6, 'uMeta', state.tex[3]);
   gl.uniform1f(p.u('uLamp'), lampShare(lighting));
   gl.uniform1f(p.u('uDiff'), diffuseShare(lighting));
   gl.uniform2f(p.u('uView2'), -toView.x * pxPerMm, toView.y * pxPerMm);
   gl.uniform1i(p.u('uShadow'), shadow ? 1 : 0);
   // The reflector's fixed grain (model.js reflectorGrain); off for inspection or checks.
   gl.uniform1f(p.u('uGrainMm'), profile.reflector?.grain_mm ?? 1);
   gl.uniform1f(p.u('uGrainAmp'), grainOn ? profile.reflector?.grain_amplitude ?? 0 : 0);
   // Scratches on the lens front (condition 'used'); the lens front sits gap + thickness above the image.
   gl.uniform1f(p.u('uLensHeight'), (profile.lens?.gap_mm ?? 0) + (profile.lens?.thickness_mm ?? 0));
   gl.uniform1i(p.u('uScratchOn'), scratches && res.scratchTex ? 1 : 0);
   if (scratches && res.scratchTex) {
    gpu.bind(p, 12, 'uScratchData', res.scratchTex.data);
    gpu.bind(p, 13, 'uScratchGrid', res.scratchTex.grid);
    gpu.bind(p, 14, 'uScratchIndex', res.scratchTex.index);
    gl.uniform1f(p.u('uScratchCell'), scratches.cellMm);
    gl.uniform1f(p.u('uScratchRough'), scratches.rough);
    // Scratches are in lens mm; this canvas starts lensOffset into the lens.
    gl.uniform2f(p.u('uScratchOrigin'), scratches.origin[0] - lensOffset[0], scratches.origin[1] - lensOffset[1]);
   } else {
    // Unused, but every sampler must name a texture of its kind.
    for (const [u, name] of [[12, 'uScratchData'], [13, 'uScratchGrid'], [14, 'uScratchIndex']]) gpu.bind(p, u, name, res.drift);
   }
   gl.uniform2f(p.u('uSize'), W, H);
   gl.uniform2f(p.u('uMean2'), mean.x * pxPerMm, -mean.y * pxPerMm);
   gl.uniform1f(p.u('uPxPerMm'), pxPerMm);
   gl.uniform1f(p.u('uExposure'), lighting.exposure);
   const e = directionVector(viewing.polarDeg, viewing.azimuthDeg), D = viewing.distanceMm;
   gl.uniform3f(p.u('uEye'), W / pxPerMm / 2 + e[0] * D, H / pxPerMm / 2 + e[1] * D, e[2] * D);
   gl.uniform3fv(p.u('uLight'), directionVector(lighting.angleDeg, lighting.azimuthDeg));
   const sigma = glareSigma(lighting.sourceDeg);
   gl.uniform1f(p.u('uGlareSigma'), sigma);
   gl.uniform1f(p.u('uGlareNorm'), glareNorm(sigma, lighting.angleDeg) * glareShown(lighting));
   gl.uniform1f(p.u('uFront'), profile.oblique.front_index);
   gl.uniform1f(p.u('uLensN'), profile.lens?.n ?? 0);
  });  gpu.section(null);
 }


 // ===========================================================================
 // Size and readback
 // ===========================================================================

 function resize(cssWidth, cssHeight, dpr = 1, floor = 1) {
  const fit = surface.fit(cssWidth, cssHeight, dpr, gpu.maxTextureSize, floor);
  if (fit.changed && res && !gpu.lost) allocate();
  return {width: fit.width, height: fit.height, pxPerMm: fit.pxPerMm};
 }

 function read(attachment, x, y, integer = false) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, res.sets[current].fb);
  gl.readBuffer(gl.COLOR_ATTACHMENT0 + attachment);
  const out = integer ? new Uint32Array(4) : new Float32Array(4);
  gl.readPixels(x, y, 1, 1, integer ? gl.RGBA_INTEGER : gl.RGBA, integer ? gl.UNSIGNED_INT : gl.FLOAT, out);
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return out;
 }

 /** The pixel at a point (panel mm): its main drive level, the mean state of
  * the points at that level, {q, ionic, shade, shown}, how much of the pixel
  * each level covers, and every point's own level and state (points). */
 function sample(xMm, yMm) {
  if (!res || gpu.lost) return null;
  const [x, y] = surface.texelAt(xMm, yMm), N = points * points;
  const set = res.sets[current], a = read(0, x, y, true), b = set.tex[1] ? read(1, x, y, true) : new Uint32Array(4);
  const meta = read(3, x, y, true), word = meta[0], ion = new Float32Array(new Uint32Array([meta[1]]).buffer)[0];
  const cover = [0, 0, 0, 0], sum = [0, 0, 0, 0], states = [];
  for (let k = 0; k < N; k++) {
   const level = (word >>> (2 * k)) & 3, w = k >> 1, bits = ((w < 4 ? a[w] : b[w - 4]) >>> (16 * (k & 1))) & 65535;
   states.push({level, q: bits / 65535});
   cover[level]++; sum[level] += bits / 65535;
  }
  // shown: the optical state the pixel showed over the last DMG frame, averaged over its points.
  const shade = cover.indexOf(Math.max(...cover)), q = sum[shade] / cover[shade];
  const half = h => { const e = (h >> 10) & 31, m = h & 1023, v = e ? (1 + m / 1024) * 2 ** (e - 15) : m / 1024 * 2 ** -14; return h & 32768 ? -v : v; };
  // texel and frame: what the fade's draws are keyed by (model.js decayDraw), for checks.
  return {q, ionic: ion, shade, shown: half(meta[3] >>> 16), coverage: cover.map(c => c / N), points: states, texel: [x, y], frame: dmgFrame};
 }


 // ===========================================================================
 // Start, and the public interface
 // ===========================================================================

 gpu.onRestored = setup;
 setup();

 return Object.freeze({
  get profile() { return profile; },
  beginContent: surface.beginContent, frame, resize, reset, sample, get bezelLipMm() { return frameHeightMm(); }, get insetMm() { return frameHeightMm(); },
  setProfile(next) {
   profile = checkProfile(next);
   profileCount++;
   if (res && !gpu.lost) { uploadTables(); init = 1; }
   shownKey = null;
  },
  /** Average CPU and GPU time per pass since the last call (diagnostic report). */
  timings: gpu.takeTimings,
  /** The shapes to show, [{shape, matrix}] with the matrix from the shape's units to panel mm. */
  setScene(items) { scene = items; },
  get input() { return 'vector'; },

  get lighting() { return {...lighting}; },
  setLighting(next) { lighting = {...lighting, ...next}; },
  get viewing() { return {...viewing}; },
  setViewing(next) { viewing = {...viewing, ...next}; },
  get shadow() { return shadow; },
  setShadow(on) { shadow = Boolean(on); },
  /** The frame's height above the LCD (mm); null = the profile's lens gap. */
  setInset(mm) { insetMm = mm == null ? null : Math.max(.1, Number(mm)); },
  /** The reflector's grain (on by default); the checks switch it off to compare flat colours. */
  get grain() { return grainOn; },
  setGrain(on) { grainOn = Boolean(on); },
  /** The lens's condition: 'box' (as it left the factory) or 'used' (procedural scratches; wear varies by unit). */
  get condition() { return condition; },
  setCondition(c) {
   condition = c === 'used' ? 'used' : 'box';
   scratches = condition === 'box' ? null : lensScratches(profile, condition, lensSize);
   if (scratches && scratches.maxPerCell > MAX_PER_CELL) throw new Error('Too many scratches in one lens cell: ' + scratches.maxPerCell);
   if (res && !gpu.lost) res.scratchTex = scratches ? uploadScratches(gl, scratches, res.scratchTex ?? {}) : res.scratchTex;
   shownKey = null;
  },
  /** Whether the canvas can be seen (app/stage.js watches it). Out of sight the panel keeps
   * running, so it looks the same when it comes back; only the light and the picture wait. */
  get visible() { return visible; },
  setVisible(on) { visible = Boolean(on); },
  /** The LCD switched on or off (the DMG's LCD enable; with no drive the panel relaxes to its unpowered rest). */
  get power() { return power; },
  setPower(on) { power = Boolean(on); },
  get temperature() { return celsius; },
  setTemperature(c) { celsius = Number(c); },
  get contrast() { return contrast; },
  setContrast(c) { contrast = clamp(Number(c), profile.contrast.min, profile.contrast.max); },

  /** The driven area within the canvas (mm); outside it the LCD is undriven. */
  get active() { return {...activeMm}; },
  info() {
   return {lampSamples: lampSampleCount, version: VERSION, stateFormat: 'per point: 16-bit state, 2-bit level; per pixel: ion charge', retention: true,
    width: surface.W, height: surface.H, pxPerMm: surface.pxPerMm, fps: meter.fps, input: 'vector',
    dotsPerPixel: points, pointsCap: clamp(Math.floor(maxPoints) || MAX_POINTS, 1, MAX_POINTS), dotPitchUm: 1000 / (surface.pxPerMm * points), pointsPerPixel: points,
    // Per pixel: two state sets ((16 or 32) + 8 + 16 bytes), five light fields (8 each), points (1 byte + 1 stencil each).
    gpuMemoryMB: surface.W * surface.H * (2 * ((points * points > 8 ? 32 : 16) + 24) + 5 * 8 + points * points * 2) / 1048576,
    vector: res?.painter.stats};
  },
  /** How the tiles stand after the last update, for the diagnostic report: how many run the whole
   * update, the ion charge only, or nothing, and in how many the light changed. Reads the GPU
   * (a short wait): for the report, not for every frame. */
  tileStats() {
   if (!res || gpu.lost || !res.tileSets.length) return null;
   const t = res.tileSets[res.tileCur], [w, h] = res.tileSize, o = new Uint32Array(w * h * 4);
   gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
   gl.readPixels(0, 0, w, h, gl.RGBA_INTEGER, gl.UNSIGNED_INT, o);
   gl.bindFramebuffer(gl.FRAMEBUFFER, null);
   const out = {tiles: w * h, tilePx: TILE, run: 0, ionOnly: 0, still: 0, lightChanged: 0};
   for (let i = 0; i < w * h; i++) { out[['run', 'ionOnly', 'still'][o[4 * i]]]++; out.lightChanged += o[4 * i + 1]; }
   return out;
  },
  dispose: gpu.dispose
 });
}
