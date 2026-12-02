/// <reference lib="webworker" />

// Bumped from v1: the v1 worker answered page navigations from cache, which
// broke Next.js client-side navigation (router.push fetched the target route's
// data and got a stale cached HTML document back, so the URL never changed).
// v2 never responds to navigations — Next.js owns page routing and prefetching.
// Bumped v2 → v3: v2 had precached the pre-rebrand favicon and manifest icons;
// the bump makes installed clients drop that cache and re-fetch the new brand.
const CACHE_NAME = '3boxes-jobs-v3';

const STATIC_ASSETS = [
  '/manifest.json',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/apple-touch-icon.png',
  '/favicon.ico',
];

// Immutable, content-hashed or versioned build output — safe to cache long-term.
const IMMUTABLE_PREFIXES = ['/_next/static/', '/_next/image'];
const ASSET_PATTERN = /\.(png|jpg|jpeg|svg|gif|webp|avif|ico|woff2?|ttf|eot|css|js)$/;

// Install: precache the shell assets only (never HTML pages).
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch(() => Promise.resolve());
    })
  );
  self.skipWaiting();
});

// Activate: remove every old cache (v1 held cached private pages).
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(cacheNames.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;
  if (!url.protocol.startsWith('http')) return;
  if (url.origin !== self.location.origin) return; // only same-origin

  // Page navigations (and Next.js RSC data requests) go straight to the
  // network: the router must see the real response or the URL will not change.
  if (request.mode === 'navigate' || request.headers.get('RSC') || request.headers.get('Next-Router-Prefetch')) {
    return;
  }

  // API calls: network-first; never cache authorized responses (private data).
  if (url.pathname.startsWith('/api/')) {
    if (request.headers.get('authorization')) return; // network only
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const cloned = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then(
            (cached) =>
              cached ||
              new Response(JSON.stringify({ error: 'Offline' }), {
                status: 503,
                headers: { 'Content-Type': 'application/json' },
              })
          )
        )
    );
    return;
  }

  // Static assets: cache-first (they are hashed/immutable).
  if (IMMUTABLE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix)) || ASSET_PATTERN.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok && response.type === 'basic') {
            const cloned = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
          }
          return response;
        });
      })
    );
    return;
  }

  // Everything else (HTML documents, RSC payloads, streams): network only.
});
