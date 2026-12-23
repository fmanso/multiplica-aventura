/**
 * Sonido procedural y voz:
 * - Efectos con Web Audio API (osciladores + envolventes suaves), sin archivos.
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
  | 'complete';

export interface AudioPrefs {
  sound: boolean;
  voice: boolean;
}

export interface AudioController {
  /** Debe llamarse desde un gesto del jugador (pointerdown/click). */
  unlock(): void;
  setPrefs(prefs: AudioPrefs): void;
  sfx(name: SfxName): void;
  /** Dice una línea del catálogo (clip pregrabado o, si falta, speechSynthesis). */
  speakLine(key: VoiceKey, params?: VoiceParams, options?: VoiceSpeakOptions): void;
  /** Dice varias líneas seguidas sin solaparse (p. ej. pistas por caja). */
  speakLines(requests: VoiceRequest[], options?: VoiceSpeakOptions): void;
  stopSpeaking(): void;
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

const SFX: Record<SfxName, Note[]> = {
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

export function createAudio(initial: AudioPrefs): AudioController {
  let prefs: AudioPrefs = { ...initial };
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let ctxFailed = false;
  let lastPlayedAt = 0;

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
    } catch {
      ctxFailed = true;
      ctx = null;
      master = null;
    }
    return ctx;
  };

  const unlock = (): void => {
    const context = ensureContext();
    if (!context) return;
    try {
      if (context.state === 'suspended') {
        void context.resume().catch(() => undefined);
      }
    } catch {
      // sin audio: seguimos jugando
    }
  };

  const playNote = (context: AudioContext, note: Note, start: number): void => {
    try {
      const output = master ?? context.destination;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const t0 = start + note.at;
      const t1 = t0 + note.duration;
      oscillator.type = note.type;
      oscillator.frequency.setValueAtTime(note.from, t0);
      if (note.to !== note.from) {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, note.to), t1);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, note.peak), t0 + 0.014);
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

  const sfx = (name: SfxName): void => {
    if (!prefs.sound) return;
    const context = ensureContext();
    if (!context) return;
    try {
      if (context.state === 'suspended') void context.resume().catch(() => undefined);
      const now = performance.now();
      // Evita ráfagas de efectos duplicados en el mismo instante (p. ej. doble toque).
      if (name === 'tap' && now - lastPlayedAt < 30) return;
      lastPlayedAt = now;
      const start = context.currentTime + 0.01;
      for (const note of SFX[name]) playNote(context, note, start);
    } catch {
      // silencio
    }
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
  const speakFallback = (text: string, rate = 0.95): Promise<void> =>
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
        utterance.pitch = 1.08;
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
    },
    sfx,
    speakLine(key: VoiceKey, params?: VoiceParams, options?: VoiceSpeakOptions): void {
      if (!prefs.voice) {
        finishWithoutVoice(options);
        return;
      }
      voicePlayer.speakLine(key, params, options);
    },
    speakLines(requests: VoiceRequest[], options?: VoiceSpeakOptions): void {
      if (!prefs.voice) {
        finishWithoutVoice(options);
        return;
      }
      voicePlayer.speakLines(requests, options);
    },
    stopSpeaking,
  };
}
