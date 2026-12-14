// Service Worker: macht die App offline-fähig und startet sie schneller.
// Strategie für eigene Dateien: "Netz zuerst, sonst Cache" – online
// immer aktuell, offline die zuletzt geladene Version.
// Fremde APIs (Wetter, Messstationen) werden hier NICHT gecacht;
// das letzte Ergebnis merkt sich die App selbst (localStorage).

const CACHE = 'skifinder-v2';
const PRECACHE = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'config/resorts.json', 'config/weights.json',
  'src/ui/app.js', 'src/ui/views.js', 'src/ui/sheet.js', 'src/ui/spring.js', 'src/ui/gestures.js',
  'src/core/recommend.js', 'src/core/dates.js', 'src/core/weather.js', 'src/core/stations.js',
  'src/core/avalanche.js', 'src/core/scoring.js', 'src/core/trend.js', 'src/dev/demo-data.js',
  'assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))),
  );
});
