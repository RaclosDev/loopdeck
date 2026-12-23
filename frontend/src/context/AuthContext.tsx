import { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { googleLogout } from '@react-oauth/google';
import { jwtDecode, JwtPayload } from 'jwt-decode';
import { purgeDraftsExcept } from '../lib/cardDraft';
import { adoptAccount } from '../lib/offlineCache';
import { showSavedDecks } from '../lib/savedDecks';
import { TOKEN_KEY, endLocalSession, revokeRefreshCookie } from '../lib/session';
import { refreshAcrossTabs } from '../lib/refreshLock';
import { DEMO, DEMO_TOKEN, leaveDemo } from '../demo/mode';

// En el modo demo la sesión es ficticia y no se lee ni se escribe la del navegador.
const storedToken = () => (DEMO ? DEMO_TOKEN : localStorage.getItem(TOKEN_KEY));

/** Cuánto espera el refresco del arranque: una conexión colgada no debe durar para siempre. */
const REFRESH_TIMEOUT_MS = 15_000;
/** Un token al que le queda menos de esto se da por caducado. */
const EXPIRY_LEEWAY_MS = 10_000;

/**
 * Un refresco que no llegó a decidir nada: sin red, tiempo agotado, límite de peticiones o fallo del
 * servidor (408, 429 y 5xx).
 * No es lo mismo que un rechazo (401/403): en ese caso la sesión sí ha terminado.
 */
class RefreshUnavailable extends Error {}
const refreshUnavailable = (error: unknown) =>
  error instanceof RefreshUnavailable ||
  error instanceof TypeError ||
  (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError'));

const userFromToken = (jwtToken: string): User => {
  const decoded = jwtDecode<CustomJwtPayload>(jwtToken);
  return {
    id: decoded.sub || '',
    email: decoded.email || '',
    name: decoded.name || 'User',
    picture: decoded.picture || undefined,
  };
};

export interface CustomJwtPayload extends JwtPayload {
  email?: string;
  name?: string;
  picture?: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  picture?: string;
}

interface AuthContextType {
  token: string | null;
  user: User | null;
  isLoading: boolean;
  /** Sin sesión en este navegador, se está mirando si la cookie permite recuperarla. */
  recovering: boolean;
  login: (jwtToken: string) => void;
  logout: () => Promise<void>;
  updateToken: (newToken: string) => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(storedToken);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);
  const identity = useRef<string | undefined>(undefined);

  // Si la cuenta no es la misma que la última que usó este navegador, borra los datos de la
  // anterior (React Query y caché sin conexión). Devuelve cuando la caché ya está limpia.
  const synchronizeIdentity = async (jwtToken: string) => {
    const subject = jwtDecode<CustomJwtPayload>(jwtToken).sub;
    if (identity.current !== undefined && identity.current !== subject) queryClient.clear();
    identity.current = subject;
    // La demo comparte almacenamiento con la cuenta real: adoptarla borraría los repasos sin enviar.
    if (!DEMO) await adoptAccount(subject);
  };

  useEffect(() => {
    let isMounted = true;

    // La app se pinta sin esperar a la red: con la sesión que había, aunque haya caducado (las
    // peticiones esperan a que se renueve, ver api/client.ts), o con la portada si no había ninguna.
    const initializeAuth = async () => {
      const stored = storedToken();
      let known: User | null = null;
      let expired = true;
      if (stored) {
        try {
          const decoded = jwtDecode<CustomJwtPayload>(stored);
          await synchronizeIdentity(stored);
          known = userFromToken(stored);
          if (!DEMO && known.id) await showSavedDecks(queryClient, known.id);
          expired = !!decoded.exp && decoded.exp * 1000 < Date.now() + EXPIRY_LEEWAY_MS;
        } catch (err) {
          console.error('Token inválido', err);
        }
      }
      if (!isMounted) return;
      if (known) setUser(known);
      else setToken(null);
      setRecovering(!known);
      setIsLoading(false);
      if (!expired) return;

      try {
        // Refresco directo (sin los interceptores de Axios, para evitar carreras al montar) y
        // coordinado con las demás pestañas: el refresh token rota en cada uso. Sin token también se
        // intenta: la app instalada en el iPhone comparte la cookie con Safari, pero no el token.
        const renewed = await refreshAcrossTabs(stored, async () => {
          const res = await fetch('/api/auth/refresh', {
            method: 'POST',
            signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
          });
          if (res.status >= 500 || res.status === 408 || res.status === 429)
            throw new RefreshUnavailable('Refresh unavailable');
          if (!res.ok) throw new Error('Refresh failed');
          const data = await res.json();
          if (!data.token) throw new Error('No token in response');
          return data.token as string;
        });
        await synchronizeIdentity(renewed);
        setToken(renewed);
        setUser(userFromToken(renewed));
      } catch (error) {
        // Mientras tanto han entrado o salido: lo que diga esta renovación ya no cuenta.
        if (storedToken() !== stored) return;
        // Sin red (o con el servidor caído) la sesión no se pierde: se sigue con el token caducado y
        // los datos guardados, y la primera petición que llegue lo renovará.
        if (!known || !refreshUnavailable(error)) {
          // Sin sesión válida: fuera token, datos en memoria y caché sin conexión.
          queryClient.clear();
          identity.current = undefined;
          setToken(null);
          setUser(null);
          await endLocalSession();
        }
      } finally {
        setRecovering(false);
      }
    };

    initializeAuth();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const handleTokenUpdate = () => {
      const refreshed = localStorage.getItem(TOKEN_KEY);
      if (refreshed) {
        void synchronizeIdentity(refreshed);
        setToken(refreshed);
      }
    };
    window.addEventListener('loopdeck:token-updated', handleTokenUpdate);
    return () => window.removeEventListener('loopdeck:token-updated', handleTokenUpdate);
  }, []);

  // Otra pestaña ha cambiado la sesión (el evento `storage` solo llega a las demás pestañas). Lo
  // que se hiciera aquí caería en la cuenta nueva con el token nuevo, así que esta pestaña la sigue.
  useEffect(() => {
    if (DEMO) return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== TOKEN_KEY) return;
      const current = localStorage.getItem(TOKEN_KEY);
      if (!current) {
        identity.current = undefined;
        queryClient.clear();
        setToken(null);
        setUser(null);
        return;
      }
      let subject: string | undefined;
      try {
        subject = jwtDecode<CustomJwtPayload>(current).sub;
      } catch {
        return;
      }
      if (identity.current !== undefined && identity.current !== subject) {
        // Otra cuenta: lo que hay en pantalla es de la anterior, así que se vuelve al inicio.
        void synchronizeIdentity(current).then(() => {
          setToken(current);
          window.location.href = '/';
        });
        return;
      }
      void synchronizeIdentity(current);
      setToken(current);
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Sync token state for subsequent changes (e.g. login/logout)
  useEffect(() => {
    if (token && !isLoading) {
      try {
        const decoded = jwtDecode<CustomJwtPayload>(token);
        setUser({
          id: decoded.sub || '',
          email: decoded.email || '',
          name: decoded.name || 'User',
          picture: decoded.picture || undefined,
        });
      } catch {
        logout();
      }
    } else if (!token && !isLoading) {
      setUser(null);
    }
  }, [token, isLoading]);

  const login = (jwtToken: string) => {
    queryClient.clear();
    void synchronizeIdentity(jwtToken);
    localStorage.setItem(TOKEN_KEY, jwtToken);
    setToken(jwtToken);
  };

  // Lo local se borra primero y sin esperar a la red: si la navegación corta lo que sigue, la
  // sesión ya está cerrada en este navegador. Después se anula la cookie de refresco en el servidor.
  const logout = async () => {
    if (DEMO) {
      leaveDemo();
      return;
    }
    const cleared = endLocalSession(); // quita el token ya, de forma síncrona
    purgeDraftsExcept();
    identity.current = undefined;
    setToken(null);
    setUser(null);
    queryClient.clear();
    await cleared;
    try {
      googleLogout();
    } catch {
      // Local authentication is already cleared if the Google SDK is unavailable.
    }
    await revokeRefreshCookie();
  };

  const updateToken = (newToken: string) => {
    void synchronizeIdentity(newToken);
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
  };

  return (
    <AuthContext.Provider
      value={{ token, user, isLoading, recovering, login, logout, updateToken }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
