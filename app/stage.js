/* The stage: the canvas, the renderer behind it, and the content drawn on it.
 *
 * Profiles of the same kind share a renderer (setProfile). A different kind
 * needs a different renderer, and a fresh canvas, because a canvas keeps the
 * GPU context it was first given.
 *
 * Every screen shows the same content, a vector test card (content/): a screen
 * that takes shapes gets them as they are (renderer.setScene); a screen that
 * takes a picture gets the same shapes painted in their drive greys.
 *
 * A screen whose profile has a printed lens (the DMG-01) sits under it: the
 * lens frame is fitted around the panel (app/lens-mount.js), the canvas is the
 * lens window, and the content lands on the driven area inside it. */

import {kindOf} from './screens.js';
import {PANEL, cardScene, paintScene} from '../content/scenes.js';
import {animate} from '../content/animate.js';
import {lensRendererOptions, onWindow, createLensMount} from './lens-mount.js';
import {lensGeometry} from '../optics/lens.js';
import {DEFAULTS} from './defaults.js';

const STAGE_MARGIN_PX = 24;
const MAX_HEIGHT = .88;           // a framed screen is at most this share of the window tall
const PANEL_MM = [PANEL.w, PANEL.h];    // the vector screen's panel: the lens frame is fitted around it
const PINCH_SETTLE_MS = 200;       // redraw at the new resolution once a pinch has paused this long

/** Screen pixels per CSS pixel, including a pinch zoom: a pinch (two fingers on a
 * trackpad or a touch screen) enlarges the page as it was drawn, without changing
 * devicePixelRatio, so the panel must be redrawn at the enlarged resolution itself. */
const pixelRatio = (cap = Infinity) => Math.min(window.devicePixelRatio || 1, cap) * Math.max(1, window.visualViewport?.scale ?? 1);


/**
 * @param {{stage:HTMLElement, bezel:HTMLElement, canvas:HTMLCanvasElement, error:HTMLElement}} elements
 * @param {Object<string, {width, height, shapes, problems}>} cards  test cards (vector/svg.js) by name; 'star' is the turning star
 * @param {Object} [frameProfile]  the profile whose lens frames the panel (the DMG-01's): every screen is
 *   drawn at the size the panel has inside that frame, so the screens are the same size and the frame lies outside
 */
