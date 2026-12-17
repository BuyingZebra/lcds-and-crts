/* LCDs and CRTs offline worker. Owns only its own scope and its own caches.
 * Bump VERSION with every release (a test checks it matches the app), and list
 * every shipped file in ASSETS (a test checks that too). */
'use strict';

const VERSION = '0.64.0';
const CACHE_PREFIX = 'lcds-and-crts-';
const CACHE_NAME = CACHE_PREFIX + VERSION;

const ASSETS = Object.freeze([
 // ---- Page
 './',
 './index.html',
 './manifest.webmanifest',
 './icon.svg',
 './icon-192.png',
 './icon-512.png',
 './apple-touch-icon.png',
 // ---- Styles (cascade order)
 './styles/tokens.css',
 './styles/base.css',
 './styles/header.css',
 './styles/segmented.css',
 './styles/card.css',
 './styles/screen.css',
 './styles/controls.css',
 './styles/info.css',
 './styles/wide.css',
 // ---- Fonts (licences in fonts/)
 './fonts/DejaVuSansMono.woff',
 './fonts/DejaVuSansMono-Bold.woff',
 './fonts/Inter-Regular.woff',
 // ---- App
 './app/main.js',
 './app/density.js',
 './app/screens.js',
 './app/defaults.js',
 './app/stage.js',
 './app/controls.js',
 './app/info.js',
 './app/cells.js',
 './app/lens-mount.js',
 './app/view.js',
 './app/diagnostics.js',
 // ---- Engine
 './gpu/webgl.js',
 './gpu/glsl.js',
 './optics/room.js',
 './optics/scratches.js',
 './optics/aperture.js',
 './optics/lens.js',
 './vector/geometry.js',
 './vector/svg.js',
 './vector/draw.js',
 './screens/contract.js',
 // ---- The DMG-01 panel, shared by its screens
 './panels/dmg-01/model.js',
 './panels/dmg-01/glsl.js',
 './panels/dmg-01/definition.js',
 './panels/dmg-01/figures.js',
 // ---- Screens
 './screens/dmg-01-lcd/index.js',
 './screens/dmg-01-lcd/definition.js',
 './screens/dmg-01-lcd/shaders.js',
 './screens/dmg-01-lcd/renderer.js',
 './screens/dmg-01-cells/index.js',
 './screens/dmg-01-cells/model.js',
 './screens/dmg-01-cells/shaders.js',
 './screens/dmg-01-cells/renderer.js',
 './screens/crt/index.js',
 './screens/crt/model.js',
 './screens/crt/shaders.js',
 './screens/crt/renderer.js',
 './screens/crt/definition.js',
 // ---- Screen profiles
 './profiles/dmg-01-stn.json',
 './profiles/crt-5151-p39.json',
 './third_party/retro-display-lab/NOTICE',
 // ---- Content
 './content/scenes.js',
 './content/pokemon-battle.js',
 './content/mario-attract.js',
 './content/animate.js',
 './content/test-card.svg',
 './content/test-card-off-palette.svg',
 './content/test-star.svg',
 './content/rubber-hose.svg',
 './content/retro-robot.svg',
 './content/crystal-clear.svg'
]);

const SCOPE = new URL(self.registration.scope);


// ---- Install: cache one complete release ----
self.addEventListener('install', event => {
 event.waitUntil((async () => {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(ASSETS.map(asset => new Request(new URL(asset, SCOPE), {cache: 'reload'})));
  await self.skipWaiting();
 })());
});

// ---- Activate: drop older releases ----
self.addEventListener('activate', event => {
 event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
  await self.clients.claim();
 })());
});

// ---- Fetch: cache first, then the network; offline navigation gets the app ----
self.addEventListener('fetch', event => {
 const request = event.request;
 if (request.method !== 'GET') return;
 const url = new URL(request.url);
 if (url.origin !== SCOPE.origin) return;
 if (!url.pathname.startsWith(SCOPE.pathname)) return;
 event.respondWith((async () => {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(request, {ignoreSearch: true});
  if (hit) return hit;
  try {
   return await fetch(request);
  } catch (error) {
   if (request.mode === 'navigate') return (await cache.match(new URL('./', SCOPE))) || Response.error();
   return Response.error();
  }
 })());
});
