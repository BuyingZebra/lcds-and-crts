/* The original DMG-01 panel, cells and all: runs the passes in shaders.js every frame.
 *
 * One crystal state per cell (160 × 144), stepped by the DMG-01 panel's own
 * physics (panels/dmg-01/: the same data, colours, response, wheel, power and
 * sticking as the DMG-01 LCD screen). The light then crosses the panel twice:
 * on a light field finer than the screen (ENTRY, blurred by the light's size),
 * and at CELL_SAMPLES × CELL_SAMPLES points in each screen pixel (DISPLAY).
 * Room, lens, glare and grain come from the shared optics.
 *
 * Content is a drive level per cell (setLevels), as the DMG's own LCD
 * controller drives it: a picture already in 160 × 144 cells and four levels. */

import {createGPU, createSurface, createMeter} from '../../gpu/webgl.js';
import {clamp, directionVector, bezelShiftMm, bezelPenumbraMm, glareSigma, glareNorm, glareShown, shadowKernel, entryOffsetMm, lampShare, diffuseShare, diffuseGeometry, frameEdgeSigmaMm, lampSamples} from '../../optics/room.js';
import {PENUMBRA_FS, MAX_LAMP_SAMPLES} from '../../gpu/glsl.js';
import {checkProfile, contrastConditions, temperatureScale, powerFactor, stickingVolts, metastableChance} from '../../panels/dmg-01/model.js';
import {lensScratches, uploadScratches, MAX_PER_CELL} from '../../optics/scratches.js';
import {UPDATE_FS, ENTRY_FS, BLUR_FS, DISPLAY_FS, CELL_SAMPLES} from './shaders.js';
import {cellGeometry} from './model.js';

export const VERSION = '0.3.0';

const MAX_STEPS_PER_FRAME = 8;     // DMG frames advanced in one display frame, at most
const FIELD_PER_PIXEL = 2;         // light-field points per screen pixel, each way (the gaps are under a pixel wide)


/** @returns {import('../contract.js').ScreenRenderer} */
/**
 * Without options the canvas is the 160 x 144 grid. Under a printed lens
 * (app/lens-mount.js lensRendererOptions) the canvas is the lens window,
 * widthMm x heightMm, with the grid at active.x/y and an undriven strip of LCD
 * around it; lens places the canvas on the lens for the scratches. Positions
 * given to sample() stay in grid mm, from the grid's top left.
 */
