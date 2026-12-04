/* The page around the screen: the Info button (and Info's close button), the
 * LCD / CRT switch, the panel or phosphor buttons, and the card's title and subtitle.
 * It shows choices and reports them; main.js decides what they do. */

import {FAMILIES, screensIn} from './screens.js';


/**
 * @param {Object<string, HTMLElement>} el
 * @param {{onScreen:(id:string)=>void, onFamily:(family:string)=>void, onTab:(info:boolean)=>void}} on  (onTab: Info opened, true, or closed)
 */
export function createView(el, on) {

 // ---- Info ---------------------------------------------------------------------
 // The black Info button on the screen's card opens Info in place of the demo; the
 // matching close button in the same corner returns. Info has its own address (#info),
 // so the browser's or phone's Back button closes it too, and a link can open it.

 let infoShown = false, pushed = false;
 function setInfo(open) {
  if (open === infoShown) return;
  infoShown = open;
  el.demoView.hidden = open;
  el.infoView.hidden = !open;
  el.infoButton.setAttribute('aria-expanded', String(open));
  on.onTab(open);
  window.scrollTo(0, 0);
  (open ? el.infoClose : el.infoButton).focus({preventScroll: true});
 }
 const fromAddress = () => setInfo(location.hash === '#info');
 el.infoButton.addEventListener('click', () => { pushed = true; location.hash = 'info'; });
 el.infoClose.addEventListener('click', () => {
  // Opened here: step back, as the Back button would. Arrived at #info from a link: drop the hash.
  if (pushed) { pushed = false; history.back(); }
  else { history.replaceState(null, '', location.pathname + location.search); setInfo(false); }
 });
 window.addEventListener('hashchange', fromAddress);


 // ---- LCD / CRT --------------------------------------------------------------

 for (const button of el.familyButtons) button.addEventListener('click', () => on.onFamily(button.dataset.family));


 // ---- The chosen screen --------------------------------------------------------

 function show(screen) {
  const family = FAMILIES[screen.family];
  document.body.className = screen.family;
  for (const button of el.familyButtons) button.setAttribute('aria-pressed', String(button.dataset.family === screen.family));

  el.title.textContent = family.title;
  el.subtitle.replaceChildren(...screen.sub.flatMap((line, i) => i ? [document.createElement('br'), line] : [line]));

  el.profileLabel.textContent = family.picker;
  // One screen per family: no picker. It comes back when a family has more than one.
  el.profiles.parentElement.hidden = screensIn(screen.family).length < 2;
  el.profiles.replaceChildren(...screensIn(screen.family).map(other => {
   const button = Object.assign(document.createElement('button'), {type: 'button', textContent: other.short, title: other.label});
   button.setAttribute('aria-pressed', String(other.id === screen.id));
   button.addEventListener('click', () => on.onScreen(other.id));
   return button;
  }));
 }

 return Object.freeze({show,
  /** Open Info if the address asks for it (#info); call once the screen is shown. */
  followAddress: fromAddress});
}
