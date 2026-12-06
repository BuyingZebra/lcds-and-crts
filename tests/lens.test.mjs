/* The DMG-01's lens: its print and its window, shared by both
 * DMG-01 screens (optics/lens.js, app/lens-mount.js). Run: node --test tests/ */

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {lensGeometry, onActiveArea, stripMm} from '../optics/lens.js';
import {PANEL} from '../content/scenes.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => fs.readFileSync(root + name, 'utf8');
const near = (a, b, eps, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);
const P = JSON.parse(read('profiles/dmg-01-stn.json'));

describe('The lens print, fitted around each panel', () => {
 const cells = lensGeometry(P, undefined, 'info'), vector = lensGeometry(P, [PANEL.w, PANEL.h], 'screen');

 test('both frames are wider left and right than top and bottom; the Info frame is slimmer', () => {
  near(vector.print.w, 10 + vector.window.w + 10, 1e-9, 'main width');
  near(vector.print.h, 5 + vector.window.h + 5, 1e-9, 'main height: half the sides');
  near(cells.print.w, 7 + cells.window.w + 7, 1e-9, 'info width: the main frame\'s shape, slimmer');
  near(cells.print.h, 4 + cells.window.h + 4, 1e-9, 'info height');
  assert.equal(P.lens.print.assumed, true);
  assert.match(P.lens.print.design, /design/);
  assert.deepEqual(P.lens.print.photo.size_mm, [75, 57], 'the real lens kept as reference');
 });

 test('the corners: 3 mm, and a 9 mm bottom-right corner on both frames', () => {
  for (const g of [cells, vector]) assert.equal(g.cornerMm, 3);
  assert.deepEqual(cells.cornersMm, [3, 3, 9, 3], 'the Info frame: the main screen\'s large bottom-right corner too');
  assert.deepEqual(vector.cornersMm, [3, 3, 9, 3], 'the main screen: the bottom-right corner three times as large');
  assert.equal(P.lens.print.round_corner_mm, undefined);
 });

 test('the dots are centred in the window, with an undriven strip around them', () => {
  // One cell on every side (owner, v0.62.3): the pitch from Nintendo's 47 x 43 mm and 160 x 144 dots.
  near(cells.active.x, 47 / 160, 1e-9, 'left strip: one cell pitch');
  near(cells.active.y, 43 / 144, 1e-9, 'top strip: one cell pitch');
  near(cells.window.w, 47 + 2 * 47 / 160, 1e-9, 'the window: 162 cells wide');
  near(cells.window.h, 43 + 2 * 43 / 144, 1e-9, 'the window: 146 cells tall');
  assert.deepEqual(stripMm(P), [cells.active.x, cells.active.y]);
  near(vector.active.x, 47 / 160, 1e-9, 'the vector screen: the same strip');
  near(vector.active.y, 43 / 144, 1e-9);
  for (const k of [0, 1]) assert.ok(Math.abs([cells.window.w, cells.window.h][k] - P.lens.print.photo.window_mm[k]) <= .5, 'within the measured window +/- 0.5 mm');
  assert.ok(onActiveArea(cells, 23.8, 21.9), 'the centre is driven');
  assert.ok(!onActiveArea(cells, .1, 20), 'the left strip is not');
  assert.ok(!onActiveArea(cells, 23.8, 43.4), 'the bottom strip is not');
 });

 test('the vector screen keeps its own panel', () => {
  assert.deepEqual([PANEL.w, PANEL.h], [48, 92]);
  assert.deepEqual([vector.active.w, vector.active.h], [48, 92]);
  assert.match(read('content/test-card.svg'), /viewBox="0 0 480 920"/);
 });

 test('a profile without a printed lens has no lens geometry', () => {
  assert.equal(lensGeometry({panel: {active_mm: [10, 10]}}), null);
 });
});

