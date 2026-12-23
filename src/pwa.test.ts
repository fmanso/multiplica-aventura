import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildServiceWorker } from '../scripts/build-sw.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const PUBLIC = join(ROOT, 'public');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngSize(file: string): { width: number; height: number } | null {
  const buf = readFileSync(file);
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe('PWA: manifest, iconos y service worker', () => {
  it('manifest.webmanifest define la app instalable en español bajo /multiplica-aventura/', () => {
    const manifest = JSON.parse(readFileSync(join(PUBLIC, 'manifest.webmanifest'), 'utf8')) as {
      name: string;
      short_name: string;
      description: string;
      lang: string;
      display: string;
      orientation: string;
      start_url: string;
      scope: string;
      id: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };
    expect(manifest.name).toBe('Multiplica Aventura');
    expect(manifest.short_name.length).toBeGreaterThan(0);
    expect(manifest.description).toContain('tablas de multiplicar');
    expect(manifest.lang).toBe('es');
    expect(manifest.display).toBe('standalone');
    expect(manifest.orientation).toBe('any');
    expect(manifest.start_url).toBe('/multiplica-aventura/');
    expect(manifest.scope).toBe('/multiplica-aventura/');
    expect(manifest.id).toBe('/multiplica-aventura/');
    expect(manifest.theme_color).toBe('#ffd9b8');
    expect(manifest.background_color).toBe('#fff7e8');
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: '192x192', type: 'image/png', purpose: 'any' }),
        expect.objectContaining({ sizes: '512x512', type: 'image/png', purpose: 'any' }),
        expect.objectContaining({ sizes: '512x512', type: 'image/png', purpose: 'maskable' }),
      ]),
    );
  });

  it('los iconos PNG existen con las dimensiones declaradas (192, 512, maskable y apple 180)', () => {
    const expected: Array<[string, number]> = [
      ['icon-192.png', 192],
      ['icon-512.png', 512],
      ['icon-maskable-192.png', 192],
      ['icon-maskable-512.png', 512],
      ['apple-touch-icon.png', 180],
    ];
    for (const [name, size] of expected) {
      const file = join(PUBLIC, 'icons', name);
      expect(existsSync(file), name).toBe(true);
      expect(pngSize(file), name).toEqual({ width: size, height: size });
    }
  });

  it('index.html enlaza el manifest y el apple-touch-icon', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('href="/icons/apple-touch-icon.png"');
    expect(html).toContain('theme-color');
  });

  it('el service worker generado precachea el shell con versión y soporta offline/voz bajo demanda', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ma-sw-'));
    try {
      mkdirSync(join(dir, 'assets'));
      mkdirSync(join(dir, 'icons'));
      writeFileSync(join(dir, 'index.html'), '<!doctype html><html lang="es"><body>app a</body></html>');
      writeFileSync(join(dir, 'manifest.webmanifest'), '{"name":"Multiplica Aventura"}');
      writeFileSync(join(dir, 'favicon.svg'), '<svg></svg>');
      writeFileSync(join(dir, 'assets', 'index-abc123.js'), 'console.log("a")');
      writeFileSync(join(dir, 'assets', 'index-def456.css'), 'body{}');
      writeFileSync(join(dir, 'icons', 'icon-192.png'), PNG_SIGNATURE);
      const first = buildServiceWorker({ outDir: dir, base: '/multiplica-aventura', version: '1.0.0' });
      expect(existsSync(first.outFile)).toBe(true);
      expect(first.precache).toEqual([
        '/multiplica-aventura/',
        '/multiplica-aventura/assets/index-abc123.js',
        '/multiplica-aventura/assets/index-def456.css',
        '/multiplica-aventura/favicon.svg',
        '/multiplica-aventura/icons/icon-192.png',
        '/multiplica-aventura/index.html',
        '/multiplica-aventura/manifest.webmanifest',
      ]);
      const sw = readFileSync(first.outFile, 'utf8');
      expect(sw).toContain(`const BUILD_ID = '${first.buildId}'`);
      expect(sw).toContain("const SCOPE = '/multiplica-aventura/'");
      expect(sw).not.toContain('__BUILD_ID__');
      expect(sw).not.toContain('__PRECACHE__');
      expect(sw).toContain('/multiplica-aventura/assets/index-abc123.js');
      // Estrategias: navegación red-primero, voz caché bajo demanda, limpieza de cachés viejas.
      expect(sw).toContain("request.mode === 'navigate'");
      expect(sw).toContain("fetch(request, { cache: 'no-store' })");
      expect(sw).toContain("const VOICE_CACHE = 'ma-voice-v1'");
      expect(sw).toContain('caches.delete(key)');
      expect(sw).not.toContain('/voice/es/ver.hook0');
      // Determinista y cambia cuando cambia el contenido de la build.
      expect(buildServiceWorker({ outDir: dir, base: '/multiplica-aventura/', version: '1.0.0' }).buildId).toBe(first.buildId);
      writeFileSync(join(dir, 'index.html'), '<!doctype html><html lang="es"><body>app b</body></html>');
      expect(buildServiceWorker({ outDir: dir, base: '/multiplica-aventura/', version: '1.0.0' }).buildId).not.toBe(first.buildId);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('la build de producción registra el service worker solo con import.meta.env.PROD', () => {
    const main = readFileSync(join(ROOT, 'src', 'main.ts'), 'utf8');
    expect(main).toContain('if (!import.meta.env.PROD) return;');
    expect(main).toContain('navigator.serviceWorker.register(`${base}sw.js`, { scope: base })');
  });
});
