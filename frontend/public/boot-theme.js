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
