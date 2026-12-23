#!/usr/bin/env node
/**
 * Genera `dist/sw.js` a partir de `scripts/sw-template.js` con la lista exacta
 * de assets de la build (index.html, JS/CSS con hash, manifest, iconos) y un
 * BUILD_ID derivado de su contenido. Se ejecuta al final de `npm run build`
 * mediante el plugin de Vite (vite.config.ts).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_TEMPLATE = join(ROOT, 'scripts', 'sw-template.js');

function walk(dir, baseDir, out) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, baseDir, out);
    else out.push(full.slice(baseDir.length + 1).split('\\').join('/'));
  }
}

/**
 * @param {{ outDir: string, base?: string, version?: string, templatePath?: string }} options
 * @returns {{ buildId: string, outFile: string, precache: string[] }}
 */
export function buildServiceWorker(options) {
  const outDir = resolve(options.outDir);
  const base = options.base && options.base.endsWith('/') ? options.base : `${options.base ?? '/'}/`;
  const version = options.version ?? '0.0.0';
  const templatePath = options.templatePath ?? DEFAULT_TEMPLATE;
  const template = readFileSync(templatePath, 'utf8');

  const relativeFiles = [];
  for (const required of ['index.html', 'manifest.webmanifest', 'favicon.svg']) {
    if (!existsSync(join(outDir, required))) {
      throw new Error(`build-sw: falta ${required} en ${outDir}; ejecuta antes vite build`);
    }
    relativeFiles.push(required);
  }
  for (const dirName of ['assets', 'icons']) {
    const dir = join(outDir, dirName);
    if (!existsSync(dir)) continue;
    const found = [];
    walk(dir, outDir, found);
    relativeFiles.push(...found);
  }
  relativeFiles.sort();

  const precache = [base, ...relativeFiles.map((rel) => `${base}${rel}`)];

  const hash = createHash('sha256');
  hash.update(template);
  hash.update(version);
  for (const rel of relativeFiles) {
    hash.update(rel);
    hash.update(readFileSync(join(outDir, rel)));
  }
  const buildId = hash.digest('hex').slice(0, 10);

  const sw = template
    .replaceAll('__BUILD_ID__', buildId)
    .replaceAll('__APP_VERSION__', version)
    .replaceAll('__SCOPE__', base)
    .replaceAll('__PRECACHE__', JSON.stringify(precache, null, 2));

  const outFile = join(outDir, 'sw.js');
  writeFileSync(outFile, sw);
  return { buildId, outFile, precache };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const outDir = join(ROOT, 'dist');
  const result = buildServiceWorker({ outDir, base: '/multiplica-aventura/', version: pkg.version });
  console.log(`✓ dist/sw.js (build ${result.buildId}, ${result.precache.length} recursos precacheados)`);
}
