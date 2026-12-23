#!/usr/bin/env node
/**
 * Genera los clips de voz del juego y escribe `public/voice/es/manifest.json`
 * + un mp3 por clave estable.
 *
 * Proveedor por defecto: edge-tts (voces neuronales gratuitas de Microsoft
 * Edge Read Aloud, sin cuenta ni recurso Azure). También admite Azure OpenAI
 * TTS con --provider azure (AZURE_API_BASE / AZURE_API_KEY / AZURE_API_VERSION).
 *
 * Uso:
 *   npm run voice:generate                    # set jugable ×3 + frases fijas → public/voice/es/
 *   npm run voice:generate -- --all-tables    # todas las tablas ×1..×10 (1060 clips)
 *   npm run voice:generate -- --samples       # muestras de voces → docs/voice-samples/
 *   npm run voice:generate -- --check         # valida manifiesto y archivos sin red
 *   opciones: --provider edge|azure, --force, --voice <nombre>, --concurrency <n>,
 *             --deployment <nombre> (azure)
 *
 * edge-tts se instala en .venv-voice (ver scripts/requirements-voice.txt) o se
 * localiza con EDGE_TTS_PYTHON / python del sistema / uv.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dragonCopies, es } from '../src/i18n/es.ts';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '..');

export const VOICE_MANIFEST_VERSION = 1;
export const DEFAULT_PROVIDER = 'edge';
export const DEFAULT_VOICE = 'es-ES-ElviraNeural';
export const DEFAULT_AZURE_VOICE = 'coral';
export const DEFAULT_DEPLOYMENT = 'gpt-4o-mini-tts';
export const EDGE_TTS_VERSION = '7.4.2';
export const EDGE_MP3_BITRATE = '32k';
export const SAMPLE_VOICES = ['coral', 'nova', 'shimmer'];

/**
 * Ajustes de voz para edge-tts: narradora viva (Elvira) y dragón juguetón
 * (Ximena, más agudo y rápido). `voice` permite que cada estilo tenga su rol.
 */
export const EDGE_DRAGON_VOICE = 'es-ES-XimenaNeural';
export const EDGE_STYLES = {
  narrator: { voice: DEFAULT_VOICE, rate: '+2%', pitch: '+8Hz', volume: '+0%' },
  story: { voice: DEFAULT_VOICE, rate: '+5%', pitch: '+10Hz', volume: '+0%' },
  celebrate: { voice: DEFAULT_VOICE, rate: '+8%', pitch: '+13Hz', volume: '+0%' },
  gentle: { voice: DEFAULT_VOICE, rate: '-4%', pitch: '+4Hz', volume: '+0%' },
  dragon: { voice: EDGE_DRAGON_VOICE, rate: '+8%', pitch: '+10Hz', volume: '+0%' },
  dragonSoft: { voice: EDGE_DRAGON_VOICE, rate: '+2%', pitch: '+6Hz', volume: '+0%' },
  dragonParty: { voice: EDGE_DRAGON_VOICE, rate: '+10%', pitch: '+14Hz', volume: '+0%' },
};

export const VOICE_INSTRUCTIONS = {
  narrator:
    'Hablas español de España con voz cálida, alegre y cercana, como una cuentacuentos para niños de 7 años. Pronunciación clara, ritmo vivo y entonación natural, con una sonrisa en la voz. Nada robótico.',
  story:
    'Hablas español de España con voz cálida, muy alegre y cercana, como una cuentacuentos para niños de 7 años que está contando un cuento emocionante. Ritmo vivo, entonación juguetona y mucha sonrisa en la voz. Nada robótico.',
  celebrate:
    'Hablas español de España con voz cálida, muy alegre y juguetona, como una cuentacuentos para niños de 7 años que celebra un logro. Entonación viva y natural, con mucha sonrisa en la voz. Nada robótico.',
  gentle:
    'Hablas español de España con voz cálida, tranquila y cercana, como una cuentacuentos que anima con cariño a un niño de 7 años. Pronunciación clara, ritmo pausado, entonación natural y amable, sin regañar. Nada robótico.',
  dragon:
    'Eres un dragón bebé español, simpático y juguetón, que habla a un niño de 7 años. Voz aguda y alegre, entonación expresiva y ritmo vivo, con muchas ganas de jugar. Nada robótico.',
  dragonSoft:
    'Eres un dragón bebé español, simpático y cariñoso, que anima a un niño de 7 años con suavidad. Voz aguda y alegre, entonación amable y ritmo tranquilo, sin regañar. Nada robótico.',
  dragonParty:
    'Eres un dragón bebé español, muy emocionado y juguetón, que celebra un logro con un niño de 7 años. Voz aguda, entonación muy viva y risueña, ritmo rápido y alegre. Nada robótico.',
};

