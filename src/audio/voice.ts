/**
 * Voces del juego.
 *
 * - Catálogo de frases habladas con claves estables (`question.3x4`, `praise.correct`…).
 * - Resolución clave + parámetros → texto exacto de `src/i18n/es.ts`.
 * - Reproducción de clips neuróticos pregrabados en `public/voice/es/` (manifiesto
 *   `manifest.json`) a través del AudioContext del juego, con carga perezosa y caché.
 * - Si falta el manifiesto, el clip o falla la carga/reproducción, cae en silencio
 *   a `speechSynthesis` (la voz del dispositivo) para que la partida nunca se rompa.
 */
import { dragonCopies, es } from '../i18n/es';

export const VOICE_MANIFEST_VERSION = 1;
export const VOICE_DIR = 'voice/es/';

/** Claves fijas (sin parámetros). */
export const FIXED_VOICE_KEYS = [
  'praise.correct',
  'praise.1',
  'praise.2',
  'praise.3',
  'praise.4',
  'retry.tryAgain',
  'retry.1',
  'racha.0',
  'racha.1',
  'racha.2',
  'summary.complete',
  'summary.highfive.0',
  'summary.highfive.1',
  'hatch.card',
  'dragon.cheer',
  'dragon.bravo',
  'dragon.oops',
  'build.howto',
  'build.crateReady',
  'build.hintAnyShort',
  'build.hintAnyOver',
  'build.returnEgg',
  'ver.yourTurn.0',
  'ver.yourTurn.1',
  'ver.yourTurn.2',
  'settings.voiceOn',
  'settings.preview',
] as const;

/** Claves por hecho (tabla × factor): `question.3x4`, `groups.3x4`, `ver.hook0.3x4`… */
export const FACT_VOICE_KEYS = [
  'question',
  'groups',
  'exclaim',
  'array',
  'ver.hook0',
  'ver.hook1',
  'ver.count1',
  'ver.count2',
  'ver.total1',
  'build.instruction',
  'build.success',
  'build.hintEven',
  'hint.groups',
  'hint.count',
  'hint.solution',
] as const;

/** Claves por caja y cantidad: `build.hintShort.2.1`… */
export const CRATE_VOICE_KEYS = ['build.hintShort', 'build.hintOver'] as const;

export type FixedVoiceKey = (typeof FIXED_VOICE_KEYS)[number];
export type FactVoiceKey = (typeof FACT_VOICE_KEYS)[number];
export type CrateVoiceKey = (typeof CRATE_VOICE_KEYS)[number];
export type VoiceKey = FixedVoiceKey | FactVoiceKey | CrateVoiceKey | 'hatch';

export interface VoiceParams {
  /** Tabla (multiplicando). Por defecto 3. */
  a?: number;
  /** Factor (multiplicador), 1..10. */
  b?: number;
  /** Tabla del dragón para `hatch`, 1..10. */
  table?: number;
  /** Caja 1..3 para las pistas de Construir. */
  crate?: number;
  /** Huevos que faltan o sobran, 1..10. */
  n?: number;
}

export interface VoiceRequest {
  key: VoiceKey;
  params?: VoiceParams;
}

export interface ResolvedVoiceLine {
  /** Clave final del manifiesto, p. ej. `question.3x4`. */
  key: string;
  /** Texto exacto en español que se dice. */
  text: string;
  base: VoiceKey;
  params: VoiceParams;
}

export interface VoiceClipEntry {
  file: string;
  text: string;
}

export interface VoiceManifest {
  version: number;
  voice?: string;
  clips: Record<string, VoiceClipEntry>;
}

export interface VoiceSpeakOptions {
  /** false = se encola detrás de la línea actual en vez de interrumpirla. */
  interrupt?: boolean;
  /** Se llama cuando termina esta tanda de líneas (no si se cancela con stop). */
  onDone?: () => void;
}

interface QueueItem {
  line: ResolvedVoiceLine | null;
  onDone?: () => void;
}

function isIntIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function fixed(key: FixedVoiceKey, text: string): ResolvedVoiceLine {
  return { key, text, base: key, params: {} };
}

function resolveFact(key: FactVoiceKey, params: VoiceParams): ResolvedVoiceLine | null {
  const a = params.a ?? 3;
  const b = params.b;
  if (!isIntIn(a, 1, 10) || !isIntIn(b, 1, 10)) return null;
  const fullKey = `${key}.${a}x${b}`;
  const total = a * b;
  let text: string;
  switch (key) {
    case 'question':
      text = es.dominar.questionSpeak(b, a);
      break;
    case 'groups':
      text = es.ver.groupsLine(b, a);
      break;
    case 'exclaim':
      text = es.ver.groupsExclaim(total);
      break;
    case 'array':
      text = es.ver.arraySpeak(b, a);
      break;
    case 'ver.hook0':
      text = es.ver.hook0(a, b);
      break;
    case 'ver.hook1':
      text = es.ver.hook1(a, b);
      break;
    case 'ver.count1':
      text = es.ver.count1(a, b);
      break;
    case 'ver.count2':
      text = es.ver.count2(a, b);
      break;
    case 'ver.total1':
      text = es.ver.total1(total);
      break;
    case 'build.instruction':
      text = es.construir.instructionSpeak(b);
      break;
    case 'build.success':
      text = es.construir.successSpeak(b, a);
      break;
    case 'build.hintEven':
      text = es.construir.hintEven(b);
      break;
    case 'hint.groups':
      text = es.dominar.hint1Speak(b, a);
      break;
    case 'hint.count':
      text = es.dominar.hint2Speak(total);
      break;
    case 'hint.solution':
      text = es.dominar.hint3Speak(b, a);
      break;
  }
  return { key: fullKey, text, base: key, params: { a, b } };
}

/** Texto exacto de las frases fijas del catálogo hablado (compartido con el generador). */
export const FIXED_VOICE_TEXTS: Record<FixedVoiceKey, string> = {
  'praise.correct': es.dominar.correct,
  'praise.1': es.praise.lines[1],
  'praise.2': es.praise.lines[2],
  'praise.3': es.praise.lines[3],
  'praise.4': es.praise.lines[4],
  'retry.tryAgain': es.dominar.retry,
  'retry.1': es.dominar.retrySoft,
  'racha.0': es.racha.lines[0],
  'racha.1': es.racha.lines[1],
  'racha.2': es.racha.lines[2],
  'summary.complete': es.resumen.speak,
  'summary.highfive.0': es.resumen.highfive[0],
  'summary.highfive.1': es.resumen.highfive[1],
  'hatch.card': es.hatch.cardLine(),
  'dragon.cheer': es.dragonVoice.cheer,
  'dragon.bravo': es.dragonVoice.bravo,
  'dragon.oops': es.dragonVoice.oops,
  'build.howto': es.construir.howto,
  'build.crateReady': es.construir.crateReadySay,
  'build.hintAnyShort': es.construir.hintAnyShort,
  'build.hintAnyOver': es.construir.hintAnyOver,
  'build.returnEgg': es.construir.returnEgg,
  'ver.yourTurn.0': es.ver.yourTurn[0],
  'ver.yourTurn.1': es.ver.yourTurn[1],
  'ver.yourTurn.2': es.ver.yourTurn[2],
  'settings.voiceOn': es.settings.voiceOnConfirm,
  'settings.preview': es.settings.previewSpeak,
};

