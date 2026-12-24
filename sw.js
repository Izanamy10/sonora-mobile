'use strict';
// Service worker : met l'appli en cache pour qu'elle démarre sans connexion. Augmenter VERSION à chaque publication.
const VERSION = '1.5.0';
const CACHE = 'sonora-mobile-' + VERSION;
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'app.js', 'util.js', 'db.js', 'tags.js', 'zip.js', 'importer.js', 'repair.js', 'player.js', 'covers.js', 'icons.js', 'fx.js', 'lyrics.js', 'lrclib.js', 'skins.js', 'anim.js', 'boot.js', 'help.js', 'tour.js', 'skins.css', 'fonts.css', 'help.css',
  'fonts/CormorantGaramond-italic-400-600-latin-ext.woff2', 'fonts/CormorantGaramond-italic-400-600-latin.woff2', 'fonts/CormorantGaramond-normal-400-600-latin-ext.woff2', 'fonts/CormorantGaramond-normal-400-600-latin.woff2', 'fonts/DMSans-normal-400-700-latin-ext.woff2', 'fonts/DMSans-normal-400-700-latin.woff2', 'fonts/DelaGothicOne-jp.woff2', 'fonts/DelaGothicOne-normal-400-latin-ext.woff2', 'fonts/DelaGothicOne-normal-400-latin.woff2', 'fonts/Figtree-normal-400-700-latin-ext.woff2', 'fonts/Figtree-normal-400-700-latin.woff2', 'fonts/Fraunces-italic-400-900-latin-ext.woff2', 'fonts/Fraunces-italic-400-900-latin.woff2', 'fonts/Fraunces-normal-400-900-latin-ext.woff2', 'fonts/Fraunces-normal-400-900-latin.woff2', 'fonts/JetBrainsMono-normal-400-700-latin-ext.woff2', 'fonts/JetBrainsMono-normal-400-700-latin.woff2', 'fonts/Jost-normal-300-600-latin-ext.woff2', 'fonts/Jost-normal-300-600-latin.woff2', 'fonts/Oswald-normal-400-600-latin-ext.woff2', 'fonts/Oswald-normal-400-600-latin.woff2', 'fonts/Outfit-normal-300-700-latin-ext.woff2', 'fonts/Outfit-normal-300-700-latin.woff2', 'fonts/PermanentMarker-normal-400-latin.woff2', 'fonts/SpaceGrotesk-normal-400-700-latin-ext.woff2', 'fonts/SpaceGrotesk-normal-400-700-latin.woff2', 'fonts/YoungSerif-normal-400-latin-ext.woff2', 'fonts/YoungSerif-normal-400-latin.woff2', 'fonts/ZenMaruGothic-jp.woff2', 'fonts/ZenMaruGothic-normal-400-latin-ext.woff2', 'fonts/ZenMaruGothic-normal-400-latin.woff2', 'fonts/ZenMaruGothic-normal-500-latin-ext.woff2', 'fonts/ZenMaruGothic-normal-500-latin.woff2', 'fonts/ZenMaruGothic-normal-700-latin-ext.woff2', 'fonts/ZenMaruGothic-normal-700-latin.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/maskable-512.png',
  'sakura/tree.svg', 'sakura/sprig.svg', 'sakura/blossom.svg', 'sakura/play.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sonora-mobile-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(r, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(r).catch(() => (r.mode === 'navigate' ? caches.match('index.html') : Response.error()));
    })
  );
});
