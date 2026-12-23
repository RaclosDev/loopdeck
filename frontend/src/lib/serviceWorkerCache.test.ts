import { beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (context: { request: Request; url: URL }) => Promise<Response>;
type Plugin = {
  handlerWillStart: (p: { state: object }) => Promise<void>;
  cacheWillUpdate: (p: { response: Response; state: object }) => Promise<Response | null>;
  cachedResponseWillBeUsed?: (p: {
    request: Request;
    cachedResponse?: Response;
  }) => Promise<Response | null>;
};
type Entry = {
  matcher: (context: object) => boolean;
  handler: Handler & { plugins?: Plugin[]; cacheName?: string; networkTimeoutSeconds?: number };
  method?: string;
};
const routes: Entry[] = [];

vi.mock('workbox-precaching', () => ({
  precacheAndRoute: vi.fn(),
  cleanupOutdatedCaches: vi.fn(),
  createHandlerBoundToURL: vi.fn(),
}));
vi.mock('workbox-routing', () => ({
  NavigationRoute: class {},
  registerRoute: (matcher: Entry['matcher'], handler: Entry['handler'], method?: string) =>
    routes.push({ matcher, handler, method }),
}));
vi.mock('workbox-strategies', () => {
  class Strategy {
    constructor(options: object) {
      Object.assign(this, options);
    }
  }
  return { NetworkFirst: Strategy, StaleWhileRevalidate: Strategy };
});
vi.mock('workbox-cacheable-response', () => ({ CacheableResponsePlugin: class {} }));
vi.mock('workbox-expiration', () => ({ ExpirationPlugin: class {} }));

const ORIGIN = 'https://loopdeck.test';
/** CacheStorage mínimo: nombre → (URL → texto). */
let stores: Map<string, Map<string, string>>;
const urlOf = (request: string | { url: string }) =>
  new URL(typeof request === 'string' ? request : request.url, ORIGIN).href;
const openCache = (name: string) => {
  if (!stores.has(name)) stores.set(name, new Map());
  const store = stores.get(name)!;
  return {
    keys: async () => [...store.keys()].map((url) => ({ url })),
    match: async (request: string | { url: string }) => {
      const body = store.get(urlOf(request));
      return body === undefined ? undefined : new Response(body);
    },
    put: async (request: string, response: Response) =>
      void store.set(urlOf(request), await response.text()),
    delete: async (request: { url: string }) => store.delete(request.url),
  };
};
const listeners = new Map<string, (event: object) => void>();
const skipWaiting = vi.fn().mockResolvedValue(undefined);
const claim = vi.fn().mockResolvedValue(undefined);
const fetchMock = vi.fn();
const registration: { active: object | null } = { active: null };

const fire = async (type: string, data?: object) => {
  let work: Promise<unknown> = Promise.resolve();
  listeners.get(type)!({ data, waitUntil: (promise: Promise<unknown>) => (work = promise) });
  await work;
};

async function load(manifest: object[] = []) {
  routes.length = 0;
  listeners.clear();
  vi.resetModules();
  vi.stubGlobal('__WB_MANIFEST', manifest);
  // @ts-expect-error public/sw.js es JavaScript sin tipos
  await import('../../public/sw.js');
}

beforeEach(async () => {
  stores = new Map();
  vi.clearAllMocks();
  registration.active = null;
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('addEventListener', (type: string, listener: (event: object) => void) =>
    listeners.set(type, listener),
  );
  vi.stubGlobal('location', { origin: ORIGIN });
  vi.stubGlobal('registration', registration);
  vi.stubGlobal('skipWaiting', skipWaiting);
  vi.stubGlobal('clients', { claim });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('caches', {
    keys: async () => [...stores.keys()],
    has: async (name: string) => stores.has(name),
    open: async (name: string) => openCache(name),
    delete: async (name: string) => stores.delete(name),
    match: async (request: string) => {
      for (const name of stores.keys()) {
        const found = await openCache(name).match(request);
        if (found) return found;
      }
      return undefined;
    },
  });
  await load();
});

const route = (path: string, method = 'GET', destination = '') => {
  const url = new URL(path, ORIGIN);
  const context = { url, request: { url: url.href, destination }, sameOrigin: true };
  const entry = routes.find(
    (item) =>
      (item.method ?? 'GET') === method &&
      typeof item.matcher === 'function' &&
      item.matcher(context),
  );
  return entry && { ...entry, run: () => entry.handler(context as never) };
};
const saved = () =>
  [...(stores.get('api-cache')?.keys() ?? [])].map((url) => new URL(url).pathname);
const fill = async () => {
  const cache = openCache('api-cache');
  for (const path of [
    '/api/decks',
    '/api/decks/stats',
    '/api/decks/d/notes',
    '/api/decks/d/notes/page',
  ])
    await cache.put(path, new Response('antiguo'));
};

describe('nothing old is taken as good after writing', () => {
  it('drops the whole copy before answering when a deck, note or template is written', async () => {
    for (const [method, path] of [
      ['POST', '/api/decks'],
      ['PUT', '/api/decks/d'],
      ['DELETE', '/api/notes/n'],
      ['POST', '/api/notes'],
      ['POST', '/api/decks/d/import'],
      ['POST', '/api/templates/import'],
    ]) {
      await fill();
      fetchMock.mockResolvedValue(new Response('{}'));
      await route(path, method)!.run();
      expect(saved(), `${method} ${path}`).toEqual([]);
    }
  });

  it('a review only drops what a review changes, so the notes stay available offline', async () => {
    await fill();
    fetchMock.mockResolvedValue(new Response('{}'));
    await route('/api/cards/c/review', 'POST')!.run();
    expect(saved()).toEqual(['/api/decks', '/api/decks/d/notes']);
  });

  it('drops every chunk of the study notes when the content changes, but not after a review', async () => {
    const chunks = [
      ['api-cache', '/api/decks/d/study-notes?offset=0'],
      ['api-cache-tramos', '/api/decks/d/study-notes?offset=200'],
    ];
    for (const [name, path] of chunks) {
      expect(route(path)!.handler.cacheName).toBe(name);
      await openCache(name).put(path, new Response('antiguo'));
    }
    expect(route('/api/decks/d/study-notes?offset=0&seed=x')).toBeUndefined();
    fetchMock.mockResolvedValue(new Response('{}'));
    await route('/api/cards/c/review', 'POST')!.run();
    expect(chunks.map(([name]) => stores.get(name)!.size)).toEqual([1, 1]);
    await route('/api/notes/n', 'PUT')!.run();
    expect(chunks.map(([name]) => stores.get(name)!.size)).toEqual([0, 0]);
  });

  it('keeps the copy when nothing was saved, so the app still works offline', async () => {
    await fill();
    const everything = saved();
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    for (const path of ['/api/notes', '/api/cards/c/review'])
      await expect(route(path, 'POST')!.run()).rejects.toThrow('Failed to fetch');
    for (const status of [401, 409, 503]) {
      fetchMock.mockResolvedValue(new Response('{}', { status }));
      expect((await route('/api/notes', 'POST')!.run()).status).toBe(status);
    }
    expect(saved()).toEqual(everything);
  });

  it('does not store a read that was already on its way when something was written', async () => {
    const plugin = route('/api/decks')!.handler.plugins![0];
    const before = {};
    await plugin.handlerWillStart({ state: before });
    fetchMock.mockResolvedValue(new Response('{}'));
    await route('/api/decks', 'POST')!.run();
    const after = {};
    await plugin.handlerWillStart({ state: after });
    const response = new Response('[]');
    expect(await plugin.cacheWillUpdate({ response, state: before })).toBeNull();
    expect(await plugin.cacheWillUpdate({ response, state: after })).toBe(response);
  });

  it('keeps nothing of a session that is being closed, not even what was on its way', async () => {
    await fill();
    const plugin = route('/api/decks')!.handler.plugins![0];
    const state = {};
    await plugin.handlerWillStart({ state });
    await fire('message', { type: 'FORGET_API' });
    expect(saved()).toEqual([]);
    expect(await plugin.cacheWillUpdate({ response: new Response('[]'), state })).toBeNull();
  });

  it('on a stuck network, uses the copy after a few seconds', () => {
    const seconds = route('/api/decks')!.handler.networkTimeoutSeconds;
    expect(seconds).toBeGreaterThan(0);
    expect(seconds).toBeLessThanOrEqual(10);
  });

  it('marks what it serves from the copy, and does not serve counts of another day', async () => {
    const serve = (path: string, age: number) =>
      route(path)!.handler.plugins!.find((p) => p.cachedResponseWillBeUsed)!
        .cachedResponseWillBeUsed!({
        request: new Request(new URL(path, ORIGIN)),
        cachedResponse: new Response('[1]', {
          headers: { date: new Date(Date.now() - age * 3_600_000).toUTCString() },
        }),
      });
    const served = await serve('/api/decks/stats', 0);
    expect(served!.headers.get('x-loopdeck-saved-copy')).toBe('1');
    expect(await served!.json()).toEqual([1]);
    expect(await serve('/api/decks/stats', 24)).toBeNull();
    expect(await serve('/api/decks/activity', 24)).toBeNull();
    expect(await serve('/api/decks', 24)).not.toBeNull();
    expect(await serve('/api/decks', 8 * 24)).toBeNull();
  });

  it('stays out of other writes: session, AI and documents', () => {
    for (const path of [
      '/api/auth/login',
      '/api/ai/chat',
      '/api/decks/d/document',
      '/api/study/prepare',
      '/api/client-errors',
    ])
      expect(route(path, 'POST'), path).toBeUndefined();
  });
});

describe('a new version waits for the page', () => {
  it('does not activate by itself, only when the page asks', async () => {
    registration.active = {};
    stores.set('loopdeck-waits-for-page', new Map());
    await fire('install');
    expect(skipWaiting).not.toHaveBeenCalled();
    await fire('message', { type: 'SKIP_WAITING' });
    expect(skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('replaces at once the old service worker, whose pages do not know how to ask', async () => {
    registration.active = {};
    await fire('install');
    expect(skipWaiting).toHaveBeenCalledTimes(1);
    await fire('activate');
    expect(claim).toHaveBeenCalled();
    skipWaiting.mockClear();
    await fire('install');
    expect(skipWaiting).not.toHaveBeenCalled();
  });

  it('keeps the chunks of the previous version for the tabs still on it', async () => {
    const precache = openCache('workbox-precache-v2-https://loopdeck.test/');
    await precache.put('/assets/Stats-old.js', new Response('viejo'));
    await precache.put('/assets/vendor-same.js', new Response('igual'));
    await precache.put('/index.html?__WB_REVISION__=1', new Response('html'));
    await load([{ url: 'assets/Stats-new.js' }, { url: 'assets/vendor-same.js' }]);
    await fire('install');
    // La precaché borra lo suyo al activarse.
    stores.delete('workbox-precache-v2-https://loopdeck.test/');
    await fire('activate');
    const kept = [...stores.keys()].filter((name) => name.startsWith('loopdeck-previous-'));
    expect(kept).toHaveLength(1);
    expect([...stores.get(kept[0])!.keys()]).toEqual([`${ORIGIN}/assets/Stats-old.js`]);

    const chunk = await route('/assets/Stats-old.js', 'GET', 'script')!.run();
    expect(await chunk.text()).toBe('viejo');
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValue(new Response('red'));
    const unknown = await route('/assets/Otro-abc.js', 'GET', 'script')!.run();
    expect(await unknown.text()).toBe('red');
  });

  it('forgets them after a few days, but always keeps the last version', async () => {
    const old = Date.now() - 10 * 24 * 60 * 60 * 1000;
    stores.set(`loopdeck-previous-${old}`, new Map());
    stores.set(`loopdeck-previous-${old + 1}`, new Map());
    await fire('install');
    expect([...stores.keys()]).toEqual([`loopdeck-previous-${old + 1}`]);
  });
});

describe('photos of other webs', () => {
  type PhotoPlugin = {
    requestWillFetch: (p: { request: object }) => Promise<{ url: string; mode?: string }>;
    fetchDidSucceed: (p: { request: object; response: Response }) => Promise<Response>;
    fetchDidFail: (p: { request: object; error: Error }) => Promise<void>;
  };
  const photos = () =>
    route('/foto.jpg', 'GET', 'image')!.handler.plugins![0] as unknown as PhotoPlugin;
  const asked = (url: string) => ({ url, destination: 'image', mode: 'no-cors' });

  it('are asked for in a way that lets them be kept, unless their web refuses', async () => {
    const plugin = photos();
    const mode = async (url: string) =>
      (await plugin.requestWillFetch({ request: asked(url) })).mode;
    expect(await mode('https://fotos.example/a.jpg')).toBe('cors');
    expect(await mode(`${ORIGIN}/propia.png`)).toBe('no-cors');
    const request = { url: 'https://fotos.example/a.jpg', mode: 'cors' };
    // Un 429 es pasajero; que no deje leerla, no.
    await expect(
      plugin.fetchDidSucceed({ request, response: new Response('', { status: 429 }) }),
    ).rejects.toThrow('429');
    await plugin.fetchDidFail({ request, error: new Error('Foto: 429') });
    expect(await mode('https://fotos.example/b.jpg')).toBe('cors');
    await plugin.fetchDidFail({ request, error: new TypeError('Failed to fetch') });
    expect(await mode('https://fotos.example/b.jpg')).toBe('no-cors');
    expect(await mode('https://otra.example/b.jpg')).toBe('cors');
  });
});
