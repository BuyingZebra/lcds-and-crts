/* Frame-by-frame identity check for performance work.
 *
 * Runs the app twice in a real browser, once from a git revision (the baseline,
 * default HEAD) and once from the working tree, drives both with the same fake
 * animation clock through the same scripted changes (light, softness, room light,
 * frame inset, contrast, temperature, power, lens condition, reflector-shadow
 * switch, pause, moving content, uneven frame pacing at 60 and 120 Hz), and
 * compares a SHA-256 of what the screen shows after every frame.
 *
 * "What the screen shows": the canvas is created with preserveDrawingBuffer, so a
 * frame in which the renderer draws nothing keeps the previous picture, exactly as
 * the browser keeps showing it. A change that skips work must still give the
 * same hash on every frame.
 *
 *   node tests/frame-hashes.mjs                     working tree vs HEAD, default script
 *   node tests/frame-hashes.mjs --base origin/main  against another revision
 *   node tests/frame-hashes.mjs --script long       long settling run (ions, fades), slow
 *   node tests/frame-hashes.mjs --only              one run of the working tree: hashes and timing
 *   options: --dpr 2  --width 393 --height 852  --frames N (cut the script short)
 *            --dump DIR  save PNGs of the first differing frame from both runs
 *
 * Exit code 0 when every frame matches. Frame times are wall-clock per frame on
 * this machine's GPU (software rendering here): useful only to compare the two runs. */

import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile, mkdtemp, rm, mkdir, writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// require() also searches NODE_PATH and global installs, where Playwright usually lives.
const {chromium} = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args[i + 1]; };
const flag = name => args.includes('--' + name);


// ===========================================================================
// Scripts: what happens at which frame. dt in ms; actions run before the frame.
// ===========================================================================

const R = 'window.lcdsAndCrts.renderer';
const ACTIONS = {
 contrast: v => `${R}.setContrast(${v})`,
 temperature: v => `${R}.setTemperature(${v})`,
 power: on => `${R}.setPower(${on})`,
 light: o => `${R}.setLighting(${JSON.stringify(o)})`,
 inset: mm => `${R}.setInset(${mm})`,
 shadow: on => `${R}.setShadow(${on})`,
 used: on => `${R}.setCondition('${on ? 'used' : 'box'}')`,
 pause: () => `document.getElementById('pause').click()`,
 content: name => `window.lcdsAndCrts.showContent('${name}')`,
 resetPanel: () => `${R}.reset()`,
 // Out of sight: frames until 'show' are not compared (nobody sees them); the panel must
 // still look the same as the baseline's from the first frame back in sight.
 hide: () => `${R}.setVisible?.(false); window.__frames.hidden = true`,
 show: () => `${R}.setVisible?.(true); window.__frames.hidden = false`
};

/** [frames, dt pattern, {frame offset: [action, value]}] per phase. */
const SCRIPTS = {
 default: [
  // 60 Hz: the panel settles on the first picture; contrast where temporary resting states exist.
  [60, [1000 / 60], {10: ['contrast', .9], 45: ['contrast', 1]}],
  // A phone that misses frames (every fifth frame late: two DMG frames in one display frame).
  [60, [16.667, 16.667, 16.667, 16.667, 33.333], {10: ['light', {azimuthDeg: 200}], 20: ['light', {sourceDeg: 4}], 30: ['light', {diffuse: .6, exposure: .8}], 40: ['inset', 3], 50: ['light', {azimuthDeg: 315, sourceDeg: 15}]}],
  // 120 Hz: half the display frames carry no DMG frame. Temperature, then power off and on.
  [70, [1000 / 120], {5: ['temperature', 12], 20: ['power', false], 45: ['power', true], 65: ['temperature', 25]}],
  // 60 Hz with the content paused: the panel keeps settling on a still picture.
  [70, [1000 / 60], {0: ['pause'], 15: ['used', true], 30: ['shadow', false], 40: ['shadow', true], 50: ['used', false], 60: ['pause']}],
  // The archived test card: a turning star and travelling waves (moving shapes).
  [50, [1000 / 60], {0: ['content', 'card'], 40: ['content', 'character']}],
  // Large steps (a slow device: 100 ms frames, six DMG frames each), paused, then a panel reset.
  [40, [100], {0: ['pause'], 20: ['resetPanel'], 39: ['pause']}],
  // Scrolled out of sight for a while, at 60 Hz with the content running, then back.
  [30, [1000 / 60], {5: ['hide'], 20: ['show']}]
 ],
 // Minutes of panel time, paused and running: the ions charge, temporary states fade.
 long: [
  [20, [1000 / 60], {5: ['contrast', .88]}],
  [600, [100], {0: ['pause'], 300: ['pause']}],
  [60, [1000 / 60], {0: ['contrast', 1]}],
  [600, [100], {0: ['pause']}],
  [60, [1000 / 60], {0: ['pause']}]
 ]
};

