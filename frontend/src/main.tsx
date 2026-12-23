import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';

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
import './screens.css';
import './large-text.css';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { hideBootSplash } from './lib/bootSplash';
import { startAppUpdates } from './lib/appUpdate';
import { startErrorReporting } from './lib/clientErrors';
import { createQueryClient } from './lib/queryClient';

import { applyThemeColor } from './utils/colorHelper';
import { followSystemTheme } from './utils/theme';
import { EMBED } from './demo/mode';
import { rememberAndroidApp } from './services/androidApp';
import { initAndroidGoogleSignIn } from './services/androidGoogleSignIn';
import { preventIOSFocusZoom } from './lib/iosNoFocusZoom';
import { keepFixedLayoutOnResume } from './lib/iosResumeLayout';
import { nameMissingPhotos } from './lib/missingPhotos';
import { reportWebVitals } from './lib/webVitals';

// Al tocar un campo en el iPhone sale el teclado y ya está: sin el zoom de Safari.
preventIOSFocusZoom();
// Y al volver de segundo plano, la barra inferior sigue en su sitio.
keepFixedLayoutOnResume();
nameMissingPhotos();

// App de Google Play: recordar que la web va dentro de ella y recoger, antes de pintar, lo que
// devuelva el selector de cuentas nativo (va en el fragmento de la URL).
rememberAndroidApp();
initAndroidGoogleSignIn();

// Initialize theme before rendering to avoid FOUC
const savedColor = localStorage.getItem('loopdeck_custom_color');
if (savedColor) {
  applyThemeColor(savedColor);
}

followSystemTheme();

if ('serviceWorker' in navigator && !EMBED) startAppUpdates();
if (import.meta.env.PROD) startErrorReporting();

const queryClient = createQueryClient();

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
