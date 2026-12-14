// Mi gym · service worker: permite instalar la app y abrirla sin conexión.
// La página y sus archivos se piden primero a la red (para tener siempre la última versión)
// y, si no hay conexión, se sirven desde la copia guardada.
const CACHE = 'migym-v3';
const SHELL = ['./', './index.html', './config.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const CDN = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net\/npm\/@supabase\/)/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === self.location.origin) {
    e.respondWith(
      fetch(r)
        .then((res) => {
          if (res.ok) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(r, cp)); }
          return res;
        })
        .catch(() => caches.match(r, { ignoreSearch: true }).then((m) => m || caches.match('./index.html')))
    );
    return;
  }
  if (CDN.test(r.url)) {
    e.respondWith(
      caches.match(r).then((m) => m || fetch(r).then((res) => {
        if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(r, cp)); }
        return res;
      }))
    );
  }
  // El resto (Supabase, modelos de IA) va directo a la red; WebLLM guarda sus modelos por su cuenta.
});