export function createStage({stage, bezel, canvas, error}, cards, frameProfile = null) {
 // The panel and its frame (mm): the scale that fits them in the stage sets every screen's size.
 const frame = frameProfile && lensGeometry(frameProfile, PANEL_MM, 'screen');
 if (frame) stage.classList.add('framed');
 let renderer = null, screen = null, fittedRatio = 0, refit = null, mount = null, profileNow = null;
 // Density lock (v0.64.0, a test; app/density.js): screen pixels per page (CSS) pixel the screen
 // is drawn at, which may be below one (the browser enlarges the picture). Infinity: the
 // device's full density, as before. The renderer keeps its points per mm within its limits.
 let densityCap = Infinity;
 // Fixed width (v0.64.0, a test from the owner's alternative): the vector panel is drawn
 // FIXED_WIDTH pixels wide on every device and at every size, then enlarged or reduced to
 // fit. 0: off. A resize keeps the same pixels, so the crystal's history is not reset.
 let fixedWidth = 0;
 const floor = () => densityCap === Infinity && !fixedWidth ? 1 : 0;
 /** Screen pixels per CSS pixel for a screen window cw x ch CSS px at device ratio dpr. */
 const ratioFor = (cw, ch, dpr) => {
  if (!fixedWidth || screen?.id !== 'dmg-01-lcd') return dpr;
  const outW = Math.max(1, Math.floor(PANEL.w * Math.min(cw / PANEL.w, ch / PANEL.h)));
  return fixedWidth / outW;
 };
 // The lens and the screen's canvas go in a holder of their own inside the bezel.
 const holder = document.createElement('div');
 canvas.replaceWith(holder);
 holder.append(canvas);
 let shown = DEFAULTS.content;     // the name of the test card on show (app/defaults.js)


 // ---- What the screen shows ------------------------------------------------------

 /** Art that breaks the four-level rule is refused: the screen shows nothing and says why. */
 function refusal(name) {
  const problems = cards[name]?.problems ?? [];
  if (!problems.length) return null;
  return 'Refused ' + name + ': ' + problems.length + ' paint' + (problems.length > 1 ? 's' : '') + ' outside the four drive levels or not supported. '
   + problems.slice(0, 4).join('; ') + (problems.length > 4 ? '; …' : '');
 }

 function showContent(name) {
  shown = cards[name] && name !== 'star' ? name : 'card';
  const message = refusal(shown);
  error.hidden = !message;
  error.textContent = message ?? '';
 }

 /** The scene for this moment: the card and its star, or nothing if the card is refused. */
 const scene = now => refusal(shown) ? [] : onWindow(animate(cards[shown], cardScene(cards[shown], shown === 'card' ? cards.star : null, now), now), profileNow, PANEL_MM);


 // ---- Which screen is shown -------------------------------------------------

 /** Show a screen with its (already loaded) profile. */
 function show(next, profile) {
  const kind = kindOf(next);
  const lens = lensRendererOptions(profile, PANEL_MM);
  if (renderer && screen.kind === next.kind && Boolean(lens) === Boolean(mount)) {
   renderer.setProfile(profile);
  } else {
   if (renderer) {
    mount?.dispose();
    mount = null;
    renderer.dispose();
    const fresh = canvas.cloneNode(false);
    canvas.replaceWith(fresh);
    canvas = fresh;
   }
   // Phones and tablets (a touch screen as the main pointer) draw at most 2 x 2 points per pixel
   // (v0.60.0, owner-approved): about 2.3 times less crystal work, edges within a few codes.
   const maxPoints = globalThis.matchMedia?.('(pointer: coarse)').matches ? 2 : undefined;
   renderer = kind.createRenderer(canvas, {profile, widthMm: PANEL.w, heightMm: PANEL.h, maxPoints, ...lens});
   if (lens) mount = createLensMount(holder, canvas, profile, PANEL_MM);
   fit();
  }
  profileNow = profile;
  screen = next;
  showContent(shown);
 }


 // ---- Size ----------------------------------------------------------------------

 /** Fit the panel inside the stage. A hidden stage (Info tab) keeps its last size. */
 function fit() {
  clearTimeout(refit);
  refit = null;
  if (!renderer || !stage.clientWidth || !stage.clientHeight) return;
  fittedRatio = pixelRatio(densityCap);
  const s = getComputedStyle(bezel);
  const padX = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
  const padY = parseFloat(s.paddingTop) + parseFloat(s.paddingBottom);
  const W = Math.max(40, stage.clientWidth - STAGE_MARGIN_PX), H = Math.max(40, stage.clientHeight - STAGE_MARGIN_PX);
  if (frame) {
   // One scale for every screen: the panel with the frame around it fills the stage's
   // width (no well around it), at most MAX_HEIGHT of the window tall. A framed screen
   // draws its frame outside the panel; any other screen draws just the panel at the same
   // size (its own bezel fits in the room the frame would take). The stage takes the height.
   // The layout viewport's height, not window.innerHeight: a pinch zoom shrinks innerHeight
   // (it is the visible part), which would shrink the screen as you zoom in to inspect it.
   const full = stage.clientWidth, maxH = document.documentElement.clientHeight * MAX_HEIGHT;
   const k = Math.min(full / frame.print.w, maxH / frame.print.h);
   const height = Math.ceil(frame.print.h * k) + 'px';
   if (stage.style.height !== height) stage.style.height = height;
   if (mount) mount.fit(frame.print.w * k, frame.print.h * k, fittedRatio, (cw, ch, dpr) => renderer.resize(cw, ch, ratioFor(cw, ch, dpr), floor()));
   else renderer.resize(PANEL.w * k, PANEL.h * k, ratioFor(PANEL.w * k, PANEL.h * k, fittedRatio), floor());
  } else if (mount) mount.fit(W - padX, H - padY, fittedRatio, (cw, ch, dpr) => renderer.resize(cw, ch, ratioFor(cw, ch, dpr), floor()));
  else renderer.resize(W - padX, H - padY, ratioFor(W - padX, H - padY, fittedRatio), floor());
 }

 /** Refit once the zoom has settled: resizing during a pinch would redraw every frame. */
 function fitSoon() {
  clearTimeout(refit);
  refit = setTimeout(fit, PINCH_SETTLE_MS);
 }
 window.visualViewport?.addEventListener('resize', fitSoon);
 new ResizeObserver(fit).observe(stage);

 // Out of sight (scrolled away), a screen may skip what only the eye needs (renderer.setVisible):
 // the panel keeps running, so it looks the same when it returns. The margin, half the window
 // each way, starts drawing again before any of it comes back into view.
 let inSight = true;
 new IntersectionObserver(entries => { inSight = entries[entries.length - 1].isIntersecting; }, {rootMargin: '50% 0px'}).observe(holder);


 // ---- Drawing -------------------------------------------------------------------

 /** Draw the content as it is at `now` and let the panel advance to `now`. */
 function draw(now) {
  // Browser zoom and moving to another monitor change the pixel density
  // without changing the layout: re-fit then too, so the panel stays sharp.
  if (pixelRatio(densityCap) !== fittedRatio && !refit) fitSoon();
  // Shapes in drive levels: the processor takes them as they are, or not at all.
  if (kindOf(screen).definition.scene) renderer.setScene(scene(now));
  else paintScene(renderer.beginContent(), scene(now));
  renderer.setVisible?.(inSight);
  const t = performance.now();
  renderer.frame(now);
  mount?.sync(renderer, now);
  return performance.now() - t;
 }

 return Object.freeze({
  show, fit, draw, showContent,
  /** Screen pixels per CSS pixel the panel is actually drawn at (also under a density mode). */
  get pixelRatio() {
   const w = parseFloat(canvas.style.width);
   return w > 0 && canvas.width > 0 ? canvas.width / w : fittedRatio;
  },
  get densityCap() { return densityCap; },
  /** Screen pixels per page pixel (Infinity: the device's own). Redraws at the new size. */
  setDensity(cap) { densityCap = cap > 0 ? cap : Infinity; fixedWidth = 0; fit(); },
  /** Draw the vector panel this many pixels wide on every device (0: off). */
  setFixedWidth(px) { fixedWidth = px > 0 ? px : 0; densityCap = Infinity; fit(); },
  get fixedWidth() { return fixedWidth; },
  get content() { return shown; },
  get renderer() { return renderer; },
  get screen() { return screen; },
  get canvas() { return canvas; },
  /** The lens around the screen, if it has one (app/lens-mount.js). */
  get lens() { return mount; }
 });
}
