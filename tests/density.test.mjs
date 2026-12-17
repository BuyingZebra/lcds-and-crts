import test from 'node:test';
import assert from 'node:assert/strict';
import {TARGET_PPI, CARD_MM, calibrationFrom, matches, ratioForTarget, ppiAt, loadCalibration, saveCalibration} from '../app/density.js';

const iphone = {dpr: 3, screenW: 393, screenH: 852};
const monitor = {dpr: 1, screenW: 1080, screenH: 1920};
const memory = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)}; };

test('the target is a 24-inch 1080p monitor', () => {
 assert.ok(Math.abs(TARGET_PPI - 91.79) < .005, TARGET_PPI);
});

test('a calibrated 24-inch 1080p monitor draws one screen pixel per CSS pixel', () => {
 const cal = calibrationFrom(CARD_MM.long * TARGET_PPI / 25.4, monitor);
 assert.ok(Math.abs(ratioForTarget(cal) - 1) < 1e-9);
});

test('an iPhone (153 CSS px per inch) draws about 0.6 screen pixels per CSS pixel', () => {
 const cal = calibrationFrom(CARD_MM.long * 153 / 25.4, iphone);
 const r = ratioForTarget(cal);
 assert.ok(r > .59 && r < .61, r);
 assert.ok(Math.abs(ppiAt(r, cal) - TARGET_PPI) < 1e-9);
});

test('a calibration holds only on the display it was made on, and survives storage', () => {
 const cal = calibrationFrom(500, iphone), store = memory();
 assert.ok(matches(cal, iphone));
 assert.ok(!matches(cal, {...iphone, dpr: 2}));
 assert.ok(!matches(cal, monitor));
 saveCalibration(cal, store);
 assert.deepEqual(loadCalibration(iphone, store), cal);
 assert.equal(loadCalibration(monitor, store), null);
 assert.equal(loadCalibration(iphone, {getItem: () => { throw new Error('blocked'); }}), null);
});
