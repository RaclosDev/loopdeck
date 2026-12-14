import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GoogleLogin, GoogleOAuthProvider, type CredentialResponse } from '@react-oauth/google';
import { useGoogleClientId } from '../context/GoogleClientIdContext';
import {
  nativeGoogleSignInAvailable,
  onNativeGoogleResult,
  startNativeGoogleSignIn,
  takeNativeGoogleResult,
} from '../services/androidGoogleSignIn';

/** Google no pinta su botón a más de 400 px. */
const GOOGLE_MAX_WIDTH = 400;
/** Si el selector nativo no llega a abrirse, el botón vuelve a estar disponible. */
const NATIVE_OPENING_MS = 4000;

/**
 * El botón «Continuar con Google» de Google, incrustado al ancho de la tarjeta como en PorrApp y
 * Ascension: un solo clic abre la cuenta, sin diálogo intermedio.
 *
 * En la app de Google Play abre en su lugar el selector de cuentas nativo de Android
 * (`services/androidGoogleSignIn`). Si ese selector falla en el móvil, se pasa al botón de la web.
 */
export default function GoogleSignInButton({
  onCredential,
}: {
  onCredential: (credential: string) => Promise<void>;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  // El script de Google se descarga al montar este botón, no en cada página pública.
  const clientId = useGoogleClientId();
  const [width, setWidth] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [nativeGoogle, setNativeGoogle] = useState(nativeGoogleSignInAvailable);

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = () => setWidth(Math.floor(row.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  const handleSuccess = async ({ credential }: CredentialResponse) => {
    if (!credential) {
      setError('Google no ha devuelto ninguna credencial.');
      return;
    }
    setError('');
    setPending(true);
    try {
      await onCredential(credential);
    } catch {
      setError('No se ha podido iniciar sesión con Google. Inténtalo de nuevo.');
    } finally {
      setPending(false);
    }
  };

  // Lo que devuelve el selector nativo entra como el token del botón de la web.
  const handleSuccessRef = useRef(handleSuccess);
  useEffect(() => {
    handleSuccessRef.current = handleSuccess;
  });
  useEffect(() => {
    const consume = () => {
      const result = takeNativeGoogleResult();
      if (!result) return;
      if ('credential' in result) {
        void handleSuccessRef.current({ credential: result.credential });
      } else if (result.error === 'unexpected') {
        setError('No se ha podido comprobar el acceso con Google. Vuelve a intentarlo.');
      } else {
        setNativeGoogle(false);
        setError(
          result.error === 'unavailable'
            ? 'El selector de cuentas de Google no está disponible en este móvil. Prueba otra vez.'
            : 'No se ha podido entrar con Google. Vuelve a intentarlo.',
        );
      }
    };
    consume();
    return onNativeGoogleResult(consume);
  }, []);

  const googleWidth = Math.min(GOOGLE_MAX_WIDTH, width);

  return (
    <div ref={rowRef} className="fam-access__google" aria-busy={pending}>
      {nativeGoogle ? (
        <NativeGoogleButton disabled={pending} onStart={() => setError('')} />
      ) : (
        <div className="fam-google">
          {/* Nuestra cara (la de los botones del acceso); el botón de Google va encima, casi
            transparente, y es el que recibe el clic. */}
          <span className="fam-access__btn fam-google__face" aria-hidden="true">
            <GoogleLogo />
            Continuar con Google
          </span>
          <div className="fam-google__hit">
            {(() => {
              const button = (
                <GoogleLogin
                  onSuccess={handleSuccess}
                  onError={() =>
                    setError('Inicio de sesión cancelado o fallido. Puedes volver a intentarlo.')
                  }
                  theme="outline"
                  size="large"
                  shape="rectangular"
                  text="continue_with"
                  width={googleWidth > 0 ? String(googleWidth) : undefined}
                  // FedCM: «Continuar como…» con nombre y foto aunque el navegador bloquee cookies de terceros.
                  use_fedcm_for_button
                />
              );
              return clientId ? (
                <GoogleOAuthProvider clientId={clientId}>{button}</GoogleOAuthProvider>
              ) : (
                button
              );
            })()}
          </div>
        </div>
      )}
      {pending && (
        <p role="status" className="fam-access__google-status">
          Iniciando sesión…
        </p>
      )}
      {error && (
        <p role="alert" className="fam-access__error">
          {error}
        </p>
      )}
    </div>
  );
}

/** «Continuar con Google» que abre el selector de cuentas nativo de Android. */
function NativeGoogleButton({ disabled, onStart }: { disabled: boolean; onStart: () => void }) {
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    if (!opening) return;
    const timer = window.setTimeout(() => setOpening(false), NATIVE_OPENING_MS);
    return () => window.clearTimeout(timer);
  }, [opening]);

  return (
    <button
      type="button"
      className="fam-access__btn"
      disabled={disabled || opening}
      onClick={() => {
        onStart();
        setOpening(true);
        startNativeGoogleSignIn();
      }}
    >
      <GoogleLogo />
      Continuar con Google
    </button>
  );
}

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
