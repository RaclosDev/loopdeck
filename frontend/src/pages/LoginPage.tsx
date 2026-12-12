import AuthLayout from './landing/AuthLayout';

/** /login y /registro: el acceso único para entrar o crear la cuenta. */
export default function LoginPage({
  googleEnabled,
  overlay = false,
}: {
  googleEnabled: boolean;
  overlay?: boolean;
}) {
  return <AuthLayout googleEnabled={googleEnabled} overlay={overlay} />;
}