function plan(script, maxFrames) {
 const frames = [];
 let t = 1000;
 for (const [count, pattern, actions] of script) {
  for (let i = 0; i < count; i++) {
   const a = actions[i];
   frames.push({t, action: a ? ACTIONS[a[0]](a[1]) : null, label: a ? a[0] + ' ' + JSON.stringify(a[1] ?? '') : ''});
   t += pattern[i % pattern.length];
  }
 }
 return frames.slice(0, maxFrames);
}


// ===========================================================================
// The page: fake clock, kept drawing buffer, hash of the shown picture
// ===========================================================================

const INIT = `(() => {
 const getContext = HTMLCanvasElement.prototype.getContext;
 HTMLCanvasElement.prototype.getContext = function (type, options) {
  if (type === 'webgl2' || type === 'webgl') options = {...(options || {}), preserveDrawingBuffer: true};
  return getContext.call(this, type, options);
 };
 let queue = [], next = 0;
 window.requestAnimationFrame = cb => { queue.push({id: ++next, cb}); return next; };
 window.cancelAnimationFrame = id => { queue = queue.filter(q => q.id !== id); };
 const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
 window.__frames = {
  /** Run the animation callbacks due at time t; return the hash of the picture shown. */
  async step(t, png) {
   const due = queue; queue = [];
   const t0 = performance.now();
   for (const {cb} of due) cb(t);
   const c = window.lcdsAndCrts.canvas, gl = c.getContext('webgl2');
   const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
   gl.bindFramebuffer(gl.FRAMEBUFFER, null);
   const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
   gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
   gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
   const ms = performance.now() - t0;
   const out = {hash: hex(await crypto.subtle.digest('SHA-256', px)), ms, w, h, callbacks: due.length, hidden: Boolean(this.hidden)};
   if (png) out.png = c.toDataURL('image/png');
   return out;
  }
 };
})();`;

function serve(root) {
 const types = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2'};
 const server = createServer(async (req, res) => {
  try {
   let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
   if (p.endsWith('/')) p += 'index.html';
   const file = path.join(root, p);
   if (!file.startsWith(root)) throw new Error('outside');
   const body = await readFile(file);
   res.writeHead(200, {'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store'});
   res.end(body);
  } catch { res.writeHead(404); res.end(); }
 });
 return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({server, url: `http://127.0.0.1:${server.address().port}/`})));
}

async function run(browser, root, frames, {dpr, width, height, dumpAt = new Set()}) {
 const {server, url} = await serve(root);
 const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: dpr, serviceWorkers: 'block'});
 const page = await context.newPage();
 const errors = [];
 page.on('pageerror', e => errors.push(String(e)));
 await page.addInitScript(INIT);
 await page.goto(url, {waitUntil: 'domcontentloaded'});
 await page.waitForFunction(() => window.lcdsAndCrts?.renderer?.info().width > 0, null, {timeout: 60000});
 const out = [];
 for (const [i, f] of frames.entries()) {
  if (f.action) await page.evaluate(f.action);
  out.push({...await page.evaluate(([t, png]) => window.__frames.step(t, png), [f.t, dumpAt.has(i)]), label: f.label});
 }
 const info = await page.evaluate(() => { const i = window.lcdsAndCrts.renderer.info(); return {version: i.version, width: i.width, height: i.height, points: i.pointsPerPixel}; });
 await context.close();
 server.close();
 if (errors.length) throw new Error('page errors in ' + root + ':\n' + errors.join('\n'));
 return {frames: out, info};
}

