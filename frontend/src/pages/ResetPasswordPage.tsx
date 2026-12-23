import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { AUTH_PATHS } from '../lib/authRedirect';
import { errorMessage } from '../lib/errorMessage';
import { MIN_PASSWORD_LENGTH, newPasswordProblem } from '../lib/newPassword';
import { endLocalSession } from '../lib/session';
import AuthCard from './landing/AuthCard';

/**
 * /reset-password?token=…: elige la contraseña nueva con el enlace del correo. El token se lee una
 * vez de la URL y se queda solo en memoria (estado del componente): la URL se limpia enseguida para
 * que no quede en el historial ni en la barra, y no se guarda en ningún almacenamiento.
 */
export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { token: session } = useAuth();
  const [token] = useState(() => params.get('token')?.trim() ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  /** La contraseña no sirve. */
  const [wrong, setWrong] = useState(false);
  /** El servidor ha rechazado el enlace: hace falta otro. Sin conexión, el mismo sigue valiendo. */
  const [refused, setRefused] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigate({ pathname: AUTH_PATHS.reset, search: '' }, { replace: true });
  }, [navigate]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setRefused(false);
    const problem = newPasswordProblem(password);
    setWrong(!!problem);
    if (problem) {
      setError(problem);
      passwordRef.current?.focus();
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/password-reset/confirm', { token, newPassword: password });
      setPassword('');
      if (session) {
        // El servidor ya ha cerrado todas las sesiones: la de este navegador se limpia y se vuelve
        // a /login con la página recargada (si no, la app cambiaría de rutas y perdería esta pantalla).
        await endLocalSession();
        window.location.href = AUTH_PATHS.login;
        return;
      }
      setDone(true);
    } catch (err) {
      setRefused(isAxiosError(err) && err.response?.status === 400);
      setError(errorMessage(err, 'No se ha podido cambiar la contraseña.'));
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <AuthCard title="Contraseña cambiada">
        <div className="flex w-full flex-col gap-3" role="status">
          <p>
            Ya puedes entrar con la contraseña nueva. Por seguridad, se han cerrado las sesiones que
            hubiera abiertas y se han quitado las llaves de acceso: puedes volver a añadir la tuya
            en Ajustes.
          </p>
          <Link className="fam-btn fam-btn--ink fam-btn--block fam-btn--lg" to={AUTH_PATHS.login}>
            Iniciar sesión
          </Link>
        </div>
      </AuthCard>
    );
  }

  if (!token) {
    return (
      <AuthCard title="Enlace no válido">
        <div className="flex w-full flex-col gap-3">
          <p role="alert">
            Falta la clave del enlace. Si has recargado la página, vuelve a abrirlo desde el correo;
            si no, pide uno nuevo.
          </p>
          <Link className="fam-btn fam-btn--ink fam-btn--block fam-btn--lg" to={AUTH_PATHS.forgot}>
            Pedir un enlace nuevo
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Elige tu contraseña">
      <form onSubmit={handleSubmit} noValidate aria-busy={loading} className="flex flex-col gap-3">
        <label htmlFor="reset-password" className="fam-label">
          Contraseña nueva
        </label>
        <div className="fam-password">
          <input
            ref={passwordRef}
            id="reset-password"
            type={showPassword ? 'text' : 'password'}
            name="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={100}
            aria-invalid={wrong}
            aria-describedby={wrong ? 'reset-error' : 'reset-hint'}
            className="fam-input"
          />
          <button
            type="button"
            className="fam-password__toggle"
            aria-pressed={showPassword}
            aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            onClick={() => setShowPassword((shown) => !shown)}
          >
            {showPassword ? (
              <EyeOff size={16} aria-hidden="true" />
            ) : (
              <Eye size={16} aria-hidden="true" />
            )}
            {showPassword ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>
        {!wrong && (
          <p id="reset-hint" className="fam-card__sub" style={{ margin: 0 }}>
            Mínimo {MIN_PASSWORD_LENGTH} caracteres.
          </p>
        )}
        {error && (
          <p role="alert" id="reset-error" className="text-sm text-[var(--fam-danger)]">
            {error}{' '}
            {refused && (
              <Link className="fam-textlink fam-textlink--sm" to={AUTH_PATHS.forgot}>
                Pedir un enlace nuevo
              </Link>
            )}
          </p>
        )}
        <button
          type="submit"
          className="fam-btn fam-btn--ink fam-btn--block fam-btn--lg mt-1"
          disabled={loading}
        >
          {loading ? 'Guardando…' : 'Cambiar contraseña'}
        </button>
      </form>
    </AuthCard>
  );
}