const FIXED_LINES = [
  { key: 'praise.correct', text: () => es.praise.lines[0], style: 'celebrate' },
  { key: 'praise.1', text: () => es.praise.lines[1], style: 'celebrate' },
  { key: 'praise.2', text: () => es.praise.lines[2], style: 'celebrate' },
  { key: 'praise.3', text: () => es.praise.lines[3], style: 'celebrate' },
  { key: 'praise.4', text: () => es.praise.lines[4], style: 'celebrate' },
  { key: 'retry.tryAgain', text: () => es.dominar.retry, style: 'gentle' },
  { key: 'retry.1', text: () => es.dominar.retrySoft, style: 'gentle' },
  { key: 'racha.0', text: () => es.racha.lines[0], style: 'celebrate' },
  { key: 'racha.1', text: () => es.racha.lines[1], style: 'celebrate' },
  { key: 'racha.2', text: () => es.racha.lines[2], style: 'celebrate' },
  { key: 'summary.complete', text: () => es.resumen.speak, style: 'celebrate' },
  { key: 'summary.highfive.0', text: () => es.resumen.highfive[0], style: 'celebrate' },
  { key: 'summary.highfive.1', text: () => es.resumen.highfive[1], style: 'celebrate' },
  { key: 'hatch.card', text: () => es.hatch.cardLine(), style: 'dragonParty' },
  { key: 'dragon.cheer', text: () => es.dragonVoice.cheer, style: 'dragonParty' },
  { key: 'dragon.bravo', text: () => es.dragonVoice.bravo, style: 'dragonParty' },
  { key: 'dragon.oops', text: () => es.dragonVoice.oops, style: 'dragonSoft' },
  { key: 'build.howto', text: () => es.construir.howto, style: 'narrator' },
  { key: 'build.crateReady', text: () => es.construir.crateReadySay, style: 'celebrate' },
  { key: 'build.hintAnyShort', text: () => es.construir.hintAnyShort, style: 'gentle' },
  { key: 'build.hintAnyOver', text: () => es.construir.hintAnyOver, style: 'gentle' },
  { key: 'build.returnEgg', text: () => es.construir.returnEgg, style: 'gentle' },
  { key: 'ver.yourTurn.0', text: () => es.ver.yourTurn[0], style: 'dragon' },
  { key: 'ver.yourTurn.1', text: () => es.ver.yourTurn[1], style: 'dragon' },
  { key: 'ver.yourTurn.2', text: () => es.ver.yourTurn[2], style: 'dragon' },
  { key: 'settings.voiceOn', text: () => es.settings.voiceOnConfirm, style: 'narrator' },
  { key: 'settings.preview', text: () => es.settings.previewSpeak, style: 'narrator' },
];

const FACT_TEXT = {
  question: { text: (a, b) => es.dominar.questionSpeak(b, a), style: 'narrator' },
  groups: { text: (a, b) => es.ver.groupsLine(b, a), style: 'story' },
  exclaim: { text: (a, b) => es.ver.groupsExclaim(a * b), style: 'celebrate' },
  array: { text: (a, b) => es.ver.arraySpeak(b, a), style: 'story' },
  'ver.hook0': { text: (a, b) => es.ver.hook0(a, b), style: 'dragon' },
  'ver.hook1': { text: (a, b) => es.ver.hook1(a, b), style: 'dragon' },
  'ver.count1': { text: (a, b) => es.ver.count1(a, b), style: 'story' },
  'ver.count2': { text: (a, b) => es.ver.count2(a, b), style: 'story' },
  'ver.total1': { text: (a, b) => es.ver.total1(a * b), style: 'dragonParty' },
  'build.instruction': { text: (_a, b) => es.construir.instructionSpeak(b), style: 'narrator' },
  'build.success': { text: (a, b) => es.construir.successSpeak(b, a), style: 'celebrate' },
  'build.hintEven': { text: (_a, b) => es.construir.hintEven(b), style: 'gentle' },
  'hint.groups': { text: (a, b) => es.dominar.hint1Speak(b, a), style: 'narrator' },
  'hint.count': { text: (a, b) => es.dominar.hint2Speak(a * b), style: 'narrator' },
  'hint.solution': { text: (a, b) => es.dominar.hint3Speak(b, a), style: 'gentle' },
};

