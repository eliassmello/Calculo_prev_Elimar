/* ===========================================================================
 * sw.js — Service Worker do PrevCalc (PWA offline).
 *
 * O app é um único index.html com TODAS as libs e fontes embutidas, então
 * basta cachear o shell. A API do BCB (atualização de índices) é cross-origin
 * e fica fora do cache: online ela atualiza, offline o app usa as tabelas
 * embutidas no próprio código.
 *
 * Para forçar atualização após publicar nova versão, troque CACHE_VERSION.
 * =========================================================================== */
const CACHE_VERSION = 'prevcalc-v1';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Cross-origin (ex.: API do BCB) → sempre rede; sem cache.
  if (url.origin !== self.location.origin) return;

  // Same-origin (shell do app) → cache-first com atualização em segundo plano.
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
