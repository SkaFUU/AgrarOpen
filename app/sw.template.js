// Offline-Speicher von AgrarOpen (Service Worker). Wird beim Bauen erzeugt (vite.config.ts):
// Die Platzhalter unten werden durch die Liste aller Dateien des Builds und die Bauzeit ersetzt. Im Testserver (npm run dev) läuft er nicht.
const VERSION = '__VERSION__', FILES = __FILES__;
const APP = 'app-' + VERSION, TILES = 'tiles-v1', MAXTILES = 5000;
const INDEX = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('app-') && k !== APP) await caches.delete(k);
    await self.clients.claim();
  })());
});

let puts = 0;
async function trimTiles() {
  const c = await caches.open(TILES), keys = await c.keys();
  for (let i = 0; i < keys.length - MAXTILES; i++) await c.delete(keys[i]);   // älteste zuerst
}

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === location.origin) {
    // Seite: zuerst Netz (neue Version), ohne Netz die gespeicherte
    if (r.mode === 'navigate') {
      e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(APP).then(c => c.put(INDEX, cp)); return res; })
        .catch(() => caches.match(INDEX)));
      return;
    }
    // Programmdateien haben eindeutige Namen: zuerst Speicher
    e.respondWith(caches.match(r).then(m => m || fetch(r)));
    return;
  }
  // Luftbild-Kacheln: was einmal angesehen wurde, geht auch ohne Netz
  if (u.hostname === 'mapsneu.wien.gv.at') {
    e.respondWith(caches.open(TILES).then(async c => {
      const m = await c.match(r); if (m) return m;
      const res = await fetch(r);
      if (res.ok) { c.put(r, res.clone()); if (++puts % 200 === 0) trimTiles(); }
      return res;
    }));
  }
  // Wetter: die App merkt sich die letzte Abfrage selbst
});
