// PolicyDesk offline shell. Bump VERSION on every release so clients get the update.
const VERSION = 'pd-v2.1.2';
const SHELL = ['./', 'index.html', 'install.html', 'css/app.css', 'js/config.js', 'js/main.js', 'js/store.js', 'js/local.js', 'js/drive.js', 'js/cloud.js', 'js/license.js', 'js/utils.js', 'js/autofill.js',
  'js/vendor/supabase.js', 'js/vendor/pdf.min.mjs', 'js/vendor/pdf.worker.min.mjs', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL))));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // cloud calls always go to the network
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(VERSION).then((c) => c.put('index.html', cp)); return r; })
      .catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok) { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, cp)); }
    return r;
  })));
});
