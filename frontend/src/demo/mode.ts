/**
 * Modo demo: la aplicación completa bajo /demo con datos ficticios en memoria.
 * No usa el backend ni toca la sesión real guardada en el navegador.
 */
export const DEMO = /^\/demo(\/|$)/.test(window.location.pathname);

/**
 * La demo incrustada en la portada (un iframe del mismo origen). Comparte el almacenamiento del
 * navegador con la página que la contiene.
 */
export const EMBED = DEMO && window.parent !== window;

/**
 * Salir de la demo a la aplicación real. Incrustada en el portfolio, la portada (/) no se deja
 * enmarcar desde otro dominio (frame-ancestors 'self'), así que se abre en una pestaña nueva y la
 * demo sigue en su sitio en vez de quedarse en «ha rechazado la conexión».
 */
export function leaveDemo() {
  if (EMBED) {
    window.open('/', '_blank', 'noopener');
    return;
  }
  window.location.href = '/';
}

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, String(value));
  }
}

// El tema, el color y los ajustes que se toquen en la demo se quedan en memoria: no cambian los reales.
if (DEMO) {
  Object.defineProperty(window, 'localStorage', { value: new MemoryStorage(), configurable: true });
  Object.defineProperty(window, 'sessionStorage', {
    value: new MemoryStorage(),
    configurable: true,
  });
}
if (EMBED) document.documentElement.classList.add('is-embed');

const encode = (value: object) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** JWT sin firma, solo para que la interfaz tenga un usuario que mostrar. */
export const DEMO_TOKEN = [
  encode({ alg: 'none', typ: 'JWT' }),
  encode({
    sub: 'demo',
    email: 'demo@loopdeck.example',
    name: 'Visitante demo',
    exp: Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600,
  }),
  'demo',
].join('.');
