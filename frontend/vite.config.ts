/// <reference types="vitest" />
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import { fileURLToPath } from 'url';
import { fontPreload } from './vite-font-preload.ts';
import { sessionPreload } from './vite-session-preload.ts';
import { licenses } from './vite-licenses.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    licenses(__dirname),
    fontPreload(),
    sessionPreload(),
    VitePWA({
      manifest: false,
      strategies: 'injectManifest',
      srcDir: 'public',
      filename: 'sw.js',
      // La versión nueva espera a que la página le dé paso (src/lib/appUpdate.ts).
      registerType: 'prompt',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg}'],
        // La imagen social solo la piden los rastreadores de redes: no hace falta sin conexión.
        globIgnores: ['og.jpg'],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // Diálogos, menús y botones: la portada no los usa.
            if (
              /@radix-ui|react-remove-scroll|react-style-singleton|use-sidecar|use-callback-ref|aria-hidden|tailwind-merge|class-variance-authority|[\\/]clsx[\\/]|[\\/]tslib[\\/]/.test(
                id,
              )
            ) {
              return 'vendor-ui';
            }
            // Entran también @tanstack/react-query, @radix-ui/react-* y lucide-react.
            if (id.includes('react')) {
              return 'vendor-react';
            }
            if (id.includes('marked') || id.includes('dompurify')) {
              return 'vendor-markdown';
            }
            if (id.includes('docx-preview') || id.includes('jszip')) {
              return 'vendor-docs';
            }
            return 'vendor-utils';
          }
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    testTimeout: 15_000,
    exclude: ['e2e/**', 'node_modules/**'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/test/**', 'src/**/*.d.ts', 'src/main.tsx', 'src/components/ui/**'],
      reporter: ['text-summary', 'html', 'json-summary'],
      // Justo por debajo de la cobertura actual, para que no baje.
      thresholds: { lines: 70, statements: 68, functions: 64, branches: 62 },
    },
  },
});