const TABLE_COUNT = 10;
const CRATE_COUNT = 3;

export const EDGE_SAMPLE_SPECS = [
  {
    name: 'narrator-elvira',
    voice: 'es-ES-ElviraNeural',
    style: 'narrator',
    text: es.settings.previewSpeak,
  },
  {
    name: 'story-elvira',
    voice: 'es-ES-ElviraNeural',
    style: 'story',
    text: es.ver.count2(3, 4),
  },
  {
    name: 'celebrate-elvira',
    voice: 'es-ES-ElviraNeural',
    style: 'celebrate',
    text: es.praise.lines[2],
  },
  {
    name: 'dragon-ximena',
    voice: 'es-ES-XimenaNeural',
    style: 'dragon',
    text: es.ver.hook0(3, 4),
  },
  {
    name: 'dragon-party-ximena',
    voice: 'es-ES-XimenaNeural',
    style: 'dragonParty',
    text: es.ver.total1(12),
  },
  {
    name: 'dragon-soft-ximena',
    voice: 'es-ES-XimenaNeural',
    style: 'dragonSoft',
    text: es.dragonVoice.oops,
  },
];

export const AZURE_SAMPLE_SPECS = [
  { name: 'coral', voice: 'coral', style: 'narrator' },
  { name: 'coral-lively', voice: 'coral', style: 'celebrate' },
  { name: 'nova', voice: 'nova', style: 'narrator' },
  { name: 'shimmer', voice: 'shimmer', style: 'narrator' },
];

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

  // Los textos idénticos (p. ej. `build.instruction.5x4` y `7x4`, o `hint.count.6x8` y `8x6`)
  // comparten un único mp3 para no duplicar audio; se prefiere la clave del ×3 como canónica.
  const canonicalByText = new Map();
  const sortedForCanonical = [...entries].sort((x, y) => {
    const xDefault = x.params?.a === 3 ? 0 : 1;
    const yDefault = y.params?.a === 3 ? 0 : 1;
    if (xDefault !== yDefault) return xDefault - yDefault;
    return x.key < y.key ? -1 : x.key > y.key ? 1 : 0;
  });
  for (const entry of sortedForCanonical) {
    if (!canonicalByText.has(entry.text)) canonicalByText.set(entry.text, entry.key);
    entry.file = `${canonicalByText.get(entry.text)}.mp3`;
  }
  return entries.sort((x, y) => x.key.localeCompare(y.key));
}

// ------------------------------------------------------------------ proveedor Azure

function requireEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) throw new Error(`falta la variable de entorno ${name}`);
  return value.trim();
}

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

/** Reencodea el mp3 de edge-tts (48 kbps CBR 24 kHz) a un bitrate más pequeño; opcional (ffmpeg). */
export function transcodeMp3(input, bitrate = EDGE_MP3_BITRATE) {
  return new Promise((resolveTranscode, rejectTranscode) => {
    let proc;
    try {
      proc = spawn(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-i',
          'pipe:0',
          '-vn',
          '-ac',
          '1',
          '-ar',
          '24000',
          '-af',
          'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse',
          '-codec:a',
          'libmp3lame',
          '-b:a',
          bitrate,
          '-f',
          'mp3',
          'pipe:1',
        ],
        { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
      );
    } catch (error) {
      rejectTranscode(error);
      return;
    }
    const chunks = [];
    const errors = [];
    proc.stdout.on('data', (chunk) => chunks.push(chunk));
    proc.stderr.on('data', (chunk) => errors.push(chunk));
    proc.on('error', rejectTranscode);
    proc.on('close', (code) => {
      if (code !== 0) {
        rejectTranscode(new Error(`ffmpeg salió con ${code}: ${Buffer.concat(errors).toString().slice(0, 300)}`));
        return;
      }
      const output = Buffer.concat(chunks);
      if (!looksLikeAudio(output, 'audio/mpeg')) {
        rejectTranscode(new Error('ffmpeg devolvió audio vacío o inválido'));
        return;
      }
      resolveTranscode(output);
    });
    proc.stdin.end(input);
  });
}