/** Resuelve una clave + parámetros a su clave de manifiesto y texto exacto. */
export function resolveVoiceLine(key: VoiceKey, params: VoiceParams = {}): ResolvedVoiceLine | null {
  if (Object.prototype.hasOwnProperty.call(FIXED_VOICE_TEXTS, key)) {
    return fixed(key as FixedVoiceKey, FIXED_VOICE_TEXTS[key as FixedVoiceKey]);
  }
  switch (key) {
    case 'hatch': {
      const table = params.table;
      if (!isIntIn(table, 1, 10)) return null;
      const copy = dragonCopies[table];
      if (!copy) return null;
      return {
        key: `hatch.${table}`,
        text: es.hatch.speak(copy.name, copy.nickname),
        base: 'hatch',
        params: { table },
      };
    }
    case 'build.hintShort':
    case 'build.hintOver': {
      const crate = params.crate;
      const n = params.n;
      if (!isIntIn(crate, 1, 3)) return null;
      if (key === 'build.hintShort') {
        if (!isIntIn(n, 1, 10)) return null;
        return {
          key: `build.hintShort.${crate}.${n}`,
          text: es.construir.hintShort(crate, n),
          base: key,
          params: { crate, n },
        };
      }
      if (!isIntIn(n, 1, 5)) return null;
      return {
        key: `build.hintOver.${crate}.${n}`,
        text: es.construir.hintOver(crate, n),
        base: key,
        params: { crate, n },
      };
    }
    default:
      return resolveFact(key as FactVoiceKey, params);
  }
}

// ---------------------------------------------------------------- manifiesto / URLs

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeFileName(file: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(file) && !file.includes('..');
}

/** Valida un manifiesto leído de disco/red; devuelve null si no es válido. */
export function parseVoiceManifest(raw: unknown): VoiceManifest | null {
  if (!isRecord(raw) || raw.version !== VOICE_MANIFEST_VERSION) return null;
  if (!isRecord(raw.clips)) return null;
  const clips: Record<string, VoiceClipEntry> = {};
  for (const [key, value] of Object.entries(raw.clips)) {
    if (!isRecord(value)) return null;
    const file = value.file;
    const text = value.text;
    if (typeof file !== 'string' || !isSafeFileName(file)) return null;
    if (typeof text !== 'string') return null;
    clips[key] = { file, text };
  }
  return {
    version: VOICE_MANIFEST_VERSION,
    voice: typeof raw.voice === 'string' ? raw.voice : undefined,
    clips,
  };
}

export function getBaseUrl(): string {
  try {
    const env = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env;
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL.length > 0) return env.BASE_URL;
  } catch {
    // fuera de Vite
  }
  return '/';
}

export function normalizeBase(base: string): string {
  if (!base) return '/';
  return base.endsWith('/') ? base : `${base}/`;
}

/** URL de un clip bajo la base de Vite (`/multiplica-aventura/voice/es/…`). */
export function voiceAssetUrl(file: string, base: string = getBaseUrl()): string {
  return `${normalizeBase(base)}${VOICE_DIR}${encodeURIComponent(file)}`;
}

export function voiceManifestUrl(base: string = getBaseUrl()): string {
  return `${normalizeBase(base)}${VOICE_DIR}manifest.json`;
}

// ---------------------------------------------------------------- reproductor

export interface VoicePlayerDeps {
  base?: string;
  fetchImpl?: typeof fetch;
  /** AudioContext del juego (ya desbloqueado en el primer gesto). */
  getContext?: () => AudioContext | null;
  /** Nodo de salida (master gain) para mezclar con los SFX. */
  getOutput?: () => AudioNode | null;
  /** Voz del dispositivo: se usa si no hay clip o falla. Debe resolver al terminar. */
  fallbackSpeak: (text: string) => Promise<void> | void;
  fallbackStop?: () => void;
}

export interface VoicePlayer {
  speakLines(requests: VoiceRequest[], options?: VoiceSpeakOptions): void;
  speakLine(key: VoiceKey, params?: VoiceParams, options?: VoiceSpeakOptions): void;
  stop(): void;
  dispose(): void;
  /** Carga (o devuelve) el manifiesto; útil para tests. */
  loadManifest(): Promise<VoiceManifest | null>;
}

