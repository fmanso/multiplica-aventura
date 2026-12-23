/**
 * Sonido procedural y voz:
 * - Efectos con Web Audio API (osciladores, envolventes suaves y ruido filtrado), sin archivos.
 * - Música de fondo procedural (marimba/ukelele suave + cascabel) por escena y tabla.
 * - Voz con clips neuróticos pregrabados (ver `voice.ts`) que se cargan bajo
 *   demanda y se reproducen por el mismo AudioContext; si faltan o fallan,
 *   vuelve en silencio a `speechSynthesis` en es-ES (y si no hay voz española
 *   o el navegador no la soporta, la partida sigue con texto).
 * Nada suena antes del primer gesto del jugador (`unlock`).
 */
import {
  createVoicePlayer,
  type VoiceKey,
  type VoiceParams,
  type VoiceRequest,
  type VoiceSpeakOptions,
} from './voice';

export type SfxName =
  | 'tap'
  | 'plop'
  | 'pop'
  | 'chime'
  | 'retry'
  | 'sparkle'
  | 'wobble'
  | 'crack'
  | 'hatch'
  | 'complete'
  /** Nota de xilófono que sube con cada grupo/fila (step 0..11, tabla 1..10). */
  | 'xylo'
  /** Redoble suave para la pausa de "¡Cuenta tú!". */
  | 'drumroll'
  /** Ta-dá de revelación del total. */
  | 'tada'
  /** Toque cortito de acierto en Construir. */
  | 'tick'
  /** Fanfarria breve de racha (3 aciertos seguidos). */
  | 'racha'
  /** Choca esos cinco al terminar la sesión. */
  | 'highfive'
  /** Palmada suave. */
  | 'clap';

export interface SfxOptions {
  /** Grado musical (0..11) para `xylo`/`tick`. */
  step?: number;
  /** Tabla 1..10: transpone la nota y el sabor musical. */
  table?: number;
}

export type MusicScene = 'off' | 'home' | 'map' | 'play';

export interface AudioPrefs {
  sound: boolean;
  voice: boolean;
}

export interface AudioController {
  /** Debe llamarse desde un gesto del jugador (pointerdown/click). */
  unlock(): void;
  setPrefs(prefs: AudioPrefs): void;
  sfx(name: SfxName, options?: SfxOptions): void;
  /** Dice una línea del catálogo (clip pregrabado o, si falta, speechSynthesis). */
  speakLine(key: VoiceKey, params?: VoiceParams, options?: VoiceSpeakOptions): void;
  /** Dice varias líneas seguidas sin solaparse (p. ej. pistas por caja). */
  speakLines(requests: VoiceRequest[], options?: VoiceSpeakOptions): void;
  stopSpeaking(): void;
  /** Música de fondo procedural según la pantalla y la tabla activa. */
  setMusic(scene: MusicScene, table?: number): void;
  /** Pausa temporal (p. ej. mientras se abre Ajustes o se prueba la voz). */
  setMusicPaused(paused: boolean): void;
}

interface Note {
  from: number;
  to: number;
  /** segundos desde el inicio del efecto */
  at: number;
  duration: number;
  type: OscillatorType;
  peak: number;
}

/** Volumen general suave: sumas de notas quedan muy por debajo de saturar. */
const MASTER_VOLUME = 0.85;

const SFX: Record<
  Exclude<SfxName, 'xylo' | 'drumroll' | 'tada' | 'tick' | 'racha' | 'highfive' | 'clap'>,
  Note[]