export function hasFfmpeg() {
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', windowsHide: true });
  return !probe.error && probe.status === 0;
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
  voice = DEFAULT_AZURE_VOICE,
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

// ------------------------------------------------------------------ proveedor edge-tts

/** Localiza Python con edge-tts: EDGE_TTS_PYTHON, .venv-voice, python o uv. */
export function resolveEdgeLauncher(options = {}) {
  const helperPath = join(SCRIPT_DIR, 'edge_tts_helper.py');
  const envPython = options.python ?? process.env.EDGE_TTS_PYTHON;
  if (envPython) return { cmd: envPython, args: [helperPath], kind: 'env' };
  const venvCandidates = [
    join(REPO_ROOT, '.venv-voice', 'Scripts', 'python.exe'),
    join(REPO_ROOT, '.venv-voice', 'bin', 'python'),
  ];
  for (const candidate of venvCandidates) {
    if (existsSync(candidate)) return { cmd: candidate, args: [helperPath], kind: 'venv' };
  }
  for (const cmd of ['python', 'python3']) {
    const probe = spawnSync(cmd, ['-c', 'import edge_tts'], { stdio: 'ignore', windowsHide: true });
    if (!probe.error && probe.status === 0) return { cmd, args: [helperPath], kind: 'python' };
  }
  const uvProbe = spawnSync('uv', ['--version'], { stdio: 'ignore', windowsHide: true });
  if (!uvProbe.error && uvProbe.status === 0) {
    return {
      cmd: 'uv',
      args: ['run', '--with', `edge-tts==${EDGE_TTS_VERSION}`, 'python', helperPath],
      kind: 'uv',
    };
  }
  throw new Error(
    'No se encontró edge-tts. Crea .venv-voice con "python -m venv .venv-voice" e instala "pip install -r scripts/requirements-voice.txt" (o define EDGE_TTS_PYTHON o instala uv).',
  );
}

/** Entorno del helper: fuerza UTF-8 en Python aunque la locale de Windows sea cp1252. */
export function edgeHelperEnv(baseEnv = process.env) {
  return {
    ...baseEnv,
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8',
  };
}

/** Proceso Python persistente que sintetiza trabajos edge-tts en paralelo. */
export async function createEdgeWorker(options = {}) {
  const launcher = options.launcher ?? resolveEdgeLauncher();
  const tempDir = await mkdtemp(join(tmpdir(), 'multiplica-voice-'));
  const pending = new Map();
  let child = null;
  let readyPromise = null;
  let version = null;
  let nextId = 1;
  let stderrTail = '';
  let closed = false;

  const failAll = (error) => {
    for (const job of pending.values()) job.reject(error);
    pending.clear();
    child = null;
    readyPromise = null;
  };

  const start = () => {
    stderrTail = '';
    const proc = spawn(launcher.cmd, launcher.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: edgeHelperEnv(),
    });
    child = proc;
    readyPromise = new Promise((resolveReady, rejectReady) => {
      let isReady = false;
      const timer = setTimeout(() => {
        if (!isReady) rejectReady(new Error(`edge-tts helper no respondió a tiempo ${stderrTail.trim()}`.trim()));
      }, 60000);
      const rl = createInterface({ input: proc.stdout });
      rl.on('line', (line) => {
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          return;
        }
        if (message.ready) {
          if (!isReady) {
            isReady = true;
            version = typeof message.version === 'string' ? message.version : null;
            clearTimeout(timer);
            resolveReady();
          }
          return;
        }
        const job = pending.get(message.id);
        if (job) {
          pending.delete(message.id);
          job.resolve(message);
        }
      });
      proc.stderr.on('data', (chunk) => {
        stderrTail = `${stderrTail}${chunk.toString()}`.slice(-1500);
      });
      proc.on('error', (error) => {
        if (!isReady) rejectReady(error);
        failAll(error);
      });
      proc.on('exit', (code, signal) => {
        const error = new Error(`edge-tts helper terminó (${code ?? signal ?? '?'}) ${stderrTail.trim()}`.trim());
        if (!isReady) rejectReady(error);
        failAll(error);
      });
    });
    readyPromise.catch(() => undefined);
  };

  const ready = async () => {
    if (closed) throw new Error('edge worker cerrado');
    if (!child) start();
    if (readyPromise) await readyPromise;
  };

  const synthesize = async ({ text, voice, rate = '+0%', pitch = '+0Hz', volume = '+0%' }) => {
    await ready();
    const proc = child;
    if (!proc) throw new Error('edge-tts helper no disponible');
    const id = nextId;
    nextId += 1;
    const outPath = join(tempDir, `clip-${id}.mp3`);
    const result = await new Promise((resolveJob, rejectJob) => {
      pending.set(id, { resolve: resolveJob, reject: rejectJob });
      try {
        proc.stdin.write(`${JSON.stringify({ id, text, voice, rate, pitch, volume, out: outPath })}\n`);
      } catch (error) {
        pending.delete(id);
        rejectJob(error);
      }
    });
    if (!result.ok) throw new Error(result.error || 'edge-tts falló');
    try {
      const bytes = await readFile(outPath);
      if (!looksLikeAudio(bytes, 'audio/mpeg')) {
        throw new Error(`clip edge-tts no parece mp3 (${bytes.byteLength} bytes)`);
      }
      return bytes;
    } finally {
      await rm(outPath, { force: true }).catch(() => undefined);
    }
  };

  /** Prueba de ida y vuelta UTF-8 sin red (modo dryRun del helper). */
  const echo = async (text) => {
    await ready();
    const proc = child;
    if (!proc) throw new Error('edge-tts helper no disponible');
    const id = nextId;
    nextId += 1;
    const result = await new Promise((resolveJob, rejectJob) => {
      pending.set(id, { resolve: resolveJob, reject: rejectJob });
      try {
        proc.stdin.write(`${JSON.stringify({ id, text, dryRun: true })}\n`);
      } catch (error) {
        pending.delete(id);
        rejectJob(error);
      }
    });
    if (!result.ok) throw new Error(result.error || 'edge-tts echo falló');
    return {
      text: typeof result.text === 'string' ? result.text : '',
      stdinEncoding: typeof result.stdinEncoding === 'string' ? result.stdinEncoding : '',
    };
  };

  const close = async () => {
    if (closed) return;
    closed = true;
    const proc = child;
    child = null;
    if (proc) {
      try {
        proc.stdin.end();
      } catch {
        // ya cerrado
      }
      await new Promise((resolveExit) => {
        let done = false;
        let timer;
        const finish = () => {
          if (done) return;
          done = true;
          if (timer !== undefined) clearTimeout(timer);
          resolveExit();
        };
        timer = setTimeout(() => {
          try {
            proc.kill();
          } catch {
            // nada
          }
          finish();
        }, 3000);
        proc.once('exit', finish);
        proc.once('error', finish);
      });
    }
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  };

  return { synthesize, echo, close, ready, getVersion: () => version };
}

