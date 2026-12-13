// Bu dosya tools/build-sw.mjs ile üretilir — elle düzenleme.
const VERSION = 'dy-ae45c1c7ad';
const FILES = [
 "./",
 "index.html",
 "manifest.webmanifest",
 "css/app.css",
 "js/app.js",
 "js/content.js",
 "js/ctx.js",
 "js/dates.js",
 "js/game.js",
 "js/scoring.js",
 "js/speech.js",
 "js/srs.js",
 "js/steps.js",
 "js/store.js",
 "js/ui.js",
 "icons/apple-touch-icon.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "content/de/course.json",
 "content/de/units/a1-u01.json",
 "content/en/course.json",
 "content/en/units/a1-u01.json",
 "content/en/units/a1-u02.json",
 "content/en/units/a1-u03.json",
 "content/en/units/a1-u04.json",
 "content/en/units/a1-u05.json",
 "content/en/units/a2-u01.json",
 "content/en/units/a2-u02.json",
 "content/en/units/a2-u03.json",
 "content/en/units/a2-u04.json",
 "content/en/units/a2-u05.json",
 "content/fr/course.json",
 "content/it/course.json",
 "content/languages.json"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Önce önbellek (hızlı ve internetsiz), arkada güncelle.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      const net = fetch(e.request).then((res) => {
        if (res.ok) cache.put(e.request, res.clone());
        return res;
      }).catch(() => hit);
      return hit || net;
    }),
  );
});
