// PolicyDesk offline shell. Bump VERSION on every release so clients get the update.
const VERSION = 'pd-v2.3.3';
// One cache per install location, so a second copy of the app on the same site (for example a preview) never clears this one.
const CACHE = VERSION + '|' + self.registration.scope;
const SHELL = ['./', 'index.html', 'install.html', 'css/app.css', 'js/config.js', 'js/main.js', 'js/store.js', 'js/local.js', 'js/drive.js', 'js/cloud.js', 'js/license.js', 'js/utils.js', 'js/autofill.js',
  'js/vendor/supabase.js', 'js/vendor/pdf.min.js', 'js/vendor/pdf.worker.min.js', 'js/claims.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && (k.endsWith('|' + self.registration.scope) || (k.startsWith('pd-') && !k.includes('|')))).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // cloud calls always go to the network
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put('index.html', cp)); return r; })
      .catch(() => caches.open(CACHE).then((c) => c.match('index.html'))));
    return;
  }
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
    return r;
  })));
});
