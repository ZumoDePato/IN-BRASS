const CACHE = 'inbrass-v29'; self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(async c => { const rangos = ['madera', 'bronce', 'plata', 'oro', 'platino', 'diamante', 'cromatico'].flatMap(k => ['./img/rk/card-' + k + '.webp', './img/rk/emb-' + k + '.webp']); const sonidos = await fetch('./ingroup/samples/samples.json').then(r => r.json()).then(m => Object.entries(m).flatMap(([d, filas]) => filas.map(f => './ingroup/samples/' + d + '/' + f.m + '.mp3'))).catch(() => []); const sdk = ['app', 'auth', 'firestore'].map(n => 'https://www.gstatic.com/firebasejs/10.12.2/firebase-' + n + '.js'); await Promise.allSettled([...rangos, ...sonidos, ...sdk].map(u => c.add(new Request(u, { cache: 'reload' })))); })));
const CORE = ['./', './index.html', './manifest.webmanifest', './favicon.png', './apple-touch-icon.png', './icon-192.png', './icon-512.png', './icon-maskable.png', './logo.png', './cuenta.js', './firebase-config.js', './ingroup-app.js', './ingroup/index.html', './ingroup/corales.js', './ingroup/partitura.js', './ingroup/samples/samples.json', './ingroup/fonts/Leland-ingroup.woff', './ingroup/fonts/Edwin-Roman.woff', './ingroup/fonts/Edwin-Bold.woff', './ingroup/fonts/Edwin-Italic.woff'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // SDK de Firebase (cuentas y ranking): se guarda para que la app abra también sin conexión
  if ((url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(caches.match(event.request).then(c => c || fetch(event.request).then(r => { if (r && (r.ok || r.type === 'opaque')) { const cp = r.clone(); caches.open(CACHE).then(k => k.put(event.request, cp)); } return r; })));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    // cada página (BRASSO o Ingroup) se guarda con su propia ruta, sin la parte ?embed=1
    const key = url.origin + url.pathname.replace(/\/$/, '/index.html');
    // no-cache: pregunta siempre al servidor si hay versión nueva (si no, el navegador puede servir una vieja hasta 10 min)
    event.respondWith(fetch(event.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(response => {
      if (response && response.ok) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(key, copy)); }
      return response;
    }).catch(() => caches.match(key).then(r => r || caches.match('./index.html'))));
    return;
  }
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(event.request, copy));
    }
    return response;
  }).catch(() => caches.match('./index.html'))));
});
