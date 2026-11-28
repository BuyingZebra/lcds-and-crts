/* The DMG-01's lens: its print, its window and the power light, shared by both
 * DMG-01 screens (optics/lens.js, app/lens-mount.js). Run: node --test tests/ */

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {lensGeometry, onActiveArea, createPowerLight} from '../optics/lens.js';
import {PANEL} from '../content/scenes.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => fs.readFileSync(root + name, 'utf8');
const near = (a, b, eps, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);
const P = JSON.parse(read('profiles/dmg-01-stn.json'));

describe('The lens print, fitted around each panel', () => {
 const cells = lensGeometry(P, undefined, 'info'), vector = lensGeometry(P, [PANEL.w, PANEL.h], 'screen');

 test('the main frame is wider left and right than top and bottom; the Info frame is even', () => {
  near(vector.print.w, 10 + vector.window.w + 10, 1e-9, 'main width');
  near(vector.print.h, 5 + vector.window.h + 5, 1e-9, 'main height: half the sides');
  near(cells.print.w, 4 + cells.window.w + 4, 1e-9, 'info width');
  near(cells.print.h, 4 + cells.window.h + 4, 1e-9, 'info height');
  assert.equal(P.lens.print.assumed, true);
  assert.match(P.lens.print.design, /design/);
  assert.deepEqual(P.lens.print.photo.size_mm, [75, 57], 'the real lens kept as reference');
 });

 test('all four corners are the same size', () => {
  for (const g of [cells, vector]) assert.equal(g.cornerMm, 3);
  assert.equal(P.lens.print.round_corner_mm, undefined);
 });

 test('the dots are centred in the window, with an undriven strip around them', () => {
  near(cells.active.x, .3, 1e-9, 'left strip');
  near(cells.active.y, .4, 1e-9, 'top strip');
  near(cells.window.w, 47.6, 1e-9, 'the real window width');
  near(cells.window.h, 43.8, 1e-9, 'the real window height');
  assert.ok(onActiveArea(cells, 23.8, 21.9), 'the centre is driven');
  assert.ok(!onActiveArea(cells, .1, 20), 'the left strip is not');
  assert.ok(!onActiveArea(cells, 23.8, 43.6), 'the bottom strip is not');
 });

 test('the vector screen keeps its own panel', () => {
  assert.deepEqual([PANEL.w, PANEL.h], [48, 92]);
  assert.deepEqual([vector.active.w, vector.active.h], [48, 92]);
  assert.match(read('content/test-card.svg'), /viewBox="0 0 480 920"/);
 });

 test('the main frame has the power light, labelled POWER, in its left border; the Info frame has none', () => {
  assert.ok(vector.led.x - vector.led.d / 2 > 0 && vector.led.x + vector.led.d / 2 < vector.window.x);
  near(vector.led.y - vector.window.y, 14.5, 1e-9, 'below the window top');
  assert.equal(vector.led.label, 'POWER');
  assert.equal(cells.led, null);
 });

 test('a profile without a printed lens has no lens geometry', () => {
  assert.equal(lensGeometry({panel: {active_mm: [10, 10]}}), null);
 });
});

describe('The power light: the DMG\'s circuit (Gekkio, DMG-LCD-06) with a fade from real parts', () => {
 test('steady on: a little over half a milliamp through the low-current LED', () => {
  const light = createPowerLight(P);
  assert.equal(light.update(16.7, true), 1);
  assert.ok(light.onMilliamps > .3 && light.onMilliamps < .8, light.onMilliamps + ' mA');
 });

 test('switched on, it stays dark while the capacitor charges, then swells to full in under 0.3 s', () => {
  const light = createPowerLight(P, false);
  assert.ok(light.update(50, true) < .01, 'too dim to see at 50 ms');
  let t = 50, level = 0;
  while (level < .9 && t < 1000) { level = light.update(10, true); t += 10; }
  assert.ok(t > 100 && t < 300, 'full at ' + t + ' ms');
 });

 test('switched off, it fades over about a second, with a dim tail', () => {
  const light = createPowerLight(P);
  const at = ms => light.update(ms, false);
  const half = at(250);
  assert.ok(half > .5 && half < .75, 'at 0.25 s: ' + half);
  const one = at(750);
  assert.ok(one > .1 && one < .3, 'at 1 s: ' + one);
  const three = at(2000);
  assert.ok(three > 0 && three < .06, 'at 3 s: ' + three);
 });

 test('the fade is labelled a design choice; the DMG circuit and the LED are cited', () => {
  assert.match(P.power_led.basis, /design choice/);
  assert.match(P.power_led.ref, /Gekkio\/gb-schematics/);
  assert.match(P.power_led.circuit.led.part, /L-934LID/);
  assert.deepEqual([P.power_led.circuit.resistor_ohm, P.power_led.circuit.zener_V], [1000, 3.6]);
 });
});
