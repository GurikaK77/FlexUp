const CACHE_NAME = 'flexup-shell-v3.3.2-auth-complete';
const APP_SHELL = [
  './', './index.html', './styles.css', './script.js', './enhancements.js',
  './site.webmanifest', './favicon.svg', './icon-512.png',
  './premium-experience.css', './premium-experience.js'
];
const FIREBASE_SDKS = [
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-database-compat.js'
];

self.addEventListener('install', event => {
  event.waitUntil(Promise.all([
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)),
    caches.open(CACHE_NAME).then(cache => Promise.all(FIREBASE_SDKS.map(url => fetch(url, { mode: 'no-cors' }).then(response => { if (response.ok || response.type === 'opaque') return cache.put(url, response); }).catch(() => null))))
  ]));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('flexup-shell-') && key !== CACHE_NAME).map(key => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname.startsWith('/__/auth/')) return;

  if (FIREBASE_SDKS.includes(request.url)) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      return response;
    })));
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy));
      return response;
    }).catch(() => caches.match('./index.html')));
    return;
  }

  if (APP_SHELL.some(path => url.pathname.endsWith(path.replace('./', '/')) || url.pathname === path)) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      return response;
    })));
  }
});
