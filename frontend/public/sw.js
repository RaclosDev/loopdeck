import {
  precacheAndRoute,
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  API_CACHE_NAME,
  FORGET_API,
  SAVED_COPY_HEADER,
  SAVED_MAX_AGE_MS,
  STUDY_CACHE_NAME,
  offlineCacheFor,
  outdatedByWrite,
  stillUseful,
} from '../src/lib/offlineCache';

/** Fragmentos de versiones anteriores, para las pestañas que siguen abiertas en ellas. */
const PREVIOUS_PREFIX = 'loopdeck-previous-';
const PREVIOUS_KEEP_MS = 3 * 24 * 60 * 60 * 1000;
/** Su existencia dice que el service worker anterior ya sabía esperar a la página. */
const WAITS_FOR_PAGE = 'loopdeck-waits-for-page';

const manifest = self.__WB_MANIFEST;

cleanupOutdatedCaches();
precacheAndRoute(manifest);

// Toda navegación (la raíz con `?v=3` de la PWA instalada, /decks/…, /study/…) recibe el index.html
// precacheado: es una app de una sola página y sin esto no abre sin conexión. Se excluyen la API y
// los archivos con extensión (sitemap, robots, imágenes…), que no son pantallas de la app.
// También la demo: el portfolio la enmarca y solo la respuesta de /demo del servidor lo permite
// (frame-ancestors); el index.html guardado trae las cabeceras de /index.html, que lo prohíben,
// y en la segunda visita el marco se quedaba en «ha rechazado la conexión».
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api\//, /^\/demo(\/|$)/, /\/[^/?]+\.[^/]+$/],
  }),
);

/** Sube con cada escritura y al cerrar la sesión: lo que se pidió antes ya no se puede guardar. */
let writes = 0;

const onlyIfNothingWasWritten = {
  handlerWillStart: async ({ state }) => {
    state.writes = writes;
  },
  cacheWillUpdate: async ({ response, state }) => (state.writes === writes ? response : null),
};

/**
 * La app distingue lo guardado de lo recién llegado para no darlo por actual (ver src/lib/savedDecks.ts). Lo que
 * ya no vale no se sirve: sin copia, se sigue esperando a la red.
 */
const sayItIsSaved = {
  cachedResponseWillBeUsed: async ({ request, cachedResponse }) => {
    if (!cachedResponse || !stillUseful(new URL(request.url).pathname, cachedResponse)) return null;
    const { body, status, statusText } = cachedResponse;
    const headers = new Headers(cachedResponse.headers);
    headers.set(SAVED_COPY_HEADER, '1');
    return new Response(body, { status, statusText, headers });
  },
};

// API caching - Network First, solo para la lista blanca de offlineCache.ts (mazos y notas). La
// sesión (/api/auth), la exportación, los documentos, las passkeys, la IA y la cola de estudio
// nunca se guardan. La app borra esta caché al cerrar sesión, al ser expulsada o al cambiar de cuenta.
// Con mala cobertura la red puede tardar medio minuto en rendirse: a los 5 s se enseña lo guardado
// (si lo hay) y la respuesta de la red, cuando llegue, actualiza la copia para la próxima vez.
// Los tramos de notas que siguen al primero van en su propia caché, con hueco para unos 40 MB.
for (const [cacheName, maxEntries] of [
  [API_CACHE_NAME, 100],
  [STUDY_CACHE_NAME, 40],
])
  registerRoute(
    ({ url }) => offlineCacheFor(url) === cacheName,
    new NetworkFirst({
      cacheName,
      networkTimeoutSeconds: 5,
      plugins: [
        onlyIfNothingWasWritten,
        new CacheableResponsePlugin({
          statuses: [200],
        }),
        new ExpirationPlugin({
          maxEntries,
          maxAgeSeconds: SAVED_MAX_AGE_MS / 1000,
        }),
        sayItIsSaved, // Después de mirar la caducidad.
      ],
    }),
  );

async function forgetOutdated(pathname) {
  writes += 1;
  const outdated = outdatedByWrite(pathname);
  for (const name of [API_CACHE_NAME, STUDY_CACHE_NAME]) {
    const cache = await caches.open(name);
    const saved = await cache.keys();
    await Promise.all(
      saved
        .filter((request) => outdated.some((path) => path.test(new URL(request.url).pathname)))
        .map((request) => cache.delete(request)),
    );
  }
}

// Tras una escritura, la copia guardada es antigua: se borra antes de entregar la respuesta, para que
// la lectura que hace la app a continuación no reciba lo de antes. Si no se ha guardado nada (sin red o
// con un error) la copia se conserva: es lo único que permite seguir usando la app sin conexión. Si solo
// se perdió la respuesta, la siguiente lectura va igualmente primero a la red.
async function write({ request, url }) {
  writes += 1;
  const response = await fetch(request);
  if (response.ok) await forgetOutdated(url.pathname).catch(() => undefined);
  return response;
}
for (const method of ['POST', 'PUT', 'DELETE'])
  registerRoute(({ url }) => outdatedByWrite(url.pathname).length > 0, write, method);