describe('The frame: presentation, styled like the page\'s cards (v0.57.0)', () => {
 // The page and its stylesheets (styles/).
 const html = [read('index.html'), ...fs.readdirSync(new URL('../styles/', import.meta.url)).sort().map(f => read('styles/' + f))].join('\n');
 test('no power light: not in the profile, the frames, the page or the code', () => {
  assert.equal(P.power_led, undefined);
  for (const style of Object.values(P.lens.print.frames)) assert.equal(style.power_light, undefined);
  for (const name of ['optics/lens.js', 'app/lens-mount.js', 'index.html', 'panels/dmg-01/definition.js', 'app/controls.js', 'tools/dmg01_profile.mjs'])
   assert.doesNotMatch(read(name), /power.?light|power_led|createPowerLight|lens-label/i, name);
 });
 test('the frame is a plain container in the Info button\'s dark: no edge, highlight or drop shadow (v0.62.1)', () => {
  const rule = sel => html.match(new RegExp('\\n' + sel.replace(/[.:]/g, '\\$&') + '\\{([^}]*)\\}'))?.[1] ?? '';
  assert.match(rule('.lens-mount'), /background:var\(--dark\)/, 'the page\'s dark');
  assert.match(rule('.info-btn'), /background:var\(--dark\)/, 'the same dark as the Info button');
  assert.doesNotMatch(rule('.lens-mount'), /box-shadow|border/);
  assert.doesNotMatch(html, /\.lens-mount::after/);
  // The cards keep their own edge, highlight and drop shadow.
  assert.match(rule('.card'), /box-shadow:var\(--card-bevel\),var\(--card-drop\)/);
 });
 test('the frame is not drawn on the GPU and does not follow the screen\'s light', () => {
  const lens = read('optics/lens.js'), mount = read('app/lens-mount.js');
  assert.doesNotMatch(lens, /createLensFrame|createGPU|glare|scratch/i);
  assert.doesNotMatch(mount, /setLighting|setCondition|canvas'\)/);
 });
});

// ---- The room's light: lamp and diffuse bounces (optics/room.js)
import * as Room from '../optics/room.js';
test('diffuse bounces: the sky through the window is whole in the middle, half at an edge, a quarter at a corner', () => {
 const h = 1.4, at = (x, y) => Room.windowView(x, y, 47, 43, h);
 assert.ok(Math.abs(at(23.5, 21.5) - 1) < .01, 'middle ' + at(23.5, 21.5));
 assert.ok(Math.abs(at(0, 21.5) - .5) < .01, 'edge ' + at(0, 21.5));
 assert.ok(Math.abs(at(0, 0) - .25) < .01, 'corner ' + at(0, 0));
 // Exact for a half-plane: (1 + x / sqrt(x^2 + h^2)) / 2 far from the other edges.
 for (const x of [.2, .7, 1.5, 3]) assert.ok(Math.abs(at(x, 21.5) - (1 + x / Math.hypot(x, h)) / 2) < .005, 'x ' + x);
 // Square corner: symmetric about the diagonal (no bevel from any shape).
 const sq = (x, y) => Room.windowView(x, y, 40, 40, h);
 assert.ok(Math.abs(sq(.5, 1.2) - sq(1.2, .5)) < 1e-12);
});
test('lamp and bounces: straight on they add to the measured light; the lamp dims as it tilts', () => {
 const L = t => ({angleDeg: t, azimuthDeg: 315, sourceDeg: 15, diffuse: .35});
 assert.ok(Math.abs(Room.lampShare(L(0)) + Room.diffuseShare(L(0)) - 1) < 1e-12);
 assert.ok(Math.abs(Room.lampShare(L(60)) - .65 * .5) < 1e-9);
});
test('even lighting (art-directed shadows): the tilt moves the shadows, never the brightness', async () => {
 const P = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../profiles/dmg-01-stn.json', import.meta.url)));
 const L = t => ({angleDeg: t, azimuthDeg: 315, sourceDeg: 15, diffuse: .35, even: true});
 for (const t of [0, 19, 45, 75]) assert.ok(Math.abs(Room.lampShare(L(t)) + Room.diffuseShare(L(t)) - 1) < 1e-12, 'tilt ' + t);
 // The shadows still follow the lamp: deeper with tilt, softer as they deepen, on the far side from the light.
 const k = t => Room.shadowKernel(P, L(t)), len = t => Math.hypot(k(t).mean.x, k(t).mean.y);
 assert.ok(len(45) > len(19) && len(19) > len(0));
 assert.ok(k(45).sigmaTangentialMm > k(19).sigmaTangentialMm);
 const far = Room.shadowKernel(P, {...L(30), azimuthDeg: 135}).mean, near = k(30).mean;
 assert.ok(Math.abs(far.x + near.x) < 1e-12 && Math.abs(far.y + near.y) < 1e-12, 'opposite light, opposite shadow');
});
test('the lamp as a disc (as a sun light\'s angle in Cycles): directions inside it, weights summing to 1', async () => {
 const P = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../profiles/dmg-01-stn.json', import.meta.url)));
 const L = {angleDeg: 40, azimuthDeg: 315, sourceDeg: 30};
 const dirs = Room.lampDirections(L, 64), c = Room.directionVector(40, 315);
 assert.ok(Math.abs(dirs.reduce((a, d) => a + d.weight, 0) - 1) < 1e-9);
 for (const d of dirs) {
  const v = Room.directionVector(d.angleDeg, d.azimuthDeg), cos = v[0] * c[0] + v[1] * c[1] + v[2] * c[2];
  assert.ok(Math.acos(Math.min(1, cos)) <= Room.rad(15) + 1e-9, 'inside the disc');
 }
 // A lamp tilted further than its own radius lights from one side only: every direction's
 // shadow falls on the far side from the light (no shadow toward the light).
 const ax = Math.sin(Room.rad(315)), ay = -Math.cos(Room.rad(315));
 for (const s of Room.lampSamples(P, L, 1, 20)) {
  const e = Room.entryOffsetMm(P, 40, 315), x = s.entry.x + e.x, y = s.entry.y + e.y;
  assert.ok(x * ax + y * ay > 0, 'entry toward the light, so the shadow falls away from it');
 }
 // A hard lamp needs one direction; a broad one many, never more than the cap.
 assert.equal(Room.lampSamples(P, {...L, angleDeg: 19, sourceDeg: .5}, 1, 15).length, 1);
 const broad = Room.lampSamples(P, {...L, sourceDeg: 60}, 1, 30).length;
 assert.ok(broad > 16 && broad <= 64, 'broad ' + broad);
});
test('the frame\'s lamp shadow: its two blurs add (one lamp direction decides both)', async () => {
 const P = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../profiles/dmg-01-stn.json', import.meta.url)));
 const L = {angleDeg: 19, azimuthDeg: 315, sourceDeg: 15};
 const e = Room.frameEdgeSigmaMm(P, L, 1), k = Room.shadowKernel(P, L).sigmaRadialMm, f = Room.bezelPenumbraMm(P, L, 1);
 assert.ok(Math.abs(Math.hypot(e, k) - (f + k)) < 1e-9);
 const sky = Room.diffuseGeometry(P, 1);
 assert.ok(sky.spreadMm > .3 && sky.spreadMm < .8 && sky.heightMm > 1 && sky.heightMm < 2, JSON.stringify(sky));
});
test('the frame\'s lamp shadow is one object: its corner = every lamp ray through one window, not two shadows added', () => {
 const erf = x => { const t = 1 / (1 + .3275911 * Math.abs(x)); return Math.sign(x) * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x)); };
 const s = .3, step = d => .5 * (1 + erf(d / (s * Math.SQRT2)));   // the shader's step1 (gpu/glsl.js)
 const rays = (x, y) => { let lit = 0, all = 0; const N = 150;
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
   const u = i / N * 4 * s, v = j / N * 4 * s, g = Math.exp(-(u * u + v * v) / (2 * s * s));
   all += g; if (x + u > 0 && y + v > 0) lit += g;
  }
  return lit / all; };
 for (const [x, y] of [[0, 0], [.1, .2], [-.1, .3], [.5, .5]]) assert.ok(Math.abs(rays(x, y) - step(x) * step(y)) < .006, x + ',' + y);
});
