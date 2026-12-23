#!/usr/bin/env node
/**
 * Genera los clips de voz del juego con Azure OpenAI TTS (gpt-4o-mini-tts) y
 * escribe `public/voice/es/manifest.json` + un mp3 por clave estable.
 *
 * Uso:
 *   npm run voice:generate                  # set jugable actual (tabla ×3 + frases fijas + pistas)
 *   npm run voice:generate -- --all-tables  # además, todas las tablas ×1..×10
 *   npm run voice:generate -- --samples     # 3 muestras de voces en docs/voice-samples/
 *   npm run voice:generate -- --check       # valida manifiesto y archivos sin red
 *   opciones: --force, --voice <nombre>, --concurrency <n>, --deployment <nombre>
 *
 * Variables de entorno (solo en tiempo de generación; nunca se guardan):
 *   AZURE_API_BASE, AZURE_API_KEY, AZURE_API_VERSION
 *   AZURE_TTS_DEPLOYMENT (opcional, por defecto gpt-4o-mini-tts)
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dragonCopies, es } from '../src/i18n/es.ts';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '..');

export const VOICE_MANIFEST_VERSION = 1;
export const DEFAULT_VOICE = 'coral';
export const DEFAULT_DEPLOYMENT = 'gpt-4o-mini-tts';
export const SAMPLE_VOICES = ['coral', 'nova', 'shimmer'];

export const VOICE_INSTRUCTIONS = {
  narrator:
    'Hablas español de España con voz cálida, alegre y cercana, como una cuentacuentos para niños de 7 años. Pronunciación clara, ritmo pausado y entonación natural, con una sonrisa en la voz. Nada robótico.',
  celebrate:
    'Hablas español de España con voz cálida, muy alegre y juguetona, como una cuentacuentos para niños de 7 años que celebra un logro. Entonación viva y natural, con mucha sonrisa en la voz. Nada robótico.',
  gentle:
    'Hablas español de España con voz cálida, tranquila y cercana, como una cuentacuentos que anima con cariño a un niño de 7 años. Pronunciación clara, ritmo pausado, entonación natural y amable, sin regañar. Nada robótico.',
};

const FIXED_LINES = [
  { key: 'praise.correct', text: () => es.dominar.correct, style: 'celebrate' },
  { key: 'retry.tryAgain', text: () => es.dominar.retry, style: 'gentle' },
  { key: 'settings.voiceOn', text: () => es.settings.voiceOnConfirm, style: 'narrator' },
  { key: 'settings.preview', text: () => es.settings.previewSpeak, style: 'narrator' },
  { key: 'summary.complete', text: () => es.resumen.speak, style: 'celebrate' },
];

const FACT_TEXT = {
  question: { text: (a, b) => es.dominar.questionSpeak(b, a), style: 'narrator' },
  groups: { text: (a, b) => es.ver.groupsLine(b, a), style: 'narrator' },
  exclaim: { text: (a, b) => es.ver.groupsExclaim(a * b), style: 'celebrate' },
  array: { text: (a, b) => es.ver.arraySpeak(b, a), style: 'narrator' },
  'build.instruction': { text: (_a, b) => es.construir.instructionSpeak(b), style: 'narrator' },
  'build.success': { text: (a, b) => es.construir.successSpeak(b, a), style: 'celebrate' },
  'build.hintEven': { text: (_a, b) => es.construir.hintEven(b), style: 'gentle' },
  'hint.groups': { text: (a, b) => es.dominar.hint1Speak(b, a), style: 'narrator' },
  'hint.count': { text: (a, b) => es.dominar.hint2Speak(a * b), style: 'narrator' },
  'hint.solution': { text: (a, b) => es.dominar.hint3Speak(b, a), style: 'gentle' },
};

const TABLE_COUNT = 10;
const CRATE_COUNT = 3;

/**
 * Catálogo completo de clips. Cada entrada coincide con `resolveVoiceLine` de
 * `src/audio/voice.ts` (los tests comparan ambos).
 */