// Un fragmento con hash que no está en la precaché es de una versión anterior: lo pide una pestaña
// que aún no se ha recargado. El servidor ya no lo tiene, así que sale de lo que se guardó.
registerRoute(
  ({ url, request, sameOrigin }) =>
    sameOrigin &&
    url.pathname.startsWith('/assets/') &&
    (request.destination === 'script' || request.destination === 'style'),
  async ({ request }) =>
    (await caches.match(request.url, { ignoreVary: true })) ?? (await fetch(request)),
);

/** Webs que no dejan leer sus fotos: no se les vuelve a preguntar mientras siga en marcha el service worker. */
const unreadable = new Set();

/**
 * Las fotos de otras webs se piden con CORS: sin él la respuesta es opaca, no se puede saber si es buena y no se
 * guardaría para verla sin conexión. Si la web no se deja, se pide como la pedía la página.
 */
const readablePhotos = {
  requestWillFetch: async ({ request }) => {
    const { origin } = new URL(request.url);
    return request.destination === 'image' &&
      origin !== self.location.origin &&
      !unreadable.has(origin)
      ? new Request(request.url, { mode: 'cors', credentials: 'omit' })
      : request;
  },
  fetchDidSucceed: async ({ request, response }) => {
    // Hay webs que rechazan lo que se pide con CORS y sirven lo demás.
    if (request.mode === 'cors' && !response.ok) throw new Error(`Foto: ${response.status}`);
    return response;
  },
  fetchDidFail: async ({ request, error }) => {
    if (request.mode === 'cors' && error instanceof TypeError && navigator.onLine)
      unreadable.add(new URL(request.url).origin);
  },
  handlerDidError: async ({ request }) => fetch(request).catch(() => undefined),
};

// Assets caching - Stale While Revalidate
registerRoute(
  ({ request }) =>
    request.destination === 'image' ||
    request.destination === 'script' ||
    request.destination === 'style' ||
    request.destination === 'font',
  new StaleWhileRevalidate({
    cacheName: 'assets-cache',
    plugins: [
      readablePhotos,
      new CacheableResponsePlugin({
        statuses: [200],
      }),
      new ExpirationPlugin({
        maxEntries: 600, // Con las fotos de los mazos guardados para repasar sin conexión.
        maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
      }),
    ],
  }),
);

/** Copia los fragmentos de la versión activa que esta ya no trae, antes de que la precaché los borre. */
async function keepPreviousAssets() {
  const names = await caches.keys();
  const current = new Set(
    manifest.map((entry) => new URL(entry.url ?? entry, self.location.origin).href),
  );
  const previous = names
    .filter((name) => name.startsWith(PREVIOUS_PREFIX))
    .sort(
      (a, b) => Number(b.slice(PREVIOUS_PREFIX.length)) - Number(a.slice(PREVIOUS_PREFIX.length)),
    );
  const expired = previous
    .slice(1)
    .filter((name) => Date.now() - Number(name.slice(PREVIOUS_PREFIX.length)) > PREVIOUS_KEEP_MS);
  await Promise.all(expired.map((name) => caches.delete(name)));

  const keep = `${PREVIOUS_PREFIX}${Date.now()}`;
  for (const name of names.filter((item) => item.includes('precache'))) {
    const precache = await caches.open(name);
    for (const request of await precache.keys()) {
      const { pathname, href } = new URL(request.url);
      if (!pathname.startsWith('/assets/') || current.has(href)) continue;
      const response = await precache.match(request);
      if (response) await (await caches.open(keep)).put(request.url, response);
    }
  }
}

// La versión nueva espera a que la página diga que no hay nada a medias (src/lib/appUpdate.ts). La
// excepción es el paso desde el service worker que se activaba solo: sus páginas no saben avisar y,
// si esta esperase, se quedarían en la versión antigua hasta cerrar todas las ventanas.
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await keepPreviousAssets().catch(() => undefined);
      if (self.registration.active && !(await caches.has(WAITS_FOR_PAGE))) await self.skipWaiting();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
  if (event.data?.type === FORGET_API) {
    writes += 1;
    event.waitUntil(
      Promise.all([API_CACHE_NAME, STUDY_CACHE_NAME].map((name) => caches.delete(name))),
    );
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await caches.open(WAITS_FOR_PAGE);
      const known = ['workbox', 'api-cache', 'assets-cache', PREVIOUS_PREFIX, WAITS_FOR_PAGE];
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => !known.some((part) => name.includes(part)))
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});
