/* The page's colours, from formulas (OKLCH: perceived lightness L, colourfulness C, hue H).
 *
 *   node tools/palette.mjs          print the palette and every contrast the page relies on
 *   node tools/palette.mjs --write  rewrite the block between "palette:start" and "palette:end"
 *                                   in styles/tokens.css
 *
 * Paper (backgrounds, edges, lines): one warm hue, lightness in even steps of 0.03 from 0.98;
 * colourfulness follows the page's original greys, which grew warmer as they darkened:
 * C = 0.019 - 0.04 (L - 0.75), a straight-line fit (within 0.002 of every original grey).
 * Ink (text, dark controls): nearly grey, the same family. Accents: the brand red and orange.
 * Text colours are chosen so every text/background pair reaches WCAG 2 contrast 4.5:1
 * (tests/app.test.mjs checks CONTRASTS below). */

import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

export const HUE = 82;
export const PAPER_STEPS = 10;
export const paperL = n => +(0.98 - 0.03 * n).toFixed(2);
export const paperC = L => 0.019 - 0.04 * (L - 0.75);

/** The palette: name -> [L, C, H]. */
export const PALETTE = {
 ...Object.fromEntries(Array.from({length: PAPER_STEPS}, (_, n) => [`paper-${n}`, [paperL(n), paperC(paperL(n)), HUE]])),
 'ink-0': [0.28, 0.004, 85],       // text
 'ink-1': [0.35, 0.005, 85],       // dark controls (selected buttons, switches, the frame)
 'ink-muted': [0.48, 0.012, HUE],  // secondary text: the lightest grey reaching 4.5:1 on every surface
 'red': [0.588, 0.174, 34.1],      // brand accent (stripes, figure lines, focus rings)
 'red-ink': [0.52, 0.17, 34.1],    // the accent as text (links): 4.5:1 on the cards and page
 'orange': [0.713, 0.151, 60.7]    // brand accent (stripes, figure rays)
};

/** Text and controls the page draws, as [text, background, minimum ratio]. */
export const CONTRASTS = [
 ...['paper-1', 'paper-2', 'paper-3'].flatMap(bg => [['ink-0', bg, 4.5], ['ink-muted', bg, 4.5]]),
 ['red-ink', 'paper-1', 4.5], ['red-ink', 'paper-2', 4.5],
 ['paper-1', 'ink-1', 4.5],             // light text on dark buttons
 ['red', 'paper-1', 3], ['red', 'paper-3', 3]   // focus ring: a non-text indicator, 3:1
];

// ---- OKLCH to sRGB (Björn Ottosson's OKLab)
const toSrgb = c => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
const toLinear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

export function oklchToHex([L, C, H]) {
 const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
 const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
 const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
 const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
 const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
  -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
  -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
 return '#' + rgb.map(c => Math.round(Math.min(1, Math.max(0, toSrgb(c))) * 255).toString(16).padStart(2, '0')).join('');
}

/** WCAG 2 contrast ratio of two hex colours. */
export function contrast(hexA, hexB) {
 const Y = hex => { const [r, g, b] = [1, 3, 5].map(i => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
 const [a, b] = [Y(hexA), Y(hexB)];
 return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export const HEX = Object.fromEntries(Object.entries(PALETTE).map(([name, lch]) => [name, oklchToHex(lch)]));

/** The block tools/palette.mjs writes into styles/tokens.css. */
export function paletteBlock() {
 const line = name => ` --${name}:${HEX[name]};  /* L ${PALETTE[name][0]} C ${PALETTE[name][1].toFixed(4)} H ${PALETTE[name][2]} */`;
 return ['/* palette:start (written by tools/palette.mjs: do not edit by hand) */', ...Object.keys(PALETTE).map(line), ' /* palette:end */'].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
 const tokens = new URL('../styles/tokens.css', import.meta.url);
 if (process.argv.includes('--write')) {
  const css = readFileSync(tokens, 'utf8');
  const next = css.replace(/\/\* palette:start[\s\S]*?palette:end \*\//, paletteBlock().trimStart());
  writeFileSync(tokens, next);
  console.log('styles/tokens.css: palette written');
 }
 for (const [name, hex] of Object.entries(HEX)) console.log(name.padEnd(10), hex, PALETTE[name].map(v => +v.toFixed(4)).join(' '));
 for (const [fg, bg, min] of CONTRASTS) console.log(`${fg} on ${bg}: ${contrast(HEX[fg], HEX[bg]).toFixed(2)} (needs ${min})`);
}
