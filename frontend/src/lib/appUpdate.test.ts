import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { registerSW } = vi.hoisted(() => ({ registerSW: vi.fn() }));
vi.mock('virtual:pwa-register', () => ({ registerSW }));

interface Options {
  onNeedRefresh: () => void;
  onNeedReload: () => void;
}

const reload = vi.fn();
const postMessage = vi.fn();
const update = vi.fn().mockResolvedValue(undefined);
let container: EventTarget & { controller: object | null; getRegistration: () => Promise<unknown> };
let waiting: { postMessage: typeof postMessage } | null;
const realLocation = window.location;

const start = async (controller: object | null = {}) => {
  container.controller = controller;
  vi.resetModules();
  const module = await import('./appUpdate');
  module.startAppUpdates();
  return { ...module, options: registerSW.mock.lastCall![0] as Options };
};
const draft = (text: string) => {
  document.body.innerHTML = '<textarea></textarea>';
  document.querySelector('textarea')!.value = text;
};
const takesControl = () => container.dispatchEvent(new Event('controllerchange'));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  waiting = { postMessage };
  container = Object.assign(new EventTarget(), {
    controller: {} as object | null,
    getRegistration: async () => ({ waiting, update }),
  });
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
  Object.defineProperty(window, 'location', { value: { reload }, configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
  Reflect.deleteProperty(navigator, 'serviceWorker');
  Object.defineProperty(window, 'location', { value: realLocation, configurable: true });
});

it('lets the new version in at once when nothing is half done, and then reloads', async () => {
  const { options } = await start();
  options.onNeedRefresh();
  await vi.advanceTimersByTimeAsync(0);
  expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  expect(reload).not.toHaveBeenCalled();
  waiting = null;
  takesControl();
  await vi.advanceTimersByTimeAsync(0);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('neither activates nor reloads over something half written, and does it afterwards', async () => {
  const { options } = await start();
  draft('a medias');
  options.onNeedRefresh();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(postMessage).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
  draft('');
  await vi.advanceTimersByTimeAsync(5_000);
  expect(postMessage).toHaveBeenCalledTimes(1);
});

it('a tab with a draft is not stuck in the old version when another tab activated the new one', async () => {
  const { options } = await start();
  draft('a medias');
  options.onNeedRefresh();
  waiting = null;
  takesControl();
  options.onNeedReload();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(reload).not.toHaveBeenCalled();
  draft('');
  await vi.advanceTimersByTimeAsync(5_000);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('does not reload when the first service worker takes control', async () => {
  // Nada espera: el primero se activa solo.
  waiting = null;
  await start(null);
  takesControl();
  await vi.advanceTimersByTimeAsync(0);
  expect(postMessage).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
});

it('looks for the new version when the server changes, or just reloads without service worker', async () => {
  const { checkForUpdate } = await start();
  await checkForUpdate();
  expect(update).toHaveBeenCalledTimes(1);
  expect(reload).not.toHaveBeenCalled();
  container.getRegistration = async () => undefined;
  await checkForUpdate();
  await vi.advanceTimersByTimeAsync(0);
  expect(reload).toHaveBeenCalledTimes(1);
});
