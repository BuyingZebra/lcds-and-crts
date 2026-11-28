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

describe('The lens print and its window', () => {
 const g = lensGeometry(P);

 test('the print is 75 x 57 mm with the window inside it, all labelled assumed', () => {
  assert.deepEqual([g.print.w, g.print.h], [75, 57]);
  assert.ok(g.window.x > 0 && g.window.y > 0 && g.window.x + g.window.w < g.print.w && g.window.y + g.window.h < g.print.h);
  assert.equal(P.lens.print.assumed, true);
  assert.match(P.lens.print.basis, /photo/);
 });

 test('the 47 x 43 mm active area is centred in the 47.6 x 43.8 mm window: an undriven strip around it', () => {
  near(g.active.x, .3, 1e-9, 'left strip');
  near(g.active.y, .4, 1e-9, 'top strip');
  assert.ok(onActiveArea(g, 23.8, 21.9), 'the centre is driven');
  assert.ok(!onActiveArea(g, .1, 20), 'the left strip is not');
  assert.ok(!onActiveArea(g, 23.8, 43.6), 'the bottom strip is not');
 });

 test('the test card is drawn for exactly the active area', () => {
  assert.deepEqual([PANEL.w, PANEL.h], P.panel.active_mm);
  assert.match(read('content/test-card.svg'), /viewBox="0 0 470 430"/);
 });

 test('the power light sits on the print, left of the window', () => {
  assert.ok(g.led.x + g.led.d / 2 < g.window.x && g.led.x - g.led.d / 2 > 0);
  assert.ok(g.led.y > g.window.y && g.led.y < g.window.y + g.window.h);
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
