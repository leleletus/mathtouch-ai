import preact from '@preact/preset-vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// La app compilada no puede abrir conexiones fuera de sí misma. Esto garantiza
// que nada sale del dispositivo: por ejemplo, MediaPipe intenta enviar
// estadísticas de uso a un servidor de Google y el navegador lo impide.
function offlineOnly(): Plugin {
  return {
    name: 'offline-only',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="connect-src 'self' data: blob:" />`,
      ),
  };
}

// Rutas relativas: el mismo build sirve en el navegador y dentro del WebView de Android.
export default defineConfig({
  base: './',
  plugins: [preact(), offlineOnly()],
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  server: { host: true, port: 5173 },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
