// Offline support: every file is cached on install and served from the cache.
// Stale-while-revalidate: a deployed update shows up on the next visit
// without bumping the cache name.
const CACHE = 'moton-v3';
const ASSETS = [
  './',
  'index.html',
  'doc.html',
  'docs/demo-poster.jpg',
  'styles.css',
  'manifest.webmanifest',
  'icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
  'fonts/amiri-arabic-400.woff2',
  'fonts/amiri-arabic-700.woff2',
  'data/moton.js',
  'data/shatibiyyah.js',
  'data/shatibiyyah-wafi.js',
  'data/tayyibah.js',
  'data/tayyibah-nazim.js',
  'data/durrah-idah.js',
  'data/durrah.js',
  'data/shatibiyyah-rumuz.js',
  'data/tayyibah-rumuz.js',
  'data/durrah-rumuz.js',
  'src/normalize.js',
  'src/corpus.js',
  'src/search.js',
  'src/mutashabih.js',
  'src/readers.js',
  'src/store.js',
  'src/motion.js',
  'src/pattern.js',
  'src/app.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(e.request, { ignoreSearch: true });
      const fresh = fetch(e.request)
        .then((res) => {
          if (res.ok) cache.put(e.request, res.clone());
          return res;
        })
        .catch(() => cached);
      if (cached) {
        e.waitUntil(fresh);
        return cached;
      }
      return fresh;
    })
  );
});