> = {
  tap: [{ from: 520, to: 450, at: 0, duration: 0.05, type: 'sine', peak: 0.026 }],
  // Huevo que cae en la caja: "plop" redondito.
  plop: [
    { from: 400, to: 170, at: 0, duration: 0.1, type: 'sine', peak: 0.1 },
    { from: 780, to: 470, at: 0, duration: 0.04, type: 'triangle', peak: 0.032 },
  ],
  // Huevo que se quita: "pop" cortito y amable.
  pop: [
    { from: 360, to: 620, at: 0, duration: 0.07, type: 'sine', peak: 0.055 },
    { from: 620, to: 720, at: 0.05, duration: 0.05, type: 'triangle', peak: 0.02 },
  ],
  // Campanita cálida de acierto.
  chime: [
    { from: 329.63, to: 329.63, at: 0, duration: 0.34, type: 'triangle', peak: 0.03 },
    { from: 659.25, to: 659.25, at: 0, duration: 0.32, type: 'sine', peak: 0.05 },
    { from: 880, to: 880, at: 0.07, duration: 0.32, type: 'sine', peak: 0.045 },
    { from: 1318.51, to: 1318.51, at: 0.14, duration: 0.36, type: 'sine', peak: 0.036 },
  ],
  // Reintento: dos notas suaves que suben, nunca regañan.
  retry: [
    { from: 440, to: 392, at: 0, duration: 0.13, type: 'sine', peak: 0.05 },
    { from: 392, to: 493.88, at: 0.14, duration: 0.2, type: 'sine', peak: 0.042 },
  ],
  sparkle: [
    { from: 1046.5, to: 1046.5, at: 0, duration: 0.22, type: 'sine', peak: 0.038 },
    { from: 1318.51, to: 1318.51, at: 0.06, duration: 0.22, type: 'sine', peak: 0.038 },
    { from: 1567.98, to: 1567.98, at: 0.12, duration: 0.24, type: 'sine', peak: 0.034 },
    { from: 2093, to: 2093, at: 0.18, duration: 0.28, type: 'sine', peak: 0.026 },
  ],
  // El huevo se menea dentro del nido: toquecitos bajitos.
  wobble: [
    { from: 240, to: 180, at: 0, duration: 0.16, type: 'triangle', peak: 0.055 },
    { from: 180, to: 250, at: 0.17, duration: 0.2, type: 'triangle', peak: 0.05 },
    { from: 110, to: 150, at: 0.36, duration: 0.18, type: 'sine', peak: 0.055 },
    { from: 260, to: 190, at: 0.52, duration: 0.14, type: 'triangle', peak: 0.05 },
    { from: 200, to: 280, at: 0.66, duration: 0.18, type: 'triangle', peak: 0.048 },
  ],
  // La cáscara se agrieta: dos crujidos breves y suaves.
  crack: [
    { from: 1300, to: 620, at: 0, duration: 0.045, type: 'triangle', peak: 0.06 },
    { from: 880, to: 430, at: 0.09, duration: 0.055, type: 'triangle', peak: 0.05 },
    { from: 1500, to: 760, at: 0.2, duration: 0.04, type: 'triangle', peak: 0.045 },
  ],
  // Fanfarria de eclosión: arpegio cálido que sube y brilla.
  hatch: [
    { from: 261.63, to: 261.63, at: 0.3, duration: 0.9, type: 'triangle', peak: 0.03 },
    { from: 523.25, to: 523.25, at: 0, duration: 0.5, type: 'triangle', peak: 0.055 },
    { from: 659.25, to: 659.25, at: 0.1, duration: 0.5, type: 'triangle', peak: 0.05 },
    { from: 783.99, to: 783.99, at: 0.2, duration: 0.5, type: 'triangle', peak: 0.048 },
    { from: 1046.5, to: 1046.5, at: 0.32, duration: 0.65, type: 'sine', peak: 0.05 },
    { from: 1318.51, to: 1318.51, at: 0.46, duration: 0.55, type: 'sine', peak: 0.038 },
    { from: 1567.98, to: 1567.98, at: 0.58, duration: 0.48, type: 'sine', peak: 0.032 },
    { from: 2093, to: 2093, at: 0.7, duration: 0.42, type: 'sine', peak: 0.024 },
  ],
  // Melodía suave de sesión completada.
  complete: [
    { from: 523.25, to: 523.25, at: 0, duration: 0.24, type: 'triangle', peak: 0.052 },
    { from: 659.25, to: 659.25, at: 0.11, duration: 0.24, type: 'triangle', peak: 0.048 },
    { from: 783.99, to: 783.99, at: 0.22, duration: 0.26, type: 'triangle', peak: 0.048 },
    { from: 261.63, to: 261.63, at: 0.34, duration: 0.8, type: 'triangle', peak: 0.028 },
    { from: 1046.5, to: 1046.5, at: 0.36, duration: 0.5, type: 'sine', peak: 0.05 },
    { from: 1318.51, to: 1318.51, at: 0.5, duration: 0.6, type: 'sine', peak: 0.036 },
    { from: 1567.98, to: 1567.98, at: 0.64, duration: 0.7, type: 'sine', peak: 0.03 },
  ],
};

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  try {
    const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
    return w.AudioContext ?? w.webkitAudioContext ?? null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ música procedural

/** Pentatónica mayor: 12 grados para xilófono y melodías (0 = tónica, 12 = octava). */
const PENTA_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26] as const;
/** Transposición por tabla (semitonos desde Do4): cada dragón tiene su tono. */
const TABLE_ROOTS = [0, 2, 4, 5, 7, 9, 11, 0, 2, 4] as const;
const MUSIC_VOLUME = 0.07;
const MUSIC_DUCK = 0.38;
const MUSIC_STEP_SECONDS: Record<Exclude<MusicScene, 'off'>, number> = {
  home: 60 / 78 / 2,
  map: 60 / 84 / 2,
  play: 60 / 96 / 2,
};
/** Tres saborcillos de melodía (índices de la pentatónica) para que cada tabla suene distinta. */
const MELODY_FLAVORS = [
  [0, 2, 1, 3, 2, 4, 3, 2, 0, 1, 3, 2, 4, 3, 1, 0],
  [4, 3, 2, 4, 1, 2, 0, 1, 3, 2, 4, 3, 2, 0, 1, 2],
  [2, 4, 3, 1, 0, 3, 2, 4, 1, 2, 3, 0, 2, 1, 4, 3],
] as const;
/** Progresión cálida de 4 compases (semitonos relativos a la tónica): I · vi · IV · V. */
const CHORDS = [0, -3, 5, 7] as const;

