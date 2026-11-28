/* The room the screens sit in: one HDRI for the whole page (optics/env.js).
 *
 * Loaded in the background after the page starts; until then the screens show
 * the plain lamp glare. Every screen made before or after it arrives is given it. */

import {loadRoom} from '../optics/env.js';

const ROOM_URL = new URL('../optics/rooms/poly-haven-studio.json', import.meta.url);

let room = null;
const waiting = new Set();

/** Call fn(room) once the room is loaded (at once if it already is). Returns a cancel. */
export function withRoom(fn) {
 if (room) { fn(room); return () => {}; }
 waiting.add(fn);
 return () => waiting.delete(fn);
}

/** Start loading the room; failures leave the lamp glare in place. */
export function startRoom() {
 loadRoom(ROOM_URL).then(loaded => {
  room = loaded;
  for (const fn of waiting) fn(room);
  waiting.clear();
 }).catch(error => console.warn('The room for the reflections could not be loaded:', error));
}
