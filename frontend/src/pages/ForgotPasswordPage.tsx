import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { AUTH_PATHS } from '../lib/authRedirect';
import { emailProblem } from '../lib/fieldProblem';
import { errorMessage } from '../lib/errorMessage';
import AuthCard from './landing/AuthCard';

/** /recuperar: pide el correo con el enlace para elegir una contraseña nueva. */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [wrong, setWrong] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = emailProblem(emailRef.current);
    setWrong(!!problem);
    setError(problem ?? '');
    if (problem) return emailRef.current?.focus();
    setLoading(true);
    try {
      await api.post('/auth/password-reset/request', { email: email.trim() });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err, 'No se ha podido enviar la petición.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCard title="Recupera tu contraseña">
      {sent ? (
        <div className="flex w-full flex-col gap-3" role="status">
          <p>
            Si hay una cuenta con ese email, te hemos enviado un enlace para elegir una contraseña
            nueva. Caduca en 30 minutos y solo sirve una vez.
          </p>
          <p className="fam-card__sub" style={{ margin: 0 }}>
            Si no llega, mira en el correo no deseado.
          </p>
          <p className="fam-card__switch">
            <Link className="fam-textlink" to={AUTH_PATHS.login}>
              Volver a iniciar sesión
            </Link>
          </p>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          aria-busy={loading}
          className="flex flex-col gap-3"
        >
          <p className="fam-card__sub" style={{ margin: 0 }}>
            Escribe el email de tu cuenta y te mandamos un enlace para elegir una contraseña nueva.
          </p>
          <label htmlFor="forgot-email" className="fam-label">
            Email
          </label>
          <input
            ref={emailRef}
            id="forgot-email"
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (!wrong) return;
              setWrong(false);
              setError('');
            }}
            required
            maxLength={255}
            aria-invalid={wrong}
            aria-describedby={error ? 'forgot-error' : undefined}
            className="fam-input"
          />
          {error && (
            <p role="alert" id="forgot-error" className="text-sm text-[var(--fam-danger)]">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="fam-btn fam-btn--ink fam-btn--block fam-btn--lg mt-1"
            disabled={loading}
          >
            {loading ? 'Enviando…' : 'Enviar enlace'}
          </button>
          <p className="fam-card__switch">
            <Link className="fam-textlink" to={AUTH_PATHS.login}>
              Volver a iniciar sesión
            </Link>
          </p>
        </form>
      )}
    </AuthCard>
  );
}
