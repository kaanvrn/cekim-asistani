/* Çevrimdışı çalışma: önce ağdan dener, internet yoksa son kaydedilen kopyayı açar.
   Dosya değiştiğinde SURUM'ü artır. */
const SURUM = 'cekim-v13';
const DOSYALAR = ['./', './index.html', './app.js', './araclar.js', './manifest.webmanifest', './icon-180.png', './icon-512.png', 'faz-gece.jpg', 'faz-mavi.jpg', 'faz-altin.jpg', 'faz-gunduz.jpg', 'konu-portre.jpg', 'konu-sokak.jpg', 'konu-manzara.jpg', 'konu-detay.jpg', 'font/geist-latin-wght-normal.woff2', 'font/geist-latin-ext-wght-normal.woff2'];

self.addEventListener('install', e => {
  /* cache:'reload' → sunucunun 10 dk önbelleğini atla, eski dosya yeni sürüme karışmasın */
  e.waitUntil(caches.open(SURUM).then(c => c.addAll(DOSYALAR.map(u => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== SURUM).map(x => caches.delete(x)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; /* hava ve arama doğrudan ağdan */
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }) /* her seferinde sunucuya sor; değişmediyse küçük 304 cevabı */
      .then(r => { const kopya = r.clone(); caches.open(SURUM).then(c => c.put(e.request, kopya)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
