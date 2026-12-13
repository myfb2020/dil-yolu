// sw.js dosyasını üretir: uygulamadaki tüm dosyaları internetsiz kullanım için önbelleğe alır.
// İçerik veya kod değiştiğinde çalıştır:  node tools/build-sw.mjs
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const include = ['index.html', 'manifest.webmanifest', 'css', 'js', 'icons', 'content'];
const files = [];
const walk = (rel) => {
  const abs = join(root, rel);
  if (statSync(abs).isDirectory()) readdirSync(abs).sort().forEach((f) => walk(join(rel, f)));
  else files.push(rel);
};
include.forEach(walk);
const hash = createHash('sha256');
files.forEach((f) => hash.update(f).update(readFileSync(join(root, f))));
const version = hash.digest('hex').slice(0, 10);
const list = ['./', ...files];

const sw = `// Bu dosya tools/build-sw.mjs ile üretilir — elle düzenleme.
const VERSION = 'dy-${version}';
const FILES = ${JSON.stringify(list, null, 1)};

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
`;
writeFileSync(join(root, 'sw.js'), sw);
console.log(`sw.js yazıldı: ${list.length} dosya, sürüm ${version}`);
