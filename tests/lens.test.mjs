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
 const cells = lensGeometry(P), vector = lensGeometry(P, [PANEL.w, PANEL.h]);

 test('the slimmer borders (a design choice) surround the window, with the real lens kept as the reference', () => {
  for (const g of [cells, vector]) {
   near(g.print.w, 6.5 + g.window.w + 4, 1e-9, 'width');
   near(g.print.h, 4 + g.window.h + 4, 1e-9, 'height');
  }
  assert.deepEqual(P.lens.print.photo.size_mm, [75, 57]);
  assert.match(P.lens.print.design, /design choice/);
  assert.equal(P.lens.print.assumed, true);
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

 test('the vector screen keeps its own panel, framed the same way', () => {
  assert.deepEqual([PANEL.w, PANEL.h], [48, 92]);
  assert.deepEqual([vector.active.w, vector.active.h], [48, 92]);
  assert.match(read('content/test-card.svg'), /viewBox="0 0 480 920"/);
 });

 test('the power light sits in the left border, 14.5 mm below the window top on both', () => {
  for (const g of [cells, vector]) {
   assert.ok(g.led.x - g.led.d / 2 > 0 && g.led.x + g.led.d / 2 < g.window.x);
   near(g.led.y - g.window.y, 14.5, 1e-9, 'below the window top');
  }
 });

 test('a profile without a printed lens has no lens geometry', () => {
  assert.equal(lensGeometry({panel: {active_mm: [10, 10]}}), null);
 });
});

describe('The power light (Gekkio\'s DMG-LCD-06: rail, 1 kOhm, 3.6 V zener, LED)', () => {
 test('lit at the battery voltage', () => {
  const light = createPowerLight(P);
  assert.equal(light.update(16.7, true), 1);
 });

 test('switched off, the console drains the rail below the threshold in under 2 ms: dark within a frame', () => {
  const light = createPowerLight(P);
  near(light.darkAfterMs, .7 * 143e-6 / .07 * 1000, 1e-9, 'ms');
  assert.ok(light.darkAfterMs < 2);
  assert.ok(light.update(.5, false) > 0, 'still glowing half a millisecond in');
  assert.equal(light.update(16.7, false), 0);
 });

 test('switched back on, it lights at once', () => {
  const light = createPowerLight(P, false);
  assert.equal(light.level, 0);
  assert.equal(light.update(1, true), 1);
 });

 test('the circuit values are labelled with their source', () => {
  assert.equal(P.power_led.assumed, true);
  assert.match(P.power_led.ref, /Gekkio\/gb-schematics/);
  assert.deepEqual([P.power_led.circuit.resistor_ohm, P.power_led.circuit.zener_V], [1000, 3.6]);
 });
});
