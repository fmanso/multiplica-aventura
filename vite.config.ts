import { defineConfig } from 'vite';

// Project pages URL: https://fmanso.github.io/multiplica-aventura/
// Keep this base in sync with the repository name.
export default defineConfig({
  base: '/multiplica-aventura/',
  build: {
    target: 'es2020',
    sourcemap: false,
    // Three.js ocupa ~550 kB minificado (~140 kB gzip); es lo esperado.
    chunkSizeWarningLimit: 700,
  },
});
