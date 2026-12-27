// Works offline: the app is fetched fresh when online, large libraries come from the cache.
// Raise VERSION when anything in vendor/ or fonts/ changes.
const VERSION = 'text-reader-2';
const FILES = `./ index.html css/style.css manifest.webmanifest icons/icon.svg icons/icon-192.png samples/moby-dick.txt legal.html
js/app.js js/engine.js js/page.js js/reader.js js/settings.js js/stage.js js/store.js js/ui.js
js/parse/epub.js js/parse/html.js js/parse/index.js js/parse/mobi.js js/parse/pdf.js js/parse/text.js js/parse/util.js
fonts/atkinson-latin.woff2 fonts/atkinson-latin-ext.woff2 fonts/literata-latin.woff2 fonts/literata-latin-ext.woff2 fonts/opendyslexic.woff2
vendor/jszip.min.js vendor/mammoth.browser.min.js vendor/foliate/mobi.js vendor/pdfjs/pdf.min.mjs vendor/pdfjs/pdf.worker.min.mjs`.split(/\s+/);

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('text-reader-') && k !== VERSION).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const fixed = /\/(vendor|fonts)\//.test(url.pathname);
  e.respondWith(caches.open(VERSION).then(async cache => {
    const cached = await cache.match(e.request, { ignoreSearch: true });
    if (fixed && cached) return cached;
    // Always check for a newer copy, so an update never mixes old and new files.
    const network = fetch(url, { cache: 'no-cache' }).then(fresh => {
      if (fresh.ok) cache.put(e.request, fresh.clone()).catch(() => {});
      return fresh;
    });
    if (!cached) return network;
    // On a connection too weak to answer, use the saved copy.
    const saved = new Promise(ok => setTimeout(ok, 4000, cached));
    return Promise.race([network.then(r => (r.ok ? r : cached), () => cached), saved]);
  }));
});