export function createRenderer(canvas, {profile: initialProfile, maxPixels = 2e6, widthMm, heightMm, active = null, lens = null} = {}) {
 let profile = checkProfile(initialProfile);
 let geometry = cellGeometry(profile);
 // The frame's height above the LCD: the lens gap (profile, assumed), or the Frame inset
 // setting (v0.55.0). It sets the frame's shadow and how much room light the frame hides;
 // the pixels' own shadows (the fixed rear glass) do not depend on it.
 let insetMm = null;
 const frameHeightMm = () => insetMm ?? profile.lens?.gap_mm ?? 1;
 const gridAt = [active?.x ?? 0, active?.y ?? 0];
 const lensOffset = lens?.offsetMm ?? [0, 0], lensSize = lens?.sizeMm ?? [widthMm ?? geometry.widthMm, heightMm ?? geometry.heightMm];
 const surface = createSurface(canvas, {widthMm: widthMm ?? geometry.widthMm, heightMm: heightMm ?? geometry.heightMm, maxPixels, canvasContent: false});
 const gpu = createGPU(canvas, 'DMG-01 cells'), {gl} = gpu;
 const meter = createMeter();


 // ===========================================================================
 // State
 // ===========================================================================

 let res = null;                   // GPU resources; rebuilt after a context loss
 let current = 0;                  // which of the two state targets holds the present
 let last = null;                  // time of the previous frame (ms)
 let init = 1;                     // next update: 1 = settle to the image, 2 = blank panel
 let phase = 0;                    // fraction of a DMG frame carried to the next display frame
 let dmgFrame = 0;                 // DMG frames run so far (model.js decayDraw)
 let levels = new Uint8Array(geometry.cols * geometry.rows);
 let levelsDirty = true;
 let condition = 'box', scratches = null;
 let grainOn = true;
 let lighting = {angleDeg: 45, azimuthDeg: 315, sourceDeg: 15, exposure: 1};
 let viewing = {polarDeg: 0, azimuthDeg: 0, distanceMm: 300};
 let celsius = 25;
 let power = true;
 let unpowered = 0;
 let contrast = profile.contrast.value;
 let shadow = true;
 let lampSampleCount = 0;           // directions sampled on the lamp's disc, last frame
 let field = [0, 0];               // light-field size (points)


 // ===========================================================================
 // GPU resources
 // ===========================================================================

 /** Ionic charge moves by ~1e-5 per frame, which needs 32-bit floats; with
  * only half floats the director still works but sticking cannot accumulate. */
 function stateFormat() {
  const list = [];
  if (gl.getExtension('EXT_color_buffer_float')) list.push(
   {internal: gl.RGBA32F, type: gl.FLOAT, name: '32-bit float', retention: true},
   {internal: gl.RGBA16F, type: gl.HALF_FLOAT, name: '16-bit float', retention: false});
  else if (gl.getExtension('EXT_color_buffer_half_float'))
   list.push({internal: gl.RGBA16F, type: gl.HALF_FLOAT, name: '16-bit float', retention: false});
  return gpu.firstRenderable(list, 'The DMG-01 cell screen needs floating-point render targets, which this browser does not provide.');
 }

 function fieldFormat() {
  const list = [];
  if (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
   list.push({internal: gl.RGBA16F, type: gl.HALF_FLOAT, name: '16-bit float'});
  list.push({internal: gl.RGBA8, type: gl.UNSIGNED_BYTE, name: '8-bit'});
  return gpu.firstRenderable(list, 'No field format available');
 }

 function setup() {
  res = {
   fmt: stateFormat(), fieldFmt: fieldFormat(),
   update: gpu.program(UPDATE_FS), entry: gpu.program(ENTRY_FS), blur: gpu.program(BLUR_FS), penumbra: gpu.program(PENUMBRA_FS), display: gpu.program(DISPLAY_FS),
   content: gpu.texture(), drift: gpu.texture(), optical: gpu.texture(), targetQ: gpu.texture(), metaQ: gpu.texture(), color: gpu.texture(),
   states: [], fields: []
  };
  uploadTables();
  res.scratchTex = scratches ? uploadScratches(gl, scratches) : null;
  // One state per cell: the panel's size never changes with the screen's.
  res.states = [gpu.target(geometry.cols, geometry.rows, res.fmt), gpu.target(geometry.cols, geometry.rows, res.fmt)];
  levelsDirty = true;
  init = 1;
  if (surface.W && surface.H) allocate();
 }

 function uploadTables() {
  const S = profile.stn;
  gl.bindTexture(gl.TEXTURE_2D, res.drift);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, S.director_bins, profile.contrast.conditions.length * 4, 0, gl.RED, gl.FLOAT, new Float32Array(S.drift_per_frame));
  gl.bindTexture(gl.TEXTURE_2D, res.optical);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, S.optical_bins, 1, 0, gl.RED, gl.FLOAT, new Float32Array(S.optical));
  gl.bindTexture(gl.TEXTURE_2D, res.targetQ);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 4, profile.contrast.conditions.length, 0, gl.RED, gl.FLOAT, new Float32Array(S.target_q));
  gl.bindTexture(gl.TEXTURE_2D, res.metaQ);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 4, profile.contrast.conditions.length, 0, gl.RED, gl.FLOAT, new Float32Array(S.meta_q));
  gl.bindTexture(gl.TEXTURE_2D, res.color);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB32F, S.color_bins, 1, 0, gl.RGB, gl.FLOAT, new Float32Array(S.color));
 }

 /** The light field: FIELD_PER_PIXEL points per screen pixel each way, within the texture limit. */
 function allocate() {
  gpu.release(...res.fields);
  const k = Math.max(1, Math.min(FIELD_PER_PIXEL, Math.floor(gpu.maxTextureSize / Math.max(surface.W, surface.H))));
  field = [surface.W * k, surface.H * k];
  // The lamp's light, a scratch target for blurring, and the diffuse bounces' light.
  res.fields = [0, 1, 2].map(() => gpu.target(field[0], field[1], res.fieldFmt));
  for (const f of res.fields) {
   gl.bindTexture(gl.TEXTURE_2D, f.tex);
   gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
 }

 /** The drive levels as a texture: r = level / 3, so the shared update reads them exactly. */
 function setLevels(next) {
  if (next.length !== levels.length) throw new RangeError('Expected ' + levels.length + ' cells, got ' + next.length);
  for (let i = 0; i < next.length; i++) if (next[i] !== levels[i]) { levels = Uint8Array.from(next); levelsDirty = true; break; }
 }

 function uploadLevels() {
  const {cols, rows} = geometry, px = new Uint8Array(cols * rows * 4);
  for (let i = 0; i < levels.length; i++) px[i * 4] = Math.round(levels[i] * 255 / 3);
  gl.bindTexture(gl.TEXTURE_2D, res.content);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  levelsDirty = false;
 }

 function bindTables(p) {
  const S = profile.stn, c = contrastConditions(profile, contrast);
  gpu.bind(p, 2, 'uDrift', res.drift);
  gpu.bind(p, 3, 'uOptical', res.optical);
  gpu.bind(p, 4, 'uTargetQ', res.targetQ);
  gl.uniform1fv(p.u('uAnchorQ'), S.optical_anchor_q);
  gl.uniform1fv(p.u('uCorr'), S.optical_correction);
  gl.uniform1i(p.u('uLo'), c.low);
  gl.uniform1i(p.u('uHi'), c.high);
  gl.uniform1f(p.u('uCondF'), c.fraction);
  gl.uniform1i(p.u('uBins'), S.director_bins);
 }

 function bindColor(p) {
  gpu.bind(p, 10, 'uColor', res.color);
  gl.uniform1i(p.u('uColorBins'), profile.stn.color_bins);
 }

 function bindCells(p, state) {
  gpu.bind(p, 0, 'uState', state.tex);
  gl.uniform2i(p.u('uCells'), geometry.cols, geometry.rows);
  gl.uniform2f(p.u('uPitchMm'), geometry.pitchMm[0], geometry.pitchMm[1]);
  gl.uniform1f(p.u('uFill'), geometry.fill);
  gl.uniform1f(p.u('uGapShare'), 1 - geometry.fill * geometry.fill);
  gl.uniform2f(p.u('uGridAt'), gridAt[0], gridAt[1]);
 }


 // ===========================================================================
 // Frame
 // ===========================================================================

 function frame(now = performance.now(), sourceAtTick = null) {
  if (gpu.lost || !res || !surface.W) return;
  const {W, H, pxPerMm} = surface;
  const dt = last === null ? 0 : clamp(now - last, 0, 100);
  last = now;
  meter.tick(dt);

  phase += dt * profile.panel.refresh_hz / 1000;
  const steps = Math.min(MAX_STEPS_PER_FRAME, Math.floor(phase));
  phase = Math.min(phase - steps, 1);
  // Static callers retain the original batched update; live content gets one drive frame per tick.
  if (!sourceAtTick && levelsDirty) uploadLevels();

  // ---- 1. Director and ions, in whole DMG frames, at every cell (the shared update)
  gpu.section('crystal');
  const batches = sourceAtTick ? (init === 1 ? 1 : Math.max(init ? 1 : 0, steps)) : (steps > 0 || init ? 1 : 0);
  for (let batch = 0; batch < batches; batch++) {
   const tickSteps = sourceAtTick ? Math.min(1, steps) : steps;
   if (sourceAtTick) {
    setLevels(sourceAtTick(init === 1 ? dmgFrame : (dmgFrame + tickSteps) >>> 0));
    if (levelsDirty) uploadLevels();
   }
   const from = res.states[current], to = res.states[1 - current], R = profile.retention;
   gpu.draw(res.update, to.fb, [geometry.cols, geometry.rows], p => {
    gpu.bind(p, 0, 'uContent', res.content);
    gpu.bind(p, 1, 'uState', from.tex);
    bindTables(p);
    gl.uniform1i(p.u('uSteps'), init === 1 ? 0 : tickSteps);
    gl.uniform1i(p.u('uInit'), init);
    gl.uniform1i(p.u('uIndexInput'), 1);
    gl.uniform1f(p.u('uTscale'), temperatureScale(profile, celsius));
    gl.uniform1i(p.u('uOff'), power ? 0 : 1);
    gl.uniform1f(p.u('uU0'), init === 1 ? (power ? 0 : 1) : unpowered);
    gl.uniform1f(p.u('uUk'), powerFactor(profile, celsius, power));
    gl.uniform1f(p.u('uCharge'), res.fmt.retention ? R.charge_per_frame : 0);
    gl.uniform1f(p.u('uRelease'), res.fmt.retention ? R.release_per_frame : 0);
    gl.uniform1f(p.u('uSticking'), stickingVolts(profile) * R.sticking_optical_gain);
    gpu.bind(p, 11, 'uMetaQ', res.metaQ);
    gl.uniform1f(p.u('uMetaP'), init !== 1 && tickSteps > 0 && power ? metastableChance(profile, celsius, tickSteps) : 0);
    gl.uniform1ui(p.u('uFrame'), dmgFrame);
   });
   const n = init === 1 ? 0 : tickSteps, k = powerFactor(profile, celsius, power);
   dmgFrame = (dmgFrame + n) >>> 0;
   if (init === 1) unpowered = power ? 0 : 1;
   else if (init === 2 && power) unpowered = 0;
   unpowered = power ? unpowered * k ** n : 1 - (1 - unpowered) * k ** n;
   current = 1 - current;
   init = 0;
  }
  const state = res.states[current];

  // ---- 2. First pass on the light field, shaded by the printed frame
  gpu.section('first pass');
  const fieldPerMm = field[0] / surface.widthMm;
  const sky = diffuseGeometry(profile, frameHeightMm());
  const entry = (target, diffuse) => gpu.draw(res.entry, target.fb, field, p => {
   bindCells(p, state);
   bindColor(p);
   const shift = bezelShiftMm(profile, lighting, frameHeightMm());
   gl.uniform2f(p.u('uPanelMm'), surface.widthMm, surface.heightMm);
   gl.uniform2f(p.u('uBezelShift'), shift.x, shift.y);
   gl.uniform1f(p.u('uBezelSigma'), Math.max(1e-3, frameEdgeSigmaMm(profile, lighting, frameHeightMm())));
   gl.uniform1f(p.u('uFieldPerMm'), fieldPerMm);
   gl.uniform1f(p.u('uFieldH'), field[1]);
   gl.uniform1i(p.u('uDiffuse'), diffuse ? 1 : 0);
   gl.uniform1i(p.u('uBare'), !diffuse && shadow ? 1 : 0);
   gl.uniform1f(p.u('uViewH'), sky.heightMm);
  });
  entry(res.fields[0], false);
  entry(res.fields[2], true);

  // ---- 3. The lamp's disc and the diffuse bounces' spread (only with the shadow on)
  gpu.section('shadow');
  const kernel = shadowKernel(profile, lighting);
  if (shadow) {
   // The diffuse bounces enter from every direction: an even spread all round.
   const blur = (src, dst, dir, sigmaMm) => gpu.draw(res.blur, dst.fb, field, p => {
    gpu.bind(p, 0, 'uSrc', src.tex);
    gl.uniform2f(p.u('uDir'), dir[0], dir[1]);
    gl.uniform2f(p.u('uSize'), field[0], field[1]);
    gl.uniform1f(p.u('uSigma'), sigmaMm * fieldPerMm);
   });
   blur(res.fields[2], res.fields[1], [1, 0], sky.spreadMm);
   blur(res.fields[1], res.fields[2], [0, 1], sky.spreadMm);
   // The lamp: every direction on its disc casts its own sharp shadow through the glass and
   // past the frame; their average is the soft shadow (solid core, fade at the edge).
   const samples = lampSamples(profile, lighting, frameHeightMm(), fieldPerMm, MAX_LAMP_SAMPLES);
   const S = new Float32Array(4 * MAX_LAMP_SAMPLES), Wt = new Float32Array(MAX_LAMP_SAMPLES);
   samples.forEach((s, i) => { S.set([s.entry.x * fieldPerMm, -s.entry.y * fieldPerMm, s.frame.x, s.frame.y], 4 * i); Wt[i] = s.weight; });
   lampSampleCount = samples.length;
   gpu.draw(res.penumbra, res.fields[1].fb, field, p => {
    gpu.bind(p, 0, 'uSrc', res.fields[0].tex);
    gl.uniform2f(p.u('uSize'), field[0], field[1]);
    gl.uniform2f(p.u('uPanelMm'), surface.widthMm, surface.heightMm);
    gl.uniform1f(p.u('uPxPerMm'), fieldPerMm);
    gl.uniform1f(p.u('uHeightPx'), field[1]);
    gl.uniform1i(p.u('uN'), samples.length);
    gl.uniform4fv(p.u('uS'), S);
    gl.uniform1fv(p.u('uW'), Wt);
   });
  }

  // ---- 4. Second pass inside each screen pixel, plus grain, glare and scratches
  gpu.section('second pass + glare');
  const toView = entryOffsetMm(profile, viewing.polarDeg, viewing.azimuthDeg);
  const mean = {x: kernel.mean.x - toView.x, y: kernel.mean.y - toView.y};
  gpu.draw(res.display, null, [W, H], p => {
   bindCells(p, state);
   bindColor(p);
   gpu.bind(p, 1, 'uField', res.fields[shadow ? 1 : 0].tex);
   gpu.bind(p, 9, 'uDiffuseField', res.fields[2].tex);
   gl.uniform1f(p.u('uLamp'), lampShare(lighting));
   gl.uniform1f(p.u('uDiff'), diffuseShare(lighting));
   gl.uniform2f(p.u('uViewMm'), -toView.x, -toView.y);
   gl.uniform1i(p.u('uShadow'), shadow ? 1 : 0);
   gl.uniform2f(p.u('uSize'), W, H);
   gl.uniform2f(p.u('uPanelMm'), surface.widthMm, surface.heightMm);
   gl.uniform2f(p.u('uMeanMm'), mean.x, mean.y);
   gl.uniform1f(p.u('uGrainMm'), profile.reflector?.grain_mm ?? 1);
   gl.uniform1f(p.u('uGrainAmp'), grainOn ? profile.reflector?.grain_amplitude ?? 0 : 0);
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
   gl.uniform1f(p.u('uPxPerMm'), pxPerMm);
   gl.uniform1f(p.u('uExposure'), lighting.exposure);
   const e = directionVector(viewing.polarDeg, viewing.azimuthDeg), D = viewing.distanceMm;
   gl.uniform3f(p.u('uEye'), surface.widthMm / 2 + e[0] * D, surface.heightMm / 2 + e[1] * D, e[2] * D);
   gl.uniform3fv(p.u('uLight'), directionVector(lighting.angleDeg, lighting.azimuthDeg));
   const sigma = glareSigma(lighting.sourceDeg);
   gl.uniform1f(p.u('uGlareSigma'), sigma);
   gl.uniform1f(p.u('uGlareNorm'), glareNorm(sigma, lighting.angleDeg) * glareShown(lighting));
   gl.uniform1f(p.u('uFront'), profile.oblique.front_index);
   gl.uniform1f(p.u('uLensN'), profile.lens?.n ?? 0);
  });
  gpu.section(null);
 }


 // ===========================================================================
 // Size and readback
 // ===========================================================================

 function resize(cssWidth, cssHeight, dpr = 1, floor = 1) {
  const fit = surface.fit(cssWidth, cssHeight, dpr, gpu.maxTextureSize, floor);
  if (fit.changed && res && !gpu.lost) allocate();
  return {width: fit.width, height: fit.height, pxPerMm: fit.pxPerMm};
 }

 /** State of the cell under a point (panel mm from the top left): {q, ionic, shade, shown}. */
 function sample(xMm, yMm) {
  if (!res || gpu.lost) return null;
  const x = clamp(Math.floor(xMm / geometry.pitchMm[0]), 0, geometry.cols - 1);
  const y = clamp(Math.floor(yMm / geometry.pitchMm[1]), 0, geometry.rows - 1);
  const t = gpu.readTexel(res.states[current].fb, x, y);
  return {q: t[0], ionic: t[1], shade: Math.round(t[2]), shown: t[3]};
 }


 // ===========================================================================
 // Start, and the public interface
 // ===========================================================================

 gpu.onRestored = setup;
 setup();

 return Object.freeze({
  get profile() { return profile; },
  get geometry() { return geometry; },
  /** The canvas in mm (the grid, or the lens window around it) and where the grid sits in it. */
  get canvasMm() { return {w: surface.widthMm, h: surface.heightMm, gridAt: gridAt.slice()}; },
  /** No picture input: the content is a drive level per cell (setLevels). */
  beginContent() { throw new Error('The DMG-01 cell screen takes drive levels per cell (setLevels), not a picture.'); },
  frame, resize, sample,
  reset() { if (res && !gpu.lost) { init = 2; phase = 0; } },
  get bezelLipMm() { return frameHeightMm(); },
  setProfile(next) {
   profile = checkProfile(next);
   geometry = cellGeometry(profile);
   levels = new Uint8Array(geometry.cols * geometry.rows);
   if (res && !gpu.lost) setup();
  },
  /** Drive level (0 white … 3 black) of every cell, row by row from the top left. */
  setLevels,
  timings: gpu.takeTimings,

  get lighting() { return {...lighting}; },
  setLighting(next) { lighting = {...lighting, ...next}; },
  get viewing() { return {...viewing}; },
  setViewing(next) { viewing = {...viewing, ...next}; },
  get shadow() { return shadow; },
  setShadow(on) { shadow = Boolean(on); },
  /** The frame's height above the LCD (mm); null = the profile's lens gap. */
  setInset(mm) { insetMm = mm == null ? null : Math.max(.1, Number(mm)); },
  get grain() { return grainOn; },
  setGrain(on) { grainOn = Boolean(on); },
  get condition() { return condition; },
  setCondition(c) {
   condition = c === 'used' ? 'used' : 'box';
   scratches = condition === 'box' ? null : lensScratches(profile, condition, lensSize);
   if (scratches && scratches.maxPerCell > MAX_PER_CELL) throw new Error('Too many scratches in one lens cell: ' + scratches.maxPerCell);
   if (res && !gpu.lost) res.scratchTex = scratches ? uploadScratches(gl, scratches, res.scratchTex ?? {}) : res.scratchTex;
  },
  get power() { return power; },
  setPower(on) { power = Boolean(on); },
  get temperature() { return celsius; },
  setTemperature(c) { celsius = Number(c); },
  get contrast() { return contrast; },
  setContrast(c) { contrast = clamp(Number(c), profile.contrast.min, profile.contrast.max); },

  info() {
   return {lampSamples: lampSampleCount, version: VERSION, stateFormat: res?.fmt.name ?? 'none', fieldFormat: res?.fieldFmt.name ?? 'none',
    retention: Boolean(res?.fmt.retention), width: surface.W, height: surface.H, pxPerMm: surface.pxPerMm,
    cells: [geometry.cols, geometry.rows], samplesPerPixel: CELL_SAMPLES, fieldSize: field.slice(), fps: meter.fps};
  },
  dispose: gpu.dispose
 });
}
