import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANDROID_PACKAGE,
  LATEST_ANDROID_VERSION,
  androidAppOutdated,
  androidAppVersion,
  isAndroidApp,
  rememberAndroidApp,
  reportAndroidAppVersion,
} from './androidApp';

function standalone(android = true) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    android ? 'Mozilla/5.0 (Linux; Android 14) Chrome/130' : 'Mozilla/5.0 (Windows NT 10.0)',
  );
  vi.stubGlobal(
    'matchMedia',
    (query: string) => ({ matches: query === '(display-mode: standalone)' }) as MediaQueryList,
  );
}

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('androidApp', () => {
  it('en la web normal no se marca como app de Android', () => {
    rememberAndroidApp();
    expect(isAndroidApp()).toBe(false);
  });

  it('la dirección de arranque de la app la marca para toda la visita', () => {
    window.history.replaceState(null, '', '/?app=android');
    rememberAndroidApp();
    window.history.replaceState(null, '', '/hub/bio');
    rememberAndroidApp();
    expect(isAndroidApp()).toBe(true);
  });

  it('el referrer de la app también la marca', () => {
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(`android-app://${ANDROID_PACKAGE}/`);
    rememberAndroidApp();
    expect(isAndroidApp()).toBe(true);
  });

  it('una ventana nueva de la app sigue siendo la app', () => {
    window.history.replaceState(null, '', '/?app=android');
    rememberAndroidApp();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/hub/bio');
    standalone();
    expect(isAndroidApp()).toBe(true);
  });

  it('una pestaña normal de Chrome no hereda la marca de la app', () => {
    window.history.replaceState(null, '', '/?app=android');
    rememberAndroidApp();
    sessionStorage.clear();
    expect(isAndroidApp()).toBe(false);
  });

  it('fuera de Android la marca guardada no cuenta', () => {
    localStorage.setItem('loopdeck:android-app', '1');
    standalone(false);
    expect(isAndroidApp()).toBe(false);
  });

  it('sin sessionStorage se comporta como la web', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    window.history.replaceState(null, '', '/?app=android');
    expect(() => rememberAndroidApp()).not.toThrow();
    expect(isAndroidApp()).toBe(false);
  });

  it('recuerda la versión de la app que manda en la URL y avisa si está atrasada', () => {
    window.history.replaceState(null, '', `/?app=android&version=${LATEST_ANDROID_VERSION}`);
    rememberAndroidApp();
    expect(androidAppVersion()).toBe(LATEST_ANDROID_VERSION);
    expect(androidAppOutdated()).toBe(false);
    expect(androidAppOutdated(LATEST_ANDROID_VERSION + 1)).toBe(true);
  });

  it('sin versión o fuera de la app no avisa', () => {
    window.history.replaceState(null, '', '/?app=android');
    rememberAndroidApp();
    expect(androidAppVersion()).toBeNull();
    expect(androidAppOutdated(LATEST_ANDROID_VERSION + 1)).toBe(false);

    // Una versión en la URL de la web normal no cuenta.
    sessionStorage.clear();
    localStorage.clear();
    window.history.replaceState(null, '', '/?version=1');
    rememberAndroidApp();
    expect(androidAppVersion()).toBeNull();
  });

  it('apunta en la cuenta la versión de la app una vez por visita', () => {
    window.history.replaceState(null, '', '/?app=android&version=12');
    rememberAndroidApp();
    const send = vi.fn().mockResolvedValue(undefined);

    reportAndroidAppVersion('7', send);
    reportAndroidAppVersion('7', send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(12);

    reportAndroidAppVersion('8', send);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('si no se ha podido apuntar, lo reintenta en la siguiente ocasión', async () => {
    window.history.replaceState(null, '', '/?app=android&version=12');
    rememberAndroidApp();
    const send = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockResolvedValue(undefined);

    reportAndroidAppVersion('7', send);
    await vi.waitFor(() =>
      expect(sessionStorage.getItem('loopdeck:android-app-version-enviada')).toBeNull(),
    );
    reportAndroidAppVersion('7', send);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('en la web o sin versión conocida no apunta nada', () => {
    const send = vi.fn();
    reportAndroidAppVersion('7', send);
    window.history.replaceState(null, '', '/?app=android');
    rememberAndroidApp();
    reportAndroidAppVersion('7', send);
    expect(send).not.toHaveBeenCalled();
  });
});
