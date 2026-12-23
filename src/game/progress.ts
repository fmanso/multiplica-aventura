import {
  BOX_MAX,
  BOX_MIN,
  TABLES,
  clampBox,
  factId,
  factsForTable,
  nextBox,
  type AnswerOutcome,
  type Fact,
} from './facts';

/**
 * Persistencia del progreso en una sola clave versionada de localStorage.
 * Cualquier dato ausente o corrupto se convierte en un estado fresco válido;
 * estas funciones nunca lanzan errores.
 */

export const STORAGE_KEY = 'multiplica-aventura/progress/v1';
export const SCHEMA_VERSION = 1 as const;

export interface FactProgress {
  box: number;
  attempts: number;
  correct: number;
}

export interface Settings {
  voice: boolean;
  sound: boolean;
}

export interface ProgressState {
  version: typeof SCHEMA_VERSION;
  facts: Record<string, FactProgress>;
  /** Sesiones completadas (Dominar terminado). */
  sessions: number;
  /** Dragones eclosionados por tabla, p. ej. { '3': true }. */
  hatched: Record<string, boolean>;
  settings: Settings;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createFreshFact(): FactProgress {
  return { box: BOX_MIN, attempts: 0, correct: 0 };
}

export function createFreshProgress(): ProgressState {
  const facts: Record<string, FactProgress> = {};
  for (let a = 1; a <= 10; a += 1) {
    for (const fact of factsForTable(a)) {
      facts[fact.id] = createFreshFact();
    }
  }
  const hatched: Record<string, boolean> = {};
  for (const table of TABLES) hatched[String(table)] = false;
  return {
    version: SCHEMA_VERSION,
    facts,
    sessions: 0,
    hatched,
    settings: { voice: true, sound: true },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.floor(value);
}

/** Convierte cualquier valor desconocido en un ProgressState válido. */
export function sanitizeProgress(raw: unknown): ProgressState {
  const fresh = createFreshProgress();
  if (!isRecord(raw)) return fresh;
  if (raw.version !== SCHEMA_VERSION) return fresh;

  const state = createFreshProgress();
  state.sessions = nonNegativeInt(raw.sessions, 0);

  if (isRecord(raw.settings)) {
    state.settings.voice = typeof raw.settings.voice === 'boolean' ? raw.settings.voice : true;
    state.settings.sound = typeof raw.settings.sound === 'boolean' ? raw.settings.sound : true;
  }

  if (isRecord(raw.hatched)) {
    for (const table of TABLES) {
      state.hatched[String(table)] = raw.hatched[String(table)] === true;
    }
  }

  if (isRecord(raw.facts)) {
    for (const key of Object.keys(state.facts)) {
      const entry = raw.facts[key];
      if (!isRecord(entry)) continue;
      const attempts = nonNegativeInt(entry.attempts, 0);
      const correct = Math.min(attempts, nonNegativeInt(entry.correct, 0));
      state.facts[key] = {
        box: typeof entry.box === 'number' && Number.isFinite(entry.box) ? clampBox(entry.box) : BOX_MIN,
        attempts,
        correct,
      };
    }
  }

  return state;
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Lee el progreso guardado; si falta o está corrupto devuelve un estado fresco. */
export function loadProgress(storage: StorageLike | null = defaultStorage()): ProgressState {
  if (!storage) return createFreshProgress();
  let rawText: string | null = null;
  try {
    rawText = storage.getItem(STORAGE_KEY);
  } catch {
    return createFreshProgress();
  }
  if (!rawText) return createFreshProgress();
  try {
    return sanitizeProgress(JSON.parse(rawText) as unknown);
  } catch {
    return createFreshProgress();
  }
}

/** Guarda el progreso; ignora errores de cuota o de almacenamiento bloqueado. */
export function saveProgress(state: ProgressState, storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Borra el progreso y deja un estado fresco guardado. */
export function resetProgress(storage: StorageLike | null = defaultStorage()): ProgressState {
  const fresh = createFreshProgress();
  if (storage) {
    try {
      storage.removeItem(STORAGE_KEY);
    } catch {
      // almacenamiento bloqueado: seguimos con el estado fresco en memoria
    }
    saveProgress(fresh, storage);
  }
  return fresh;
}

export function boxOf(state: ProgressState, fact: Fact): number {
  const entry = state.facts[fact.id];
  return entry ? clampBox(entry.box) : BOX_MIN;
}

export function boxOfId(state: ProgressState, id: string): number {
  const entry = state.facts[id];
  return entry ? clampBox(entry.box) : BOX_MIN;
}

/** Registra un intento en un hecho y aplica la transición de caja. */
export function recordAttempt(state: ProgressState, fact: Fact, outcome: AnswerOutcome): FactProgress {
  const entry = state.facts[fact.id] ?? createFreshFact();
  state.facts[fact.id] = entry;
  entry.attempts += 1;
  if (outcome !== 'wrong') entry.correct += 1;
  entry.box = nextBox(entry.box, outcome);
  return entry;
}

export function recordSession(state: ProgressState): number {
  state.sessions += 1;
  return state.sessions;
}

export function isHatched(state: ProgressState, table: number): boolean {
  return state.hatched[String(table)] === true;
}

export function markHatched(state: ProgressState, table: number): void {
  state.hatched[String(table)] = true;
}

export function setSetting<K extends keyof Settings>(state: ProgressState, key: K, value: Settings[K]): void {
  state.settings[key] = value;
}

/** Crea un hecho sintético para tests o utilidades. */
export function makeFact(a: number, b: number): Fact {
  return { id: factId(a, b), a, b, product: a * b };
}

/** Exporta el rango de cajas por si la UI necesita pintar la escala. */
export const BOX_RANGE = { min: BOX_MIN, max: BOX_MAX } as const;
