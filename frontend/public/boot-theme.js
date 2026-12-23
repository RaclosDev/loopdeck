// Pinta el fondo de papel antes de que cargue la app: es el tema por defecto, igual que la
// portada y la demo. Solo se queda oscuro si se eligió el tema oscuro en Ajustes, o el automático
// y el sistema está en oscuro. La misma regla que src/utils/theme.ts.
try {
  const choice = localStorage.getItem('loopdeck_theme');
  if (
    choice !== 'dark' &&
    !(choice === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  ) {
    document.documentElement.classList.add('boot-light');
  }
} catch {
  document.documentElement.classList.add('boot-light');
}

// Con sesión, o en la demo, los archivos de la app se piden ya: los apunta la compilación (vite-session-preload.ts).
try {
  const files = document.currentScript?.dataset.session;
  if (
    files &&
    (/^\/demo(\/|$)/.test(location.pathname) || localStorage.getItem('loopdeck_jwt_token'))
  ) {
    for (const href of files.split(' ')) {
      const link = document.createElement('link');
      link.rel = 'modulepreload';
      link.href = href;
      document.head.append(link);
    }
  }
} catch {
  // Sin almacenamiento no hay sesión guardada: la app los pedirá cuando le hagan falta.
}
