/**
 * AcreLogic Service Worker — v7
 * Same-origin asset caching only (never Mapbox tiles or third-party APIs),
 * canonical '/' offline shell (avoids Cloudflare Pages /index.html -> / 308 redirect),
 * rejects redirected responses, uses event.waitUntil() for cache writes,
 * and automatically purges stale acrelogic-* caches.
 */
const CACHE_NAME = 'acrelogic-v7';
const SHELL_ASSETS = ['/', '/manifest.json', '/icon-192.png', '/icon-512.png'];
const API_HOSTNAMES = ['acrelogic-climate-worker.adair-clark.workers.dev'];
const EXCLUDED_PATHS = ['/pricing', '/success', '/api/', '/checkout', '/billing'];

function isCacheableSameOriginResponse(res) {
    return Boolean(res && res.ok && res.type === 'basic' && !res.redirected);
}

function cachePutSafe(event, request, res) {
    if (!isCacheableSameOriginResponse(res)) return;
    const clone = res.clone();
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(c => c.put(request, clone))
            .catch(() => {})
    );
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(SHELL_ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys.filter(k => k.startsWith('acrelogic-') && k !== CACHE_NAME).map(k => caches.delete(k))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);

    // Climate Worker API → network-first, offline JSON fallback (never cached)
    if (API_HOSTNAMES.some(h => url.hostname.includes(h))) {
        event.respondWith(
            fetch(request).catch(() =>
                new Response(JSON.stringify({ error: 'offline' }), {
                    status: 503,
                    headers: { 'Content-Type': 'application/json' },
                })
            )
        );
        return;
    }

    // Never intercept or cache cross-origin requests (Mapbox, ESRI, CDNs, fonts, etc.)
    if (url.origin !== self.location.origin) {
        return;
    }

    // Exclude billing/auth/personalized paths from caching
    if (EXCLUDED_PATHS.some(p => url.pathname.startsWith(p))) {
        return;
    }

    // Navigation → network-first, canonical '/' offline shell fallback
    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request)
                .then(res => {
                    if (url.pathname === '/') {
                        cachePutSafe(event, '/', res);
                    }
                    return res;
                })
                .catch(() => caches.match('/'))
        );
        return;
    }

    // Hashed immutable bundles & self-hosted fonts → cache-first (instant offline boot, zero icon flash)
    const isBundledFont = url.pathname.startsWith('/assets/assets/fonts/');
    if (url.pathname.startsWith('/_expo/static/') || isBundledFont) {
        // Expo appends platform and hash parameters to the already fingerprinted font filename.
        const cacheKey = isBundledFont ? url.pathname : request;
        event.respondWith(
            caches.match(cacheKey).then(cached => {
                if (cached) return cached;
                return fetch(request).then(res => {
                    cachePutSafe(event, cacheKey, res);
                    return res;
                });
            })
        );
        return;
    }

    // Other Expo/asset routes → network-first with cache fallback
    if (url.pathname.startsWith('/_expo/') || url.pathname.startsWith('/assets/')) {
        event.respondWith(
            fetch(request)
                .then(res => {
                    cachePutSafe(event, request, res);
                    return res;
                })
                .catch(() => caches.match(request))
        );
        return;
    }

    // Static same-origin shell & public assets → cache-first
    event.respondWith(
        caches.match(request).then(cached => {
            if (cached) return cached;
            return fetch(request).then(res => {
                cachePutSafe(event, request, res);
                return res;
            });
        })
    );
});