export function createVoicePlayer(deps: VoicePlayerDeps): VoicePlayer {
  const base = deps.base ?? getBaseUrl();
  const doFetch = deps.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const getContext = deps.getContext ?? (() => null);
  const getOutput = deps.getOutput ?? (() => null);

  let manifestPromise: Promise<VoiceManifest | null> | null = null;
  const bufferCache = new Map<string, Promise<AudioBuffer | null>>();
  const queue: QueueItem[] = [];
  let processing = false;
  let generation = 0;
  let activeStop: (() => void) | null = null;

  const loadManifest = (): Promise<VoiceManifest | null> => {
    if (!manifestPromise) {
      const pending = (async (): Promise<VoiceManifest | null> => {
        try {
          const response = await doFetch(voiceManifestUrl(base));
          if (!response.ok) return null;
          const data: unknown = await response.json();
          return parseVoiceManifest(data);
        } catch {
          return null;
        }
      })();
      manifestPromise = pending;
      // Si falló (p. ej. sin conexión), reintentar en la próxima llamada en vez
      // de quedarse sin voz para siempre durante esta pestaña.
      void pending.then((manifest) => {
        if (!manifest && manifestPromise === pending) manifestPromise = null;
      });
    }
    return manifestPromise;
  };

  const loadBuffer = (file: string): Promise<AudioBuffer | null> => {
    const cached = bufferCache.get(file);
    if (cached) return cached;
    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const context = getContext();
        if (!context || typeof context.decodeAudioData !== 'function') return null;
        const response = await doFetch(voiceAssetUrl(file, base));
        if (!response.ok) return null;
        const bytes = await response.arrayBuffer();
        if (!bytes || bytes.byteLength === 0) return null;
        return await new Promise<AudioBuffer | null>((resolve) => {
          let settled = false;
          const finish = (buffer: AudioBuffer | null): void => {
            if (settled) return;
            settled = true;
            resolve(buffer);
          };
          try {
            const maybe = context.decodeAudioData(
              bytes,
              (buffer) => finish(buffer),
              () => finish(null),
            );
            if (maybe && typeof (maybe as Promise<AudioBuffer>).then === 'function') {
              (maybe as Promise<AudioBuffer>).then(
                (buffer) => finish(buffer),
                () => finish(null),
              );
            }
          } catch {
            finish(null);
          }
        });
      } catch {
        return null;
      }
    })();
    bufferCache.set(file, promise);
    // Un fallo puntual (offline, clip aún no cacheado) no se memoriza: el
    // siguiente intento vuelve a pedir el clip.
    void promise.then((buffer) => {
      if (!buffer && bufferCache.get(file) === promise) bufferCache.delete(file);
    });
    return promise;
  };

  const playBuffer = (context: AudioContext, buffer: AudioBuffer): Promise<boolean> =>
    new Promise<boolean>((resolve) => {
      let source: AudioBufferSourceNode | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let settled = false;
      const finish = (played: boolean): void => {
        if (settled) return;
        settled = true;
        if (timer !== undefined) clearTimeout(timer);
        if (activeStop === cancel) activeStop = null;
        try {
          if (source) {
            source.onended = null;
            source.stop();
            source.disconnect();
          }
        } catch {
          // ya terminó o se desconectó
        }
        resolve(played);
      };
      const cancel = (): void => finish(false);
      activeStop = cancel;
      try {
        source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(getOutput() ?? context.destination);
        source.onended = () => finish(true);
        const durationMs = Math.max(400, (buffer.duration || 1) * 1000);
        timer = setTimeout(() => finish(false), durationMs + 1500);
        source.start();
      } catch {
        finish(false);
      }
    });

  const playElement = (url: string): Promise<boolean> =>
    new Promise<boolean>((resolve) => {
      if (typeof Audio === 'undefined') {
        resolve(false);
        return;
      }
      let audio: HTMLAudioElement;
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (played: boolean): void => {
        if (settled) return;
        settled = true;
        if (timer !== undefined) clearTimeout(timer);
        if (activeStop === cancel) activeStop = null;
        try {
          audio.onended = null;
          audio.onerror = null;
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        } catch {
          // nada
        }
        resolve(played);
      };
      const cancel = (): void => finish(false);
      try {
        audio = new Audio();
      } catch {
        resolve(false);
        return;
      }
      activeStop = cancel;
      audio.preload = 'auto';
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      audio.src = url;
      try {
        const started = audio.play();
        if (started && typeof started.then === 'function') {
          started.catch(() => finish(false));
        }
        // Si el audio no dispara ended (p. ej. pestaña en segundo plano), no bloquear la cola.
        timer = setTimeout(() => finish(false), 30000);
      } catch {
        finish(false);
      }
    });

  const speakFallback = (text: string): Promise<boolean> =>
    new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (played: boolean): void => {
        if (settled) return;
        settled = true;
        if (activeStop === cancel) activeStop = null;
        resolve(played);
      };
      const cancel = (): void => {
        try {
          deps.fallbackStop?.();
        } catch {
          // nada
        }
        finish(false);
      };
      activeStop = cancel;
      try {
        Promise.resolve(deps.fallbackSpeak(text)).then(
          () => finish(true),
          () => finish(false),
        );
      } catch {
        finish(false);
      }
    });

  const playOne = async (line: ResolvedVoiceLine, token: number): Promise<void> => {
    const manifest = await loadManifest();
    if (token !== generation) return;
    const entry = manifest?.clips[line.key];
    if (!entry) {
      await speakFallback(line.text);
      return;
    }
    const context = getContext();
    if (context) {
      const buffer = await loadBuffer(entry.file);
      if (token !== generation) return;
      if (buffer) {
        try {
          if (context.state === 'suspended') {
            await Promise.race([
              context.resume().catch(() => undefined),
              new Promise<void>((resolve) => setTimeout(resolve, 400)),
            ]);
          }
        } catch {
          // seguimos: el temporizador de seguridad evita bloquear la cola
        }
        if (token !== generation) return;
        const played = await playBuffer(context, buffer);
        if (token !== generation) return;
        if (played) return;
        await speakFallback(line.text);
        return;
      }
    } else {
      const played = await playElement(voiceAssetUrl(entry.file, base));
      if (token !== generation) return;
      if (played) return;
    }
    await speakFallback(line.text);
  };

  const pump = async (): Promise<void> => {
    if (processing) return;
    processing = true;
    try {
      while (queue.length > 0) {
        const token = generation;
        const item = queue.shift();
        if (!item) continue;
        if (!item.line) {
          if (token === generation && item.onDone) {
            try {
              item.onDone();
            } catch {
              // un callback de UI nunca rompe la voz
            }
          }
          continue;
        }
        try {
          await playOne(item.line, token);
        } catch {
          // la voz nunca rompe la partida
        }
      }
    } finally {
      processing = false;
      if (queue.length > 0) void pump();
    }
  };

  const stop = (): void => {
    generation += 1;
    queue.length = 0;
    const cancel = activeStop;
    activeStop = null;
    if (cancel) {
      try {
        cancel();
      } catch {
        // nada
      }
    }
    try {
      deps.fallbackStop?.();
    } catch {
      // nada
    }
  };

  const speakLines = (requests: VoiceRequest[], options: VoiceSpeakOptions = {}): void => {
    if (options.interrupt !== false) stop();
    for (const request of requests) {
      const resolved = resolveVoiceLine(request.key, request.params);
      if (resolved) queue.push({ line: resolved });
    }
    if (options.onDone) queue.push({ line: null, onDone: options.onDone });
    if (queue.length > 0) void pump();
  };

  return {
    speakLines,
    speakLine(key: VoiceKey, params?: VoiceParams, options?: VoiceSpeakOptions): void {
      speakLines([{ key, params }], options);
    },
    stop,
    dispose(): void {
      stop();
      bufferCache.clear();
      manifestPromise = null;
    },
    loadManifest,
  };
}
