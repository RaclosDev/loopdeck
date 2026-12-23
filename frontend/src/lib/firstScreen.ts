// Lo que se ve al entrar en la app. Va aparte de la portada, que no lo necesita: con sesión lo pide ya
// public/boot-theme.js, y si no, la pantalla de acceso mientras se rellena.
export const loadLayout = () => import('../components/Layout');
export const loadDashboard = () => import('../pages/Dashboard');