async function withEdgeRetry(fn, onRetry, attempts = 4) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt >= attempts) break;
      const waitMs = Math.min(15000, 900 * 2 ** (attempt - 1) + Math.floor(Math.random() * 300));
      onRetry({ attempt, waitMs, error: lastError });
      await sleep(waitMs);
    }
  }
  throw lastError ?? new Error('edge-tts sin respuesta');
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

function sameVoiceConfig(oldManifest, provider, voice, styles) {
  if (!oldManifest) return false;
  if (oldManifest.provider !== provider || oldManifest.voice !== voice) return false;
  return JSON.stringify(oldManifest.styles ?? null) === JSON.stringify(styles);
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

// ------------------------------------------------------------------ comandos

export async function generateClips(options) {
  const opts = options ?? {};
  const provider = opts.provider ?? DEFAULT_PROVIDER;
  if (provider !== 'edge' && provider !== 'azure') throw new Error(`proveedor desconocido: ${provider}`);
  const allTables = opts.allTables ?? false;
  const force = opts.force ?? false;
  const voice = opts.voice ?? (provider === 'edge' ? DEFAULT_VOICE : DEFAULT_AZURE_VOICE);
  const deployment = opts.deployment ?? process.env.AZURE_TTS_DEPLOYMENT ?? DEFAULT_DEPLOYMENT;
  const concurrency = opts.concurrency ?? (provider === 'edge' ? 6 : 3);
  const outDir = opts.outDir ?? join(REPO_ROOT, 'public', 'voice', 'es');
  const fetchImpl = opts.fetchImpl ?? fetch;
  const log = opts.log ?? console.log;
  const styles = provider === 'edge' ? EDGE_STYLES : VOICE_INSTRUCTIONS;
  const bitrate = provider === 'edge' ? (opts.bitrate ?? EDGE_MP3_BITRATE) : null;

  let base;
  let apiKey;
  let apiVersion;
  if (provider === 'azure') {
    base = requireEnv('AZURE_API_BASE');
    apiKey = requireEnv('AZURE_API_KEY');
    apiVersion = requireEnv('AZURE_API_VERSION');
  }

  const catalog = buildCatalog({ allTables });
  await mkdir(outDir, { recursive: true });
  const manifestPath = join(outDir, 'manifest.json');
  const oldManifest = force ? null : await readJsonIfExists(manifestPath);
  const configMatches = sameVoiceConfig(oldManifest, provider, voice, styles);

  // Varias claves con el mismo texto comparten archivo: se sintetiza una sola vez.
  const uniqueFiles = new Map();
  for (const entry of catalog) {
    if (!uniqueFiles.has(entry.file)) uniqueFiles.set(entry.file, entry);
  }
  const jobs = [];
  const readyFiles = new Set();
  let skippedFiles = 0;
  for (const [file, entry] of uniqueFiles) {
    if (!force && configMatches && (await fileSize(join(outDir, file))) > 0) {
      readyFiles.add(file);
      skippedFiles += 1;
    } else {
      jobs.push({ file, entry });
    }
  }

  const ffmpeg = provider === 'edge' ? (opts.ffmpeg ?? hasFfmpeg()) : false;
  let edgeWorker = null;
  if (provider === 'edge') {
    edgeWorker = opts.edgeWorker ?? (await createEdgeWorker({ launcher: opts.edgeLauncher }));
    await edgeWorker.ready();
    if (!ffmpeg) {
      log('Aviso: ffmpeg no está disponible; los mp3 de edge-tts se guardan a 48 kbps (más grandes).');
    }
  }
  const engine = provider === 'edge'
    ? `edge-tts ${edgeWorker?.getVersion?.() ?? EDGE_TTS_VERSION}`
    : `azure-openai ${deployment}`;
  const manifestBase = {
    version: VOICE_MANIFEST_VERSION,
    provider,
    voice,
    engine,
    ...(provider === 'edge'
      ? {
          encoding: ffmpeg
            ? `mp3 mono 24 kHz ${bitrate} (silence-trimmed)`
            : 'mp3 mono 24 kHz 48k',
          bitrate: ffmpeg ? bitrate : '48k',
        }
      : {}),
    styles,
  };

  log(`Voice clips: ${catalog.length} keys, ${uniqueFiles.size} unique mp3 files, ${skippedFiles} reused, ${jobs.length} to generate (provider ${provider}, voice ${voice}, engine ${engine}, concurrency ${concurrency})`);

  const buildManifest = () => {
    const clips = {};
    for (const entry of catalog) {
      if (readyFiles.has(entry.file)) clips[entry.key] = { file: entry.file, text: entry.text };
    }
    const sortedClips = Object.fromEntries(Object.entries(clips).sort(([x], [y]) => x.localeCompare(y)));
    return { ...manifestBase, clips: sortedClips };
  };
  const writeManifest = async () => {
    const manifest = buildManifest();
    await writeAtomic(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    return manifest;
  };

  const synthesizeEntry = async (entry) => {
    if (provider === 'edge') {
      const style = EDGE_STYLES[entry.style] ?? EDGE_STYLES.narrator;
      return withEdgeRetry(
        () => edgeWorker.synthesize({ text: entry.text, voice: style.voice ?? voice, ...style }),
        ({ attempt, waitMs, error }) => log(`  retry ${attempt} ${entry.key}: ${error.message} (espera ${waitMs} ms)`),
      );
    }
    return synthesizeSpeech({
      text: entry.text,
      voice,
      instructions: VOICE_INSTRUCTIONS[entry.style] ?? VOICE_INSTRUCTIONS.narrator,
      base,
      apiKey,
      apiVersion,
      deployment,
      fetchImpl,
    });
  };

  try {
    let done = 0;
    const progressEvery = jobs.length > 60 ? 25 : 1;
    const { results, errors } = await runPool(jobs, concurrency, async (job) => {
      let bytes = await synthesizeEntry(job.entry);
      if (provider === 'edge' && ffmpeg) {
        try {
          bytes = await transcodeMp3(bytes, bitrate);
        } catch (error) {
          log(`  aviso: no se pudo reducir ${job.file}: ${error.message}`);
        }
      }
      await writeAtomic(join(outDir, job.file), bytes);
      readyFiles.add(job.file);
      done += 1;
      if (done % progressEvery === 0 || done === jobs.length) {
        const keysForFile = catalog.filter((entry) => entry.file === job.file).length;
        log(`  [${done}/${jobs.length}] ${job.file}${keysForFile > 1 ? ` (${keysForFile} claves)` : ''} -> ${formatBytes(bytes.byteLength)}`);
      }
      return { file: job.file, bytes: bytes.byteLength };
    });

    // Se escribe aunque haya algún fallo: lo ya generado se reutiliza en la siguiente pasada.
    const manifest = await writeManifest();
    if (errors.length > 0) {
      for (const { item, error } of errors.slice(0, 10)) {
        console.error(`Error en ${item.entry.key}: ${error.message}`);
      }
      throw new Error(`${errors.length} archivo(s) fallaron; manifiesto parcial actualizado con ${Object.keys(manifest.clips).length} claves`);
    }

    let totalBytes = 0;
    const seenFiles = new Set();
    for (const clip of Object.values(manifest.clips)) {
      if (seenFiles.has(clip.file)) continue;
      seenFiles.add(clip.file);
      totalBytes += await fileSize(join(outDir, clip.file));
    }
    log(`Manifest written: ${manifestPath}`);
    log(`Clips in manifest: ${Object.keys(manifest.clips).length}; unique files: ${seenFiles.size}; total audio: ${formatBytes(totalBytes)}`);
    if (totalBytes > 20 * 1024 * 1024) {
      log('Warning: the clip set is over 20 MB.');
    } else if (totalBytes > 3 * 1024 * 1024 && !allTables) {
      log('Warning: the default clip set is over 3 MB; consider lowering bitrate or pruning lines.');
    }
    return { manifest, totalBytes, generated: results.length, skipped: skippedFiles };
  } finally {
    if (edgeWorker) await edgeWorker.close();
  }
}

export async function generateSamples(options) {
  const opts = options ?? {};
  const provider = opts.provider ?? DEFAULT_PROVIDER;
  if (provider !== 'edge' && provider !== 'azure') throw new Error(`proveedor desconocido: ${provider}`);
  const force = opts.force ?? false;
  const deployment = opts.deployment ?? process.env.AZURE_TTS_DEPLOYMENT ?? DEFAULT_DEPLOYMENT;
  const outDir = opts.outDir ?? join(REPO_ROOT, 'docs', 'voice-samples');
  const fetchImpl = opts.fetchImpl ?? fetch;
  const log = opts.log ?? console.log;
  const text = opts.text ?? es.settings.previewSpeak;
  const bitrate = provider === 'edge' ? (opts.bitrate ?? EDGE_MP3_BITRATE) : null;
  const ffmpeg = provider === 'edge' ? (opts.ffmpeg ?? hasFfmpeg()) : false;
  const defaultSpecs = provider === 'edge' ? EDGE_SAMPLE_SPECS : AZURE_SAMPLE_SPECS;
  const specs = opts.voices?.length
    ? opts.voices.map((voice) => ({ name: voice, voice, style: 'narrator', text }))
    : defaultSpecs;

  let base;
  let apiKey;
  let apiVersion;
  if (provider === 'azure') {
    base = requireEnv('AZURE_API_BASE');
    apiKey = requireEnv('AZURE_API_KEY');
    apiVersion = requireEnv('AZURE_API_VERSION');
  }
  await mkdir(outDir, { recursive: true });

  let edgeWorker = null;
  if (provider === 'edge') {
    edgeWorker = opts.edgeWorker ?? (await createEdgeWorker({ launcher: opts.edgeLauncher }));
    await edgeWorker.ready();
  }

  let totalBytes = 0;
  try {
    for (const spec of specs) {
      const target = join(outDir, `${spec.name}.mp3`);
      const existing = force ? 0 : await fileSize(target);
      if (existing > 0) {
        totalBytes += existing;
        log(`Sample kept: ${target} (${formatBytes(existing)}); use --force to regenerate`);
        continue;
      }
      let bytes;
      const sampleText = spec.text ?? text;
      if (provider === 'edge') {
        const style = EDGE_STYLES[spec.style] ?? EDGE_STYLES.narrator;
        bytes = await withEdgeRetry(
          () => edgeWorker.synthesize({ text: sampleText, voice: spec.voice ?? style.voice ?? voice, ...style }),
          ({ attempt, waitMs, error }) => log(`  retry ${attempt} ${spec.name}: ${error.message} (espera ${waitMs} ms)`),
        );
        if (ffmpeg) {
          try {
            bytes = await transcodeMp3(bytes, bitrate);
          } catch (error) {
            log(`  aviso: no se pudo reducir ${spec.name}: ${error.message}`);
          }
        }
      } else {
        bytes = await synthesizeSpeech({
          text: sampleText,
          voice: spec.voice ?? voice,
          instructions: VOICE_INSTRUCTIONS[spec.style] ?? VOICE_INSTRUCTIONS.narrator,
          base,
          apiKey,
          apiVersion,
          deployment,
          fetchImpl,
        });
      }
      await writeAtomic(target, bytes);
      totalBytes += bytes.byteLength;
      const settings = provider === 'edge' ? EDGE_STYLES[spec.style] ?? EDGE_STYLES.narrator : null;
      log(`Sample written: ${target} (${formatBytes(bytes.byteLength)}) - ${spec.voice ?? settings?.voice ?? voice}${settings ? ` [${settings.rate}, ${settings.pitch}]` : ''} - "${sampleText}"`);
    }
  } finally {
    if (edgeWorker) await edgeWorker.close();
  }
  log(`Samples total: ${formatBytes(totalBytes)}`);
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
    if (problems.length > 20) log(`  ... y ${problems.length - 20} más`);
    return { ok: false, problems };
  }
  let totalBytes = 0;
  const seenFiles = new Set();
  for (const entry of catalog) {
    if (seenFiles.has(entry.file)) continue;
    seenFiles.add(entry.file);
    totalBytes += await fileSize(join(outDir, entry.file));
  }
  log(`OK: ${catalog.length} keys, ${seenFiles.size} mp3, ${formatBytes(totalBytes)} en ${outDir} (${manifest.provider ?? '?'} ${manifest.voice ?? ''})`);
  return { ok: true, problems: [], totalBytes };
}

function parseArgs(argv) {
  const options = {
    allTables: false,
    force: false,
    samples: false,
    check: false,
    help: false,
    provider: DEFAULT_PROVIDER,
    voice: undefined,
    deployment: process.env.AZURE_TTS_DEPLOYMENT || DEFAULT_DEPLOYMENT,
    concurrency: undefined,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--all-tables') options.allTables = true;
    else if (arg === '--force') options.force = true;
    else if (arg === '--samples') options.samples = true;
    else if (arg === '--check') options.check = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--provider') options.provider = argv[++i] || DEFAULT_PROVIDER;
    else if (arg === '--voice') options.voice = argv[++i];
    else if (arg === '--deployment') options.deployment = argv[++i] || DEFAULT_DEPLOYMENT;
    else if (arg === '--concurrency') options.concurrency = Math.max(1, Number(argv[++i]) || 6);
    else if (arg === '--voices') options.sampleVoices = (argv[++i] || '').split(',').map((v) => v.trim()).filter(Boolean);
    else throw new Error(`opción desconocida: ${arg}`);
  }
  return options;
}

const HELP = `Genera la voz del juego con edge-tts (gratis, por defecto) o Azure OpenAI TTS.

  npm run voice:generate                     clips del set jugable ×3 → public/voice/es/
  npm run voice:generate -- --all-tables     añade todas las tablas ×1..×10 (todas las claves)
  npm run voice:generate -- --samples        muestras de voces (narradora + dragón) → docs/voice-samples/
  npm run voice:generate -- --check          valida manifest.json y archivos (sin red)
  opciones: --provider edge|azure, --voice es-ES-ElviraNeural|coral|..., --concurrency 6,
            --force, --deployment gpt-4o-mini-tts, --voices a,b,c (solo muestras)

edge-tts: crea .venv-voice e instala scripts/requirements-voice.txt (edge-tts==${EDGE_TTS_VERSION}),
o define EDGE_TTS_PYTHON, o ten edge-tts en python / uv.
azure: AZURE_API_BASE, AZURE_API_KEY, AZURE_API_VERSION (la clave nunca se guarda).`;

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
    await generateSamples({
      provider: options.provider,
      force: options.force,
      voices: options.sampleVoices,
      deployment: options.deployment,
    });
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
