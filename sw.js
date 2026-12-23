/*
 * Multiplica Aventura — plantilla del service worker.
 * `npm run build` (plugin de Vite) sustituye los marcadores __…__ y escribe
 * `dist/sw.js` con la lista exacta de assets con hash de esta build.
 *
 * Estrategias:
 * - Navegación / HTML: red primero (para no quedarse con HTML viejo) y caché como respaldo offline.
 * - Assets con hash (/assets/*): caché primero (son inmutables).
 * - Manifest, iconos y favicon: caché primero desde la precaché de la build.
 * - Voz (/voice/es/*.mp3 y manifest.json): caché bajo demanda; nunca se precargan 15 MB.
 */
const BUILD_ID = 'db4b4f5311';
const APP_VERSION = '1.0.0';
const SCOPE = '/multiplica-aventura/';
const PRECACHE = [
  "/multiplica-aventura/",
  "/multiplica-aventura/assets/index-BHDqXz0q.js",
  "/multiplica-aventura/assets/index-BjgqyYZs.css",
  "/multiplica-aventura/favicon.svg",
  "/multiplica-aventura/icons/apple-touch-icon.png",
  "/multiplica-aventura/icons/icon-192.png",
  "/multiplica-aventura/icons/icon-512.png",
  "/multiplica-aventura/icons/icon-maskable-192.png",
  "/multiplica-aventura/icons/icon-maskable-512.png",
  "/multiplica-aventura/index.html",
  "/multiplica-aventura/manifest.webmanifest"
];

const PRECACHE_CACHE = `ma-precache-${APP_VERSION}-${BUILD_ID}`;
const VOICE_CACHE = 'ma-voice-v1';
const VOICE_PREFIX = `${SCOPE}voice/es/`;
const ASSETS_PREFIX = `${SCOPE}assets/`;
const KEEP_CACHES = [PRECACHE_CACHE, VOICE_CACHE];

function isVoiceRequest(url) {
  if (!url.pathname.startsWith(VOICE_PREFIX)) return false;
  return url.pathname.endsWith('.mp3') || url.pathname.endsWith('/manifest.json');
}

function offlineResponse(status = 504) {
  return new Response('', { status, statusText: status === 504 ? 'Offline' : 'Sin conexión' });
}

async function fetchFresh(url) {
  const request = new Request(url, { cache: 'reload', credentials: 'same-origin' });
  const response = await fetch(request);
  if (!response || !response.ok) {
    throw new Error(`No se pudo precachear ${url} (${response ? response.status : 'sin respuesta'})`);
  }
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(PRECACHE_CACHE);
      // Descarga todo el shell con caché renovada antes de activar esta versión.
      const responses = await Promise.all(PRECACHE.map((url) => fetchFresh(url)));
      await Promise.all(PRECACHE.map((url, index) => cache.put(url, responses[index])));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.map((key) => {
          if (!key.startsWith('ma-')) return undefined;
          if (KEEP_CACHES.includes(key)) return undefined;
          return caches.delete(key);
        }),
      );
      await self.clients.claim();
    })(),
  );
});

async function handleNavigation(request) {
  const cache = await caches.open(PRECACHE_CACHE);
  try {
    // Red primero y sin caché HTTP: si hay una versión nueva, se sirve ya.
    const response = await fetch(request, { cache: 'no-store' });
    if (response && response.ok && response.type === 'basic') {
      const copy = response.clone();
      cache.put(`${SCOPE}index.html`, copy).catch(() => undefined);
      cache.put(SCOPE, response.clone()).catch(() => undefined);
      return response;
    }
    if (response && response.status < 500) return response;
    throw new Error(`HTTP ${response ? response.status : 'error'}`);
  } catch {
    const cached =
      (await cache.match(`${SCOPE}index.html`)) ||
      (await cache.match(SCOPE)) ||
      (await caches.match(`${SCOPE}index.html`));
    return cached || offlineResponse(503);
  }
}

async function handleVoice(request) {
  const cache = await caches.open(VOICE_CACHE);
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch {
    // Sin conexión y sin clip cacheado: la app cae a speechSynthesis.
    return offlineResponse(504);
  }
}

async function cacheFirst(request, runtimeCache) {
  const cache = await caches.open(PRECACHE_CACHE);
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok && runtimeCache) {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch {
    const fallback = await caches.match(request);
    return fallback || offlineResponse(504);
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(SCOPE)) return;

  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(handleNavigation(request));
    return;
  }
  if (isVoiceRequest(url)) {
    event.respondWith(handleVoice(request));
    return;
  }
  if (url.pathname.startsWith(ASSETS_PREFIX)) {
    event.respondWith(cacheFirst(request, true));
    return;
  }
  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(cacheFirst(request, false));
    return;
  }
  // Cualquier otra ruta del mismo ámbito: red y, si falla, caché si existe.
  event.respondWith(
    fetch(request).catch(async () => (await caches.match(request)) || offlineResponse(504)),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') void self.skipWaiting();
});
