import { useEffect } from 'react';
import { loadDashboard, loadLayout } from '../lib/firstScreen';
import AuthLayout from './landing/AuthLayout';

/** /login y /registro: el acceso único para entrar o crear la cuenta. */
export default function LoginPage({
  googleEnabled,
  overlay = false,
}: {
  googleEnabled: boolean;
  overlay?: boolean;
}) {
  // Mientras se escribe la contraseña llega lo que se verá al entrar. Si falla, se pide otra vez entonces.
  useEffect(() => {
    void Promise.allSettled([loadLayout(), loadDashboard()]);
  }, []);
  return <AuthLayout googleEnabled={googleEnabled} overlay={overlay} />;
}
