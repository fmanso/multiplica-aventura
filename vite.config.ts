import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { buildServiceWorker } from './scripts/build-sw.mjs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version?: string };

/**
 * Genera `dist/sw.js` al terminar la build con los assets exactos de esta
 * versión (shell precacheado + voz bajo demanda). Solo actúa en builds de
 * producción; `npm run dev` no registra service worker.
 */
function serviceWorkerPlugin(): Plugin {
  let outDir = 'dist';
  let base = '/multiplica-aventura/';
  return {
    name: 'multiplica-aventura-sw',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir.startsWith('/') || /^[A-Za-z]:/.test(config.build.outDir)
        ? config.build.outDir
        : `${config.root}/${config.build.outDir}`;
      base = config.base;
    },
    closeBundle() {
      const version = pkg.version ?? '0.0.0';
      const result = buildServiceWorker({ outDir, base, version });
      console.log(`✓ sw.js generado (build ${result.buildId}, ${result.precache.length} recursos precacheados)`);
    },
  };
}

// Project pages URL: https://fmanso.github.io/multiplica-aventura/
// Keep this base in sync with the repository name.
export default defineConfig({
  base: '/multiplica-aventura/',
  plugins: [serviceWorkerPlugin()],
  build: {
    target: 'es2020',
    sourcemap: false,
    // Three.js ocupa ~550 kB minificado (~140 kB gzip); es lo esperado.
    chunkSizeWarningLimit: 700,
  },
});