function clampTable(table: number | undefined): number {
  if (!Number.isFinite(table)) return 3;
  return Math.max(1, Math.min(10, Math.round(table as number)));
}

function tableRootHz(table: number | undefined): number {
  const offset = TABLE_ROOTS[clampTable(table) - 1] ?? 0;
  return 261.63 * Math.pow(2, offset / 12);
}

function xyloFrequency(step: number, table?: number): number {
  const index = Math.max(0, Math.min(PENTA_STEPS.length - 1, Math.round(Number(step) || 0)));
  return tableRootHz(table) * 2 * Math.pow(2, (PENTA_STEPS[index] ?? 0) / 12);
}

interface ToneOptions {
  freq: number;
  freqTo?: number;
  at: number;
  duration: number;
  type?: OscillatorType;
  peak: number;
  attack?: number;
  output?: AudioNode;
}

export function createAudio(initial: AudioPrefs): AudioController {
  let prefs: AudioPrefs = { ...initial };
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let ctxFailed = false;
  let lastPlayedAt = 0;
  let unlocked = false;
  let noiseBuffer: AudioBuffer | null = null;

  // Estado de la música de fondo.
  let musicScene: MusicScene = 'off';
  let musicTable = 3;
  let musicPaused = false;
  let musicTimer: ReturnType<typeof setInterval> | null = null;
  let musicStep = 0;
  let musicNextTime = 0;
  let musicDuckTimer: ReturnType<typeof setTimeout> | null = null;
  let musicDucked = false;

  const ensureContext = (): AudioContext | null => {
    if (ctx || ctxFailed) return ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      ctxFailed = true;
      return null;
    }
    try {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.setValueAtTime(MASTER_VOLUME, ctx.currentTime);
      master.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.setValueAtTime(0, ctx.currentTime);
      musicGain.connect(master);
    } catch {
      ctxFailed = true;
      ctx = null;
      master = null;
      musicGain = null;
    }
    return ctx;
  };

  // ---------------------------------------------------------------- tonos
  const playTone = (context: AudioContext, options: ToneOptions): void => {
    try {
      const output = options.output ?? master ?? context.destination;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const t0 = options.at;
      const attack = Math.max(0.004, options.attack ?? 0.012);
      const t1 = t0 + Math.max(0.02, options.duration);
      oscillator.type = options.type ?? 'sine';
      oscillator.frequency.setValueAtTime(Math.max(20, options.freq), t0);
      if (options.freqTo && options.freqTo !== options.freq) {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, options.freqTo), t1);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0003, options.peak), t0 + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, t1);
      oscillator.connect(gain);
      gain.connect(output);
      oscillator.start(t0);
      oscillator.stop(t1 + 0.03);
      oscillator.onended = (): void => {
        try {
          oscillator.disconnect();
          gain.disconnect();
        } catch {
          // nada
        }
      };
    } catch {
      // un fallo puntual de audio nunca rompe la partida
    }
  };

  const playNote = (context: AudioContext, note: Note, start: number): void => {
    playTone(context, {
      freq: note.from,
      freqTo: note.to,
      at: start + note.at,
      duration: note.duration,
      type: note.type,
      peak: note.peak,
    });
  };

  /** Marimba/xilófono: fundamental cálida + armónico brillante muy corto. */
  const playMallet = (
    context: AudioContext,
    output: AudioNode,
    freq: number,
    at: number,
    duration: number,
    peak: number,
  ): void => {
    playTone(context, { freq, at, duration, type: 'triangle', peak, attack: 0.006, output });
    playTone(context, { freq: freq * 3.98, at, duration: Math.min(0.14, duration * 0.45), type: 'sine', peak: peak * 0.28, attack: 0.004, output });
  };

  const getNoiseBuffer = (context: AudioContext): AudioBuffer | null => {
    if (noiseBuffer) return noiseBuffer;
    try {
      const length = Math.max(1, Math.floor(context.sampleRate * 0.3));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = 0x2f6e2b1;
      for (let i = 0; i < length; i += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = (seed / 4294967296) * 2 - 1;
      }
      noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  };

  /** Cascabel / palmada: ruido filtrado con caída rápida. */
  const playNoise = (
    context: AudioContext,
    output: AudioNode,
    at: number,
    duration: number,
    peak: number,
    frequency: number,
    type: BiquadFilterType = 'highpass',
  ): void => {
    try {
      const buffer = getNoiseBuffer(context);
      if (!buffer) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.setValueAtTime(frequency, at);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0003, peak), at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(0.03, duration));
      source.connect(filter);
      filter.connect(gain);
      gain.connect(output);
      source.start(at);
      source.stop(at + duration + 0.03);
      source.onended = (): void => {
        try {
          source.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch {
          // nada
        }
      };
    } catch {
      // nada
    }
  };

  // ------------------------------------------------------------ SFX dinámicos
  const playDynamicSfx = (context: AudioContext, name: SfxName, options: SfxOptions): void => {
    const output = master ?? context.destination;
    const start = context.currentTime + 0.012;
    const table = options.table ?? musicTable;
    switch (name) {
      case 'xylo': {
        const freq = xyloFrequency(options.step ?? 0, table);
        playMallet(context, output, freq, start, 0.36, 0.06);
        break;
      }
      case 'tick': {
        const freq = xyloFrequency(2 + (options.step ?? 0), table) * 2;
        playMallet(context, output, freq, start, 0.12, 0.03);
        break;
      }
      case 'tada': {
        const root = tableRootHz(table) * 2;
        const chord = [0, 4, 7, 12, 16];
        chord.forEach((semi, index) => {
          playMallet(context, output, root * Math.pow(2, semi / 12), start + index * 0.07, 0.5, 0.055);
        });
        [24, 28, 31].forEach((semi, index) => {
          playTone(context, {
            freq: root * Math.pow(2, semi / 12),
            at: start + 0.34 + index * 0.06,
            duration: 0.3,
            type: 'sine',
            peak: 0.024,
            output,
          });
        });
        break;
      }
      case 'drumroll': {
        const hits = 26;
        const span = 1.5;
        for (let i = 0; i < hits; i += 1) {
          const t = i / (hits - 1);
          const at = start + t * span;
          const swell = 0.35 + 0.65 * t;
          playTone(context, {
            freq: 150 + t * 55,
            at,
            duration: 0.05,
            type: 'triangle',
            peak: 0.028 * swell,
            attack: 0.004,
            output,
          });
          playNoise(context, output, at, 0.035, 0.018 * swell, 1400, 'bandpass');
        }
        break;
      }
      case 'racha': {
        const root = tableRootHz(table) * 2;
        [0, 4, 7, 12, 16, 19].forEach((semi, index) => {
          playMallet(context, output, root * Math.pow(2, semi / 12), start + index * 0.065, 0.32, 0.058);
        });
        playNoise(context, output, start + 0.1, 0.22, 0.016, 5200, 'highpass');
        break;
      }
      case 'highfive': {
        playNoise(context, output, start, 0.09, 0.07, 1800, 'bandpass');
        playNoise(context, output, start + 0.03, 0.07, 0.045, 2400, 'bandpass');
        const root = tableRootHz(table) * 2;
        [7, 12, 16].forEach((semi, index) => {
          playMallet(context, output, root * Math.pow(2, semi / 12), start + 0.12 + index * 0.07, 0.32, 0.045);
        });
        break;
      }
      case 'clap': {
        playNoise(context, output, start, 0.07, 0.055, 1900, 'bandpass');
        break;
      }
      default:
        break;
    }
  };

  const DYNAMIC_SFX = new Set<SfxName>(['xylo', 'tick', 'tada', 'drumroll', 'racha', 'highfive', 'clap']);

  const sfx = (name: SfxName, options: SfxOptions = {}): void => {
    if (!prefs.sound) return;
    const context = ensureContext();
    if (!context) return;
    try {
      if (context.state === 'suspended') void context.resume().catch(() => undefined);
      const now = performance.now();
      // Evita ráfagas de efectos duplicados en el mismo instante (p. ej. doble toque).
      if (name === 'tap' && now - lastPlayedAt < 30) return;
      lastPlayedAt = now;
      if (DYNAMIC_SFX.has(name)) {
        playDynamicSfx(context, name, options);
        return;
      }
      const start = context.currentTime + 0.01;
      for (const note of SFX[name as keyof typeof SFX]) playNote(context, note, start);
    } catch {
      // silencio
    }
  };

  // ----------------------------------------------------------- música de fondo
  const setMusicGain = (target: number, smooth = 0.12): void => {
    if (!ctx || !musicGain) return;
    try {
      const now = ctx.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setTargetAtTime(target, now, smooth);
    } catch {
      // nada
    }
  };

  const scheduleMusicStep = (context: AudioContext, output: AudioNode, step: number, at: number, baseStep: number): void => {
    const scene = musicScene as Exclude<MusicScene, 'off'>;
    const intensity = scene === 'play' ? 1 : 0.82;
    const root = tableRootHz(musicTable);
    const bar = Math.floor(step / 8) % 4;
    const inBar = step % 8;
    const loop = Math.floor(step / 32);
    const chordSemi = CHORDS[bar] ?? 0;
    const flavor = MELODY_FLAVORS[(clampTable(musicTable) - 1) % MELODY_FLAVORS.length] ?? MELODY_FLAVORS[0];

    // Ukelele/marimba grave: tónica y quinta en los tiempos 1 y 3 de cada compás.
    if (inBar === 0 || inBar === 4) {
      const chordRoot = root * Math.pow(2, chordSemi / 12);
      playMallet(context, output, chordRoot / 2, at, 0.42, 0.045 * intensity);
      playMallet(context, output, chordRoot, at + 0.012, 0.32, 0.03 * intensity);
      if (inBar === 4) playMallet(context, output, chordRoot * 1.5, at + 0.02, 0.28, 0.022 * intensity);
    }

    // Melodía de marimba: notas suaves en corcheas alternas, con variación cada 2 vueltas.
    const melodyStep = (step + loop * 3) % 16;
    const degree = flavor[melodyStep] ?? 0;
    const playMelody = inBar % 2 === 1 || (inBar === 2 && bar % 2 === 1);
    if (playMelody && step % 8 !== 7) {
      const octave = loop % 2 === 1 && inBar === 5 ? 2 : 1;
      const note = (root * 2 * Math.pow(2, chordSemi / 12)) * Math.pow(2, ((PENTA_STEPS[degree] ?? 0) + (octave === 2 ? 12 : 0)) / 12);
      playMallet(context, output, note, at, 0.26, 0.028 * intensity);
    }

    // Cascabel suave a contratiempo.
    if (inBar % 2 === 0) playNoise(context, output, at, 0.05, 0.012 * intensity, 5600, 'highpass');
    if (inBar === 3 || inBar === 6) playNoise(context, output, at, 0.035, 0.007 * intensity, 6200, 'highpass');

    // Chispita cada dos vueltas para que el bucle no se sienta idéntico.
    if (loop % 2 === 1 && inBar === 6 && bar === 3) {
      playTone(context, {
        freq: root * 4 * Math.pow(2, chordSemi / 12),
        at: at + 0.06,
        duration: 0.3,
        type: 'sine',
        peak: 0.016 * intensity,
        output,
      });
    }
    void baseStep;
  };

  const musicTick = (): void => {
    if (!ctx || !musicGain || prefs.sound === false || musicScene === 'off' || musicPaused || !unlocked) return;
    const context = ctx;
    const output: AudioNode = musicGain;
    const scene = musicScene as Exclude<MusicScene, 'off'>;
    const stepDur = MUSIC_STEP_SECONDS[scene] ?? 0.35;
    const now = context.currentTime;
    if (musicNextTime < now - 0.25) musicNextTime = now + 0.06;
    let guard = 0;
    while (musicNextTime < now + 0.28 && guard < 8) {
      scheduleMusicStep(context, output, musicStep, musicNextTime, stepDur);
      musicStep = (musicStep + 1) % 64;
      musicNextTime += stepDur;
      guard += 1;
    }
  };

  const stopMusicEngine = (): void => {
    if (musicTimer !== null) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    setMusicGain(0, 0.1);
  };

  const syncMusic = (): void => {
    const shouldPlay = prefs.sound && unlocked && !musicPaused && musicScene !== 'off';
    if (!shouldPlay) {
      stopMusicEngine();
      return;
    }
    const context = ensureContext();
    if (!context || !musicGain) return;
    try {
      if (context.state === 'suspended') void context.resume().catch(() => undefined);
    } catch {
      // nada
    }
    if (musicTimer === null) {
      musicStep = 0;
      musicNextTime = context.currentTime + 0.08;
      musicTimer = setInterval(musicTick, 60);
      musicTick();
    }
    setMusicGain(MUSIC_VOLUME * (musicDucked ? MUSIC_DUCK : 1), 0.25);
  };

  const setMusic = (scene: MusicScene, table?: number): void => {
    musicScene = scene;
    if (table !== undefined) musicTable = clampTable(table);
    if (scene === 'off') {
      if (musicDuckTimer !== null) {
        clearTimeout(musicDuckTimer);
        musicDuckTimer = null;
      }
      musicDucked = false;
    }
    syncMusic();
  };

  const setMusicPaused = (paused: boolean): void => {
    if (musicPaused === paused) return;
    musicPaused = paused;
    syncMusic();
  };

  /** Baja un poco la música mientras habla la voz y la recupera al terminar. */
  const duckMusic = (approxMs: number): void => {
    if (!ctx || !musicGain || musicTimer === null || !prefs.voice) return;
    musicDucked = true;
    setMusicGain(MUSIC_VOLUME * MUSIC_DUCK, 0.08);
    if (musicDuckTimer !== null) clearTimeout(musicDuckTimer);
    musicDuckTimer = setTimeout(() => {
      musicDuckTimer = null;
      musicDucked = false;
      if (musicTimer !== null) setMusicGain(MUSIC_VOLUME, 0.3);
    }, Math.max(700, approxMs));
  };

  const unlock = (): void => {
    const context = ensureContext();
    if (!context) return;
    unlocked = true;
    try {
      if (context.state === 'suspended') {
        void context.resume().catch(() => undefined);
      }
    } catch {
      // sin audio: seguimos jugando
    }
    syncMusic();
  };

  // ------------------------------------------------------------- voz
  const synth = (): SpeechSynthesis | null => {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
      return window.speechSynthesis;
    } catch {
      return null;
    }
  };

  const onVoicesChanged = (): void => {
    // Solo hace falta que el navegador recargue la lista; pickVoice la consulta al hablar.
    try {
      synth()?.getVoices();
    } catch {
      // nada
    }
  };

  try {
    const s = synth();
    if (s && typeof s.addEventListener === 'function') {
      s.addEventListener('voiceschanged', onVoicesChanged);
    }
  } catch {
    // sin voces
  }

  const pickVoice = (s: SpeechSynthesis): SpeechSynthesisVoice | null => {
    let voices: SpeechSynthesisVoice[] = [];
    try {
      voices = s.getVoices();
    } catch {
      return null;
    }
    if (!voices || voices.length === 0) return null;
    return (
      voices.find((voice) => /^es[-_]ES/i.test(voice.lang)) ??
      voices.find((voice) => /^es\b|^es[-_]/i.test(voice.lang)) ??
      null
    );
  };

  const stopFallback = (): void => {
    try {
      synth()?.cancel();
    } catch {
      // nada
    }
  };

  /** Vuelta silenciosa a la voz del dispositivo; resuelve al terminar (o si no hay voz). */
  const speakFallback = (text: string, rate = 0.98): Promise<void> =>
    new Promise<void>((resolve) => {
      if (!text) {
        resolve();
        return;
      }
      const s = synth();
      if (!s) {
        resolve();
        return;
      }
      try {
        if (typeof SpeechSynthesisUtterance === 'undefined') {
          resolve();
          return;
        }
        let voices: SpeechSynthesisVoice[] = [];
        try {
          voices = s.getVoices();
        } catch {
          voices = [];
        }
        const voice = pickVoice(s);
        // Si el navegador ya conoce sus voces y ninguna es española, no hablamos:
        // mejor texto tranquilo que una voz en otro idioma.
        if (voices.length > 0 && !voice) {
          resolve();
          return;
        }
        let done = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const finish = (): void => {
          if (done) return;
          done = true;
          if (timer !== undefined) clearTimeout(timer);
          resolve();
        };
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'es-ES';
        if (voice) utterance.voice = voice;
        utterance.rate = rate;
        utterance.pitch = 1.1;
        utterance.volume = 1;
        utterance.onend = finish;
        utterance.onerror = finish;
        timer = setTimeout(finish, Math.min(20000, 1200 + text.length * 90));
        s.speak(utterance);
      } catch {
        // la voz es opcional: falla en silencio
        resolve();
      }
    });

  const voicePlayer = createVoicePlayer({
    getContext: () => ensureContext(),
    getOutput: () => master,
    fallbackSpeak: (text) => speakFallback(text),
    fallbackStop: stopFallback,
  });

  const stopSpeaking = (): void => {
    voicePlayer.stop();
    stopFallback();
  };

  /** Con la voz apagada la UI sigue avanzando: avisamos del final sin sonar. */
  const finishWithoutVoice = (options?: VoiceSpeakOptions): void => {
    if (!options?.onDone) return;
    const done = options.onDone;
    setTimeout(() => {
      try {
        done();
      } catch {
        // nada
      }
    }, 0);
  };

  return {
    unlock,
    setPrefs(next: AudioPrefs): void {
      prefs = { ...next };
      if (!prefs.voice) stopSpeaking();
      if (!prefs.sound) {
        stopMusicEngine();
      } else {
        syncMusic();
      }
    },
    sfx,
    speakLine(key: VoiceKey, params?: VoiceParams, options?: VoiceSpeakOptions): void {
      if (!prefs.voice) {
        finishWithoutVoice(options);
        return;
      }
      duckMusic(2400);
      voicePlayer.speakLine(key, params, options);
    },
    speakLines(requests: VoiceRequest[], options?: VoiceSpeakOptions): void {
      if (!prefs.voice) {
        finishWithoutVoice(options);
        return;
      }
      const rough = requests.reduce((sum, _request) => sum + 1500, 0);
      duckMusic(Math.min(9000, rough));
      voicePlayer.speakLines(requests, options);
    },
    stopSpeaking,
    setMusic,
    setMusicPaused,
  };
}
