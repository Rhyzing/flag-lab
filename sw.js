/* Offline: sofort aus dem Speicher starten, im Hintergrund die neue Fassung holen (gilt ab dem nächsten Start) */
const C = 'flaglab-2',
  FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'],
  HOME = new URL('./', self.location).pathname,
  OWN = /^(index\.html|manifest\.webmanifest|icon-\d+\.png|pdf(\.worker)?\.min\.js)?$/;
self.addEventListener('install', e =>
  e.waitUntil(
    caches
      .open(C)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' }))))
      .then(() => self.skipWaiting())
  )
);
self.addEventListener('activate', e =>
  e.waitUntil(
    caches
      .keys()
      .then(k => Promise.all(k.filter(n => n.startsWith('flaglab-') && n !== C).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  )
);
/* Nur die eigenen Dateien, und als Startseite nur die Startseite: Andere Adressen gehen unverändert ins Netz */
self.addEventListener('fetch', e => {
  const r = e.request,
    u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(HOME)) return;
  const f = u.pathname.slice(HOME.length);
  if (!OWN.test(f)) return;
  const key = f === '' || f === 'index.html' ? './' : HOME + f,
    net = fetch(u.href, { cache: 'no-cache' }).then(async a => {
      if (a.ok && !a.redirected) await (await caches.open(C)).put(key, a.clone());
      return a;
    });
  e.respondWith(
    caches
      .open(C)
      .then(c => c.match(key))
      .then(h => h || net)
  );
  e.waitUntil(net.catch(() => {}));
});
