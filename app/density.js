/**
 * Screen density lock (v0.64.0, a test; owner, 2026-12-17): the screen can be drawn at one
 * fixed physical density on every device, 91.79 pixels per inch, the density of a 24-inch
 * 1080p monitor (1920 x 1080 over a 24-inch diagonal). Its pixels are then the same real
 * size everywhere (0.2767 mm), like a physical object; the browser enlarges the finished
 * picture to fill the screen, which softens it.
 *
 * Browsers do not report a screen's physical size, so each device is calibrated once with a
 * bank card (ISO/IEC 7810 ID-1, 85.60 x 53.98 mm, the method of Li et al. 2020, "Virtual
 * Chinrest", and FrACT): the visitor matches an outline to the card, which gives CSS pixels
 * per millimetre. The result is kept on that device until its display changes (a different
 * device pixel ratio or screen size asks for a new calibration). Nothing is assumed: without a
 * calibration the lock is not offered.
 */

export const TARGET_PPI = Math.hypot(1920, 1080) / 24;   // 91.79: a 24-inch 1080p monitor
export const CARD_MM = Object.freeze({long: 85.6, short: 53.98});
const MM_PER_INCH = 25.4;
const KEY = 'lcds-and-crts.calibration';

/** This display's identity: a calibration holds only while these stay the same. */
export function displayOf(env = currentEnv()) {
 return {dpr: +env.dpr.toFixed(3), screenW: env.screenW, screenH: env.screenH};
}

/** This browser's environment. */
export function currentEnv() {
 const s = globalThis.screen;
 return {dpr: globalThis.devicePixelRatio || 1, screenW: s ? Math.min(s.width, s.height) : 0, screenH: s ? Math.max(s.width, s.height) : 0};
}

/** A calibration from a card outline measured as `cssPx` CSS pixels along the card's long side. */
export function calibrationFrom(cssPx, env = currentEnv()) {
 return {cssPxPerMm: cssPx / CARD_MM.long, ...displayOf(env), when: new Date().toISOString()};
}

/** Whether a saved calibration belongs to this display. */
export function matches(cal, env = currentEnv()) {
 if (!cal || !(cal.cssPxPerMm > 0)) return false;
 const d = displayOf(env);
 return cal.dpr === d.dpr && cal.screenW === d.screenW && cal.screenH === d.screenH;
}

/** Screen pixels per CSS pixel that give TARGET_PPI on a calibrated display. */
export function ratioForTarget(cal) {
 return TARGET_PPI / MM_PER_INCH / cal.cssPxPerMm;
}

/** Physical pixels per inch shown at a ratio of screen pixels per CSS pixel. */
export function ppiAt(ratio, cal) {
 return ratio * cal.cssPxPerMm * MM_PER_INCH;
}

/** The saved calibration for this display, or null. */
export function loadCalibration(env = currentEnv(), storage = globalThis.localStorage) {
 try {
  const cal = JSON.parse(storage?.getItem(KEY) ?? 'null');
  return matches(cal, env) ? cal : null;
 } catch { return null; }
}

export function saveCalibration(cal, storage = globalThis.localStorage) {
 try { storage?.setItem(KEY, JSON.stringify(cal)); return true; } catch { return false; }
}

export function clearCalibration(storage = globalThis.localStorage) {
 try { storage?.removeItem(KEY); } catch { /* storage unavailable */ }
}