export function buildCatalog({ allTables = false } = {}) {
  const entries = [];
  const add = (entry) => entries.push({ ...entry, file: `${entry.key}.mp3` });

  for (const line of FIXED_LINES) {
    add({ key: line.key, text: line.text(), base: line.key, params: {}, style: line.style });
  }

  const tables = [];
  if (allTables) {
    for (let t = 1; t <= TABLE_COUNT; t += 1) tables.push(t);
  } else {
    tables.push(3);
  }
  for (const table of tables) {
    const copy = dragonCopies[table];
    add({
      key: `hatch.${table}`,
      text: es.hatch.speak(copy.name, copy.nickname),
      base: 'hatch',
      params: { table },
      style: 'celebrate',
    });
  }

  const tablesForFacts = allTables ? Array.from({ length: TABLE_COUNT }, (_, i) => i + 1) : [3];
  for (const a of tablesForFacts) {
    for (let b = 1; b <= TABLE_COUNT; b += 1) {
      for (const [base, spec] of Object.entries(FACT_TEXT)) {
        add({
          key: `${base}.${a}x${b}`,
          text: spec.text(a, b),
          base,
          params: { a, b },
          style: spec.style,
        });
      }
    }
  }

  for (let crate = 1; crate <= CRATE_COUNT; crate += 1) {
    for (let n = 1; n <= TABLE_COUNT; n += 1) {
      add({
        key: `build.hintShort.${crate}.${n}`,
        text: es.construir.hintShort(crate, n),
        base: 'build.hintShort',
        params: { crate, n },
        style: 'gentle',
      });
    }
    // Como mucho sobran 5 huevos en una caja con el total ya correcto.
    for (let n = 1; n <= 5; n += 1) {
      add({
        key: `build.hintOver.${crate}.${n}`,
        text: es.construir.hintOver(crate, n),
        base: 'build.hintOver',
        params: { crate, n },
        style: 'gentle',
      });
    }
  }

  return entries.sort((x, y) => x.key.localeCompare(y.key));
}

// ------------------------------------------------------------------ TTS

function requireEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) throw new Error(`falta la variable de entorno ${name}`);
  return value.trim();
}

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function looksLikeAudio(buffer, contentType) {
  if (buffer.byteLength < 256) return false;
  const ct = (contentType || '').toLowerCase();
  if (ct.startsWith('audio/') || ct.startsWith('application/octet-stream')) return true;
  const head = buffer.subarray(0, 4);
  if (head.toString('ascii', 0, 3) === 'ID3') return true;
  if (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) return true; // MP3 frame sync
  if (head.toString('ascii', 0, 4) === 'RIFF' || head.toString('ascii', 0, 4) === 'OggS') return true;
  return false;
}

export async function synthesizeSpeech({
  text,
  voice = DEFAULT_VOICE,
  instructions = VOICE_INSTRUCTIONS.narrator,
  base = requireEnv('AZURE_API_BASE'),
  apiKey = requireEnv('AZURE_API_KEY'),
  apiVersion = requireEnv('AZURE_API_VERSION'),
  deployment = process.env.AZURE_TTS_DEPLOYMENT || DEFAULT_DEPLOYMENT,
  fetchImpl = fetch,
  maxAttempts = 4,
  onRetry = () => {},
}) {
  const url = `${base.replace(/\/+$/, '')}/openai/deployments/${encodeURIComponent(deployment)}/audio/speech?api-version=${encodeURIComponent(apiVersion)}`;
  const body = JSON.stringify({
    model: deployment,
    input: text,
    voice,
    instructions,
    response_format: 'mp3',
  });
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
        body,
      });
      if (response.ok) {
        const buffer = Buffer.from(await response.arrayBuffer());
        if (!looksLikeAudio(buffer, response.headers.get('content-type'))) {
          throw new Error(`respuesta TTS no parece audio (${response.headers.get('content-type') || 'sin tipo'}, ${buffer.byteLength} bytes)`);
        }
        return buffer;
      }
      const detail = (await response.text()).replace(/\s+/g, ' ').slice(0, 300);
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      const error = new Error(`TTS ${response.status} (deployment ${deployment}): ${detail}`);
      if (!retryable) throw error;
      lastError = error;
      if (attempt < maxAttempts) {
        const retryAfter = Number(response.headers.get('retry-after'));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 30000)
          : Math.min(15000, 750 * 2 ** (attempt - 1) + Math.floor(Math.random() * 300));
        onRetry({ attempt, waitMs, error });
        await sleep(waitMs);
      }
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < maxAttempts && !/^TTS 4\d\d/.test(lastError.message)) {
        const waitMs = Math.min(15000, 750 * 2 ** (attempt - 1) + Math.floor(Math.random() * 300));
        onRetry({ attempt, waitMs, error: lastError });
        await sleep(waitMs);
      } else {
        break;
      }
    }
  }
  throw lastError ?? new Error('TTS sin respuesta');
}

// ------------------------------------------------------------------ archivos

async function readJsonIfExists(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return null;
  }
}

async function fileSize(path) {
  try {
    const info = await stat(path);
    return info.isFile() ? info.size : 0;
  } catch {
    return 0;
  }
}

function isReusable(oldManifest, entry, voice, outDir) {
  if (!oldManifest || oldManifest.voice !== voice) return Promise.resolve(false);
  const old = oldManifest.clips?.[entry.key];
  if (!old || old.text !== entry.text || old.file !== entry.file) return Promise.resolve(false);
  return fileSize(join(outDir, entry.file)).then((size) => size > 0);
}

