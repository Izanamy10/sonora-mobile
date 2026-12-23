'use strict';
// Service worker : met l'appli en cache pour qu'elle démarre sans connexion. Augmenter VERSION à chaque publication.
const VERSION = '1.2.0';
const CACHE = 'sonora-mobile-' + VERSION;
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'app.js', 'util.js', 'db.js', 'tags.js', 'zip.js', 'importer.js', 'player.js', 'covers.js', 'icons.js', 'fx.js', 'lyrics.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/maskable-512.png',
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
