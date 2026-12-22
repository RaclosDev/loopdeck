import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { PublicRoutes, RedirectFromAuth } from './authRoutes';

vi.mock('../pages/LandingPage', async () => {
  const { useAuthLinkState } = await import('../pages/landing/authOverlay');
  return {
    default: function Landing() {
      return (
        <>
          <h1>Portada</h1>
          <Link to="/registro" state={useAuthLinkState()}>
            Empezar
          </Link>
        </>
      );
    },
  };
});
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ token: null, login: vi.fn() }) }));
vi.mock('../pages/LoginPage', () => ({
  default: ({ overlay }: { overlay?: boolean }) => <h2>{overlay ? 'Acceso encima' : 'Entrar'}</h2>,
}));
vi.mock('../pages/ForgotPasswordPage', () => ({ default: () => <h1>Recuperar</h1> }));
vi.mock('../pages/ResetPasswordPage', () => ({ default: () => <h1>Nueva contraseña</h1> }));
vi.mock('../pages/PrivacyPage', () => ({ default: () => <h1>Privacidad</h1> }));
vi.mock('../pages/TermsPage', () => ({ default: () => <h1>Condiciones</h1> }));

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <PublicRoutes googleEnabled={false} />
      <Where />
    </MemoryRouter>,
  );

describe('public routes', () => {
  it.each([
    ['/', 'Portada'],
    ['/login', 'Entrar'],
    ['/registro', 'Entrar'],
    ['/recuperar', 'Recuperar'],
    ['/reset-password?token=abc', 'Nueva contraseña'],
    ['/privacidad', 'Privacidad'],
    ['/condiciones', 'Condiciones'],
  ])('%s renders its own page', async (path, heading) => {
    renderAt(path);
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
  });

  it('la app de Google Play también abre la portada', () => {
    sessionStorage.setItem('loopdeck:android-app', '1');
    try {
      renderAt('/');
      expect(screen.getByRole('heading', { name: 'Portada' })).toBeInTheDocument();
    } finally {
      sessionStorage.clear();
    }
  });

  it('el acceso abierto desde la portada va encima, con la portada montada debajo', async () => {
    renderAt('/');
    fireEvent.click(screen.getByRole('link', { name: 'Empezar' }));
    expect(await screen.findByRole('heading', { name: 'Acceso encima' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Portada' })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/registro');
  });

  it('sends a private route to /login remembering where to go back', async () => {
    renderAt('/hub/7?tab=quiz');
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/login?next=%2Fhub%2F7%3Ftab%3Dquiz');
  });
});

it.each(['/hub', '/study/7', '/add', '/add/7', '/stats', '/browser', '/settings', '/templates'])(
  '%s asks to sign in',
  async (path) => {
    renderAt(path);
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument();
  },
);

it('an address that does not exist does not ask to sign in to go nowhere', () => {
  renderAt('/no-existe');
  expect(screen.getByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument();
  expect(screen.getByTestId('where')).toHaveTextContent('/no-existe');
});

describe('auth routes with a session', () => {
  const renderSignedIn = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<RedirectFromAuth />} />
          <Route path="/registro" element={<RedirectFromAuth />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );

  it('goes to the validated next route', () => {
    renderSignedIn('/login?next=%2Fstats');
    expect(screen.getByTestId('where')).toHaveTextContent('/stats');
  });

  it('ignores external next targets', () => {
    renderSignedIn('/registro?next=%2F%2Fevil.example');
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
  });
});
