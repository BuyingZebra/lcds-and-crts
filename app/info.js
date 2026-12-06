/* The Info tab: what the screen is, how the original panel looked, and where
 * every number comes from. */

import {kindOf} from './screens.js';
import {createCellView} from './cells.js';


/** @param {Object<string, HTMLElement>} el  title (the Info card's subtitle), driveNote, cells, cellCanvas, cellNote, figures, facts, status */
export function createInfo(el) {
 let cellView = null, cellProfile = null, wantCells = false, open = false;

 /** The original panel, for screens that have one: made once, run only while the tab is open. */
 function showCells(def, profile) {
  wantCells = Boolean(def.cells);
  el.cells.hidden = !wantCells;
  if (!wantCells) { cellView?.stop(); return; }
  if (!cellView || cellProfile !== profile) {
   cellView?.dispose();
   // A fresh canvas: a canvas keeps the GPU context it was first given.
   const fresh = el.cellCanvas.cloneNode(false);
   el.cellCanvas.replaceWith(fresh);
   el.cellCanvas = fresh;
   try {
    cellView = createCellView(fresh, profile);
    cellProfile = profile;
   } catch (error) {
    cellView = null;
    el.cellNote.textContent = 'The original panel cannot be shown here: ' + error.message;
    return;
   }
  }
  const g = cellView.renderer.geometry, P = profile;
  el.cellNote.textContent = 'The same panel as the DMG-01 had it: ' + g.cols + ' × ' + g.rows + ' cells, '
   + (g.pitchMm[0] * 1000).toFixed(0) + ' × ' + (g.pitchMm[1] * 1000).toFixed(0) + ' µm apart, each an aperture '
   + Math.round(g.fill * 100) + '% of the pitch across (derived from an idealised drawing), with unpowered gaps between them. '
   + 'Same crystal, colours, response and optics as the screen above, under the default settings; no controls. '
   + 'A scrolling Super Mario Land 2 attract loop drives the cells with original introductory-level terrain, Mario graphics and movement tables. The scene is composed for this demonstration using original terrain, blocks, coins, character and enemy tiles, and the original status bar. Movement is scripted using original walking rules.';
  if (open) cellView.start();
 }

 /** Fill the tab for a screen. */
 function show(screen, profile, renderer) {
  const def = kindOf(screen).definition;
  // The card's head matches the screen card's: a big title (Info) and two small lines.
  el.title.replaceChildren(screen.label, document.createElement('br'), 'How it works');
  el.driveNote.textContent = def.driveNote(profile);
  showCells(def, profile);
  // Figures, where the screen has them: markup built from the profile's numbers (no outside content).
  el.figures.replaceChildren(...(def.figures?.(profile, renderer) ?? []).map(f => {
   const fig = document.createElement('figure');
   fig.className = 'fig';
   fig.append(Object.assign(document.createElement('h3'), {textContent: f.title}));
   const art = document.createElement('div');
   art.className = 'fig-art';
   art.innerHTML = f.svg;
   // One figure unit to one page pixel, so figure text keeps the page's sizes (styles/info.css).
   const svg = art.querySelector('svg');
   if (svg?.viewBox.baseVal.width) svg.setAttribute('width', svg.viewBox.baseVal.width);
   fig.append(art, Object.assign(document.createElement('figcaption'), {textContent: f.caption}));
   return fig;
  }));
  el.figures.hidden = !el.figures.children.length;
  el.facts.replaceChildren(...def.facts(profile, renderer).flatMap(([label, value]) => [
   Object.assign(document.createElement('dt'), {textContent: label}),
   Object.assign(document.createElement('dd'), {textContent: value})
  ]));
 }

 /** One line on the renderer: speed, size and formats. */
 function status(screen, renderer) {
  const i = renderer.info();
  el.status.textContent = i.fps + ' fps · ' + i.width + '×' + i.height + ' px · ' + i.pxPerMm.toFixed(1) + ' px/mm · '
   + i.stateFormat + ' state · ' + screen.kind + ' renderer ' + i.version;
 }

 window.addEventListener('resize', () => { if (open) cellView?.fit(); });

 return Object.freeze({
  show, status,
  /** The tab is showing: run the cell screen, if this screen has one. */
  open() { open = true; if (wantCells) cellView?.start(); },
  /** The tab is hidden: stop the cell screen. */
  close() { open = false; cellView?.stop(); },
  get cellView() { return cellView; }
 });
}
