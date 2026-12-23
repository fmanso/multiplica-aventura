/**
 * Sonido y voz 100 % procedurales:
 * - Efectos con Web Audio API (osciladores + envolventes suaves), sin archivos.
 * - Voz con speechSynthesis en es-ES; si no hay voz española o el navegador no
 *   la soporta, falla en silencio y la partida sigue con texto.
 * Nada suena antes del primer gesto del jugador (`unlock`).
 */

export type SfxName = 'tap' | 'plop' | 'pop' | 'chime' | 'retry' | 'sparkle' | 'hatch';

export interface AudioPrefs {
  sound: boolean;
  voice: boolean;
}

export interface AudioController {
  /** Debe llamarse desde un gesto del jugador (pointerdown/click). */
  unlock(): void;
  setPrefs(prefs: AudioPrefs): void;
  sfx(name: SfxName): void;
  speak(text: string, rate?: number): void;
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

const SFX: Record<SfxName, Note[]> = {
  tap: [{ from: 520, to: 420, at: 0, duration: 0.05, type: 'sine', peak: 0.03 }],
  plop: [
    { from: 380, to: 170, at: 0, duration: 0.09, type: 'sine', peak: 0.11 },
    { from: 760, to: 480, at: 0, duration: 0.035, type: 'triangle', peak: 0.035 },
  ],
  pop: [{ from: 400, to: 640, at: 0, duration: 0.07, type: 'sine', peak: 0.06 }],
  chime: [
    { from: 659.25, to: 659.25, at: 0, duration: 0.3, type: 'sine', peak: 0.055 },
    { from: 880, to: 880, at: 0.07, duration: 0.3, type: 'sine', peak: 0.05 },
    { from: 1318.51, to: 1318.51, at: 0.14, duration: 0.34, type: 'sine', peak: 0.04 },
  ],
  retry: [
    { from: 392, to: 330, at: 0, duration: 0.14, type: 'sine', peak: 0.05 },
    { from: 349.23, to: 293.66, at: 0.15, duration: 0.2, type: 'sine', peak: 0.045 },
  ],
  sparkle: [
    { from: 1046.5, to: 1046.5, at: 0, duration: 0.22, type: 'sine', peak: 0.04 },
    { from: 1318.51, to: 1318.51, at: 0.06, duration: 0.22, type: 'sine', peak: 0.04 },
    { from: 1567.98, to: 1567.98, at: 0.12, duration: 0.24, type: 'sine', peak: 0.035 },
    { from: 2093, to: 2093, at: 0.18, duration: 0.28, type: 'sine', peak: 0.028 },
  ],
  hatch: [
    { from: 523.25, to: 523.25, at: 0, duration: 0.5, type: 'triangle', peak: 0.055 },
    { from: 659.25, to: 659.25, at: 0.1, duration: 0.5, type: 'triangle', peak: 0.05 },
    { from: 783.99, to: 783.99, at: 0.2, duration: 0.5, type: 'triangle', peak: 0.045 },
    { from: 1046.5, to: 1046.5, at: 0.3, duration: 0.6, type: 'sine', peak: 0.045 },
    { from: 1318.51, to: 1318.51, at: 0.42, duration: 0.5, type: 'sine', peak: 0.035 },
    { from: 1567.98, to: 1567.98, at: 0.52, duration: 0.42, type: 'sine', peak: 0.03 },
    { from: 2093, to: 2093, at: 0.62, duration: 0.36, type: 'sine', peak: 0.025 },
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
  let ctxFailed = false;

  const ensureContext = (): AudioContext | null => {
    if (ctx || ctxFailed) return ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      ctxFailed = true;
      return null;
    }
    try {
      ctx = new Ctor();
    } catch {
      ctxFailed = true;
      ctx = null;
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
      gain.connect(context.destination);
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

  const speak = (text: string, rate = 0.95): void => {
    if (!prefs.voice || !text) return;
    const s = synth();
    if (!s) return;
    try {
      if (typeof SpeechSynthesisUtterance === 'undefined') return;
      let voices: SpeechSynthesisVoice[] = [];
      try {
        voices = s.getVoices();
      } catch {
        voices = [];
      }
      // Si el navegador ya conoce sus voces y ninguna es española, no hablamos:
      // mejor texto tranquilo que una voz en otro idioma.
      if (voices.length > 0 && !pickVoice(s)) return;
      const voice = pickVoice(s);
      s.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'es-ES';
      if (voice) utterance.voice = voice;
      utterance.rate = rate;
      utterance.pitch = 1.08;
      utterance.volume = 1;
      s.speak(utterance);
    } catch {
      // la voz es opcional: falla en silencio
    }
  };

  const stopSpeaking = (): void => {
    try {
      synth()?.cancel();
    } catch {
      // nada
    }
  };

  return {
    unlock,
    setPrefs(next: AudioPrefs): void {
      prefs = { ...next };
      if (!prefs.voice) stopSpeaking();
    },
    sfx,
    speak,
    stopSpeaking,
  };
}