async function exportRevision(ref) {
 const dir = await mkdtemp(path.join(tmpdir(), 'frame-hashes-'));
 execFileSync('sh', ['-c', `git -C "${ROOT}" archive "${ref}" | tar -x -C "${dir}"`]);
 return dir;
}

const stats = list => {
 const ms = list.map(f => f.ms).sort((a, b) => a - b);
 return {mean: ms.reduce((a, b) => a + b, 0) / ms.length, median: ms[ms.length >> 1]};
};

async function main() {
 const script = SCRIPTS[opt('script', 'default')];
 if (!script) throw new Error('no script ' + opt('script'));
 const frames = plan(script, Number(opt('frames', Infinity)));
 const view = {dpr: Number(opt('dpr', 2)), width: Number(opt('width', 393)), height: Number(opt('height', 852))};
 const browser = await chromium.launch({headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
 try {
  if (flag('only')) {
   const r = await run(browser, ROOT, frames, view);
   const s = stats(r.frames);
   console.log(`working tree: ${r.info.width} x ${r.info.height} px, ${r.info.points}x${r.info.points} points, renderer ${r.info.version}`);
   console.log(`${frames.length} frames, ${s.mean.toFixed(1)} ms mean, ${s.median.toFixed(1)} ms median per frame`);
   return 0;
  }
  const ref = opt('base', 'HEAD');
  const baseDir = await exportRevision(ref);
  let a, b;
  try {
   a = await run(browser, baseDir, frames, view);
   b = await run(browser, ROOT, frames, view);
  } finally { await rm(baseDir, {recursive: true, force: true}); }
  const unseen = b.frames.filter(f => f.hidden).length;
  const differ = frames.map((_, i) => i).filter(i => !b.frames[i].hidden && a.frames[i].hash !== b.frames[i].hash);
  const distinct = new Set(a.frames.map(f => f.hash)).size;
  const sa = stats(a.frames), sb = stats(b.frames);
  console.log(`canvas ${b.info.width} x ${b.info.height} px, ${b.info.points}x${b.info.points} points per pixel, ${frames.length} frames`);
  console.log(`base ${ref} (renderer ${a.info.version}): ${sa.mean.toFixed(1)} ms mean, ${sa.median.toFixed(1)} ms median per frame`);
  console.log(`working tree (renderer ${b.info.version}): ${sb.mean.toFixed(1)} ms mean, ${sb.median.toFixed(1)} ms median per frame`);
  console.log(`${distinct} different pictures in the baseline` + (unseen ? `; ${unseen} frames out of sight, not compared` : ''));
  if (!differ.length) { console.log(`IDENTICAL: all ${frames.length - unseen} compared frames hash the same.`); return 0; }
  console.log(`DIFFERENT: ${differ.length} of ${frames.length} frames. First: ${differ.slice(0, 12).join(', ')}`);
  for (const i of differ.slice(0, 5)) console.log(`  frame ${i} (t=${frames[i].t.toFixed(1)} ms${frames[i].label ? ', ' + frames[i].label : ''})`);
  const dump = opt('dump');
  if (dump) {
   const at = new Set([differ[0]]);
   await mkdir(dump, {recursive: true});
   const baseAgain = await exportRevision(ref);
   try {
    const [x, y] = [await run(browser, baseAgain, frames.slice(0, differ[0] + 1), {...view, dumpAt: at}), await run(browser, ROOT, frames.slice(0, differ[0] + 1), {...view, dumpAt: at})];
    for (const [name, r] of [['base', x], ['tree', y]]) await writeFile(path.join(dump, `${name}-${differ[0]}.png`), Buffer.from(r.frames[differ[0]].png.split(',')[1], 'base64'));
    console.log('saved first differing frame to ' + dump);
   } finally { await rm(baseAgain, {recursive: true, force: true}); }
  }
  return 1;
 } finally { await browser.close(); }
}

process.exitCode = await main();