async function writeAtomic(path, data) {
  const temp = `${path}.tmp`;
  await writeFile(temp, data);
  await rename(temp, path);
}

async function runPool(items, concurrency, worker) {
  let next = 0;
  const results = new Array(items.length);
  const errors = [];
  const runners = Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        errors.push({ item: items[index], error });
      }
    }
  });
  await Promise.all(runners);
  return { results, errors };
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function describeClip(entry) {
  const hash = createHash('sha1').update(`${entry.key}\n${entry.text}`).digest('hex').slice(0, 8);
  return `${entry.key} [${hash}]`;
}

// ------------------------------------------------------------------ comandos

export async function generateClips(options) {
  const {
    allTables = false,
    force = false,
    voice = DEFAULT_VOICE,
    deployment = process.env.AZURE_TTS_DEPLOYMENT || DEFAULT_DEPLOYMENT,
    concurrency = 3,
    outDir = join(REPO_ROOT, 'public', 'voice', 'es'),
    fetchImpl = fetch,
    log = console.log,
  } = options ?? {};

  const base = requireEnv('AZURE_API_BASE');
  const apiKey = requireEnv('AZURE_API_KEY');
  const apiVersion = requireEnv('AZURE_API_VERSION');

  const catalog = buildCatalog({ allTables });
  await mkdir(outDir, { recursive: true });
  const manifestPath = join(outDir, 'manifest.json');
  const oldManifest = force ? null : await readJsonIfExists(manifestPath);

  const toGenerate = [];
  const clips = {};
  let skipped = 0;
  for (const entry of catalog) {
    if (!force && (await isReusable(oldManifest, entry, voice, outDir))) {
      clips[entry.key] = { file: entry.file, text: entry.text };
      skipped += 1;
    } else {
      toGenerate.push(entry);
    }
  }

  log(`Voice clips: ${catalog.length} total, ${skipped} reused, ${toGenerate.length} to generate (voice ${voice}, ${deployment}, concurrency ${concurrency})`);

  let done = 0;
  const { results, errors } = await runPool(toGenerate, concurrency, async (entry) => {
    const bytes = await synthesizeSpeech({
      text: entry.text,
      voice,
      instructions: VOICE_INSTRUCTIONS[entry.style] ?? VOICE_INSTRUCTIONS.narrator,
      base,
      apiKey,
      apiVersion,
      deployment,
      fetchImpl,
    });
    await writeAtomic(join(outDir, entry.file), bytes);
    done += 1;
    log(`  [${done}/${toGenerate.length}] ${describeClip(entry)} → ${formatBytes(bytes.byteLength)}`);
    return { entry, bytes: bytes.byteLength };
  });

  if (errors.length > 0) {
    for (const { item, error } of errors.slice(0, 10)) {
      console.error(`Error en ${item.key}: ${error.message}`);
    }
    throw new Error(`${errors.length} clip(s) fallaron; no se actualizó manifest.json`);
  }

  for (const result of results) {
    if (!result?.entry) continue;
    clips[result.entry.key] = { file: result.entry.file, text: result.entry.text };
  }

  const sortedClips = Object.fromEntries(Object.entries(clips).sort(([x], [y]) => x.localeCompare(y)));
  const manifest = {
    version: VOICE_MANIFEST_VERSION,
    voice,
    clips: sortedClips,
  };
  await writeAtomic(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  let totalBytes = 0;
  for (const key of Object.keys(sortedClips)) {
    totalBytes += await fileSize(join(outDir, sortedClips[key].file));
  }
  log(`Manifest written: ${manifestPath}`);
  log(`Clips in manifest: ${Object.keys(sortedClips).length}; total audio: ${formatBytes(totalBytes)}`);
  if (totalBytes > 3 * 1024 * 1024 && !allTables) {
    log('Warning: the default clip set is over 3 MB; consider lowering bitrate or pruning lines.');
  }
  return { manifest, totalBytes, generated: results.length, skipped };
}

export async function generateSamples(options) {
  const {
    force = false,
    voices = SAMPLE_VOICES,
    deployment = process.env.AZURE_TTS_DEPLOYMENT || DEFAULT_DEPLOYMENT,
    outDir = join(REPO_ROOT, 'docs', 'voice-samples'),
    fetchImpl = fetch,
    log = console.log,
  } = options ?? {};

  const base = requireEnv('AZURE_API_BASE');
  const apiKey = requireEnv('AZURE_API_KEY');
  const apiVersion = requireEnv('AZURE_API_VERSION');
  const text = es.settings.previewSpeak;
  await mkdir(outDir, { recursive: true });

  let totalBytes = 0;
  for (const voice of voices) {
    const target = join(outDir, `${voice}.mp3`);
    const existing = force ? 0 : await fileSize(target);
    if (existing > 0) {
      totalBytes += existing;
      log(`Sample kept: ${target} (${formatBytes(existing)}); use --force to regenerate`);
      continue;
    }
    const bytes = await synthesizeSpeech({
      text,
      voice,
      instructions: VOICE_INSTRUCTIONS.narrator,
      base,
      apiKey,
      apiVersion,
      deployment,
      fetchImpl,
    });
    await writeAtomic(target, bytes);
    totalBytes += bytes.byteLength;
    log(`Sample written: ${target} (${formatBytes(bytes.byteLength)}) — ${voice}`);
  }
  log(`Samples total: ${formatBytes(totalBytes)} (text: “${text}”)`);
  return { totalBytes };
}

export async function checkVoice(options = {}) {
  const { allTables = false, outDir = join(REPO_ROOT, 'public', 'voice', 'es'), log = console.log } = options;
  const catalog = buildCatalog({ allTables });
  const manifest = await readJsonIfExists(join(outDir, 'manifest.json'));
  const problems = [];
  if (!manifest || manifest.version !== VOICE_MANIFEST_VERSION || typeof manifest.clips !== 'object' || !manifest.clips) {
    problems.push('manifest.json no existe o no es válido');
  } else {
    if (Object.keys(manifest.clips).length === 0) problems.push('manifest.json no tiene clips (pendiente de generar)');
    for (const entry of catalog) {
      const clip = manifest.clips[entry.key];
      if (!clip) {
        problems.push(`falta la clave ${entry.key}`);
        continue;
      }
      if (clip.text !== entry.text) problems.push(`texto distinto en ${entry.key}`);
      if (clip.file !== entry.file) problems.push(`archivo inesperado en ${entry.key}: ${clip.file}`);
      const size = await fileSize(join(outDir, clip.file));
      if (size <= 0) problems.push(`archivo vacío o ausente: ${clip.file}`);
    }
  }
  if (problems.length > 0) {
    for (const problem of problems.slice(0, 20)) log(`  - ${problem}`);
    if (problems.length > 20) log(`  … y ${problems.length - 20} más`);
    return { ok: false, problems };
  }
  let totalBytes = 0;
  for (const entry of catalog) totalBytes += await fileSize(join(outDir, entry.file));
  log(`OK: ${catalog.length} clips, ${formatBytes(totalBytes)} en ${outDir}`);
  return { ok: true, problems: [], totalBytes };
}

function parseArgs(argv) {
  const options = {
    allTables: false,
    force: false,
    samples: false,
    check: false,
    help: false,
    voice: DEFAULT_VOICE,
    deployment: process.env.AZURE_TTS_DEPLOYMENT || DEFAULT_DEPLOYMENT,
    concurrency: 3,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--all-tables') options.allTables = true;
    else if (arg === '--force') options.force = true;
    else if (arg === '--samples') options.samples = true;
    else if (arg === '--check') options.check = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--voice') options.voice = argv[++i] || DEFAULT_VOICE;
    else if (arg === '--deployment') options.deployment = argv[++i] || DEFAULT_DEPLOYMENT;
    else if (arg === '--concurrency') options.concurrency = Math.max(1, Number(argv[++i]) || 3);
    else if (arg === '--voices') options.sampleVoices = (argv[++i] || '').split(',').map((v) => v.trim()).filter(Boolean);
    else throw new Error(`opción desconocida: ${arg}`);
  }
  return options;
}

const HELP = `Genera la voz del juego con Azure OpenAI TTS.

  npm run voice:generate                     clips del set jugable ×3 → public/voice/es/
  npm run voice:generate -- --all-tables     añade todas las tablas ×1..×10
  npm run voice:generate -- --samples        muestras de voces → docs/voice-samples/
  npm run voice:generate -- --check          valida manifest.json y archivos (sin red)
  opciones: --force, --voice coral|nova|..., --concurrency 3, --deployment gpt-4o-mini-tts

Variables de entorno: AZURE_API_BASE, AZURE_API_KEY, AZURE_API_VERSION
(la clave nunca se escribe en el repo).`;

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }
  if (options.check) {
    const result = await checkVoice({ allTables: options.allTables });
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (options.samples) {
    await generateSamples({ force: options.force, voices: options.sampleVoices ?? SAMPLE_VOICES, deployment: options.deployment });
    return;
  }
  await generateClips(options);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  main().catch((error) => {
    console.error(`voice:generate: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
