import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { registerSW } from 'virtual:pwa-register';

// Tipografías servidas por la propia app (Inter variable: un archivo para todos los pesos).
import '@fontsource-variable/inter/wght.css';
import '@fontsource/anton/400.css';
import './tailwind.css';
import './index.css';
import './paper.css';
import './study-sheets.css';
import './ux-polish.css';
import './app-paper.css';
import './sidebar-rail.css';
import './app-clean.css';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { hideBootSplash } from './lib/bootSplash';
import { requestReload } from './lib/reloadGuard';

import { applyThemeColor } from './utils/colorHelper';
import { EMBED } from './demo/mode';
import { rememberAndroidApp } from './services/androidApp';
import { initAndroidGoogleSignIn } from './services/androidGoogleSignIn';
import { preventIOSFocusZoom } from './lib/iosNoFocusZoom';
import { keepFixedLayoutOnResume } from './lib/iosResumeLayout';
import { reportWebVitals } from './lib/webVitals';

// Al tocar un campo en el iPhone sale el teclado y ya está: sin el zoom de Safari.
preventIOSFocusZoom();
// Y al volver de segundo plano, la barra inferior sigue en su sitio.
keepFixedLayoutOnResume();

// App de Google Play: recordar que la web va dentro de ella y recoger, antes de pintar, lo que
// devuelva el selector de cuentas nativo (va en el fragmento de la URL).
rememberAndroidApp();
initAndroidGoogleSignIn();

// Initialize theme before rendering to avoid FOUC
const savedColor = localStorage.getItem('loopdeck_custom_color');
if (savedColor) {
  applyThemeColor(savedColor);
}

if ('serviceWorker' in navigator && !EMBED) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Recargar para estrenar la versión no debe tirar lo que se está escribiendo.
      requestReload(() => void updateSW(true));
    },
    onOfflineReady() {},
  });
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      retry: 1,
      staleTime: 120_000,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);

void hideBootSplash();

// Velocidad de carga real, solo en producción y fuera de la demo incrustada en otra página.
if (import.meta.env.PROD && !EMBED) reportWebVitals();
