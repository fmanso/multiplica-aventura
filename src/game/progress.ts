import {
  BOX_MIN,
  TABLES,
  clampBox,
  factsForTable,
  nextBox,
  type AnswerOutcome,
  type Fact,
} from './facts';

/**
 * Persistencia del progreso en una sola clave versionada de localStorage
 * (esquema v2: progreso por tabla para ×1..×10). Los datos v1 (solo ×3) se
 * migran sin pérdida al cargar. Cualquier dato ausente o corrupto se convierte
 * en un estado fresco válido; estas funciones nunca lanzan errores.
 */

export const STORAGE_KEY = 'multiplica-aventura/progress/v2';
export const LEGACY_STORAGE_KEY = 'multiplica-aventura/progress/v1';
export const SCHEMA_VERSION = 2 as const;
export const LEGACY_SCHEMA_VERSION = 1 as const;

export interface FactProgress {
  box: number;
  attempts: number;
  correct: number;
}

export interface TableProgress {
  /** Sesiones completadas de esta tabla (Dominar terminado). */
  sessions: number;
  /** Dragón de la tabla ya nació. */
  hatched: boolean;
}

export interface Settings {
  voice: boolean;
  sound: boolean;
  /** null = seguir la preferencia del sistema (`prefers-reduced-motion`). */
  reducedMotion: boolean | null;
}

export interface ProgressState {
  version: typeof SCHEMA_VERSION;
  /** Estado de los 100 hechos (`3x4`, `10x7`…): caja, intentos y aciertos. */
  facts: Record<string, FactProgress>;
  /** Sesiones completadas en total (suma de todas las tablas). */
  sessions: number;
  /** Estado por tabla (`'1'`..`'10'`): sesiones y eclosión. */
  tables: Record<string, TableProgress>;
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

export function createFreshTable(): TableProgress {
  return { sessions: 0, hatched: false };
}

export function createFreshProgress(): ProgressState {
  const facts: Record<string, FactProgress> = {};
  for (let a = 1; a <= 10; a += 1) {
    for (const fact of factsForTable(a)) {
      facts[fact.id] = createFreshFact();
    }
  }
  const tables: Record<string, TableProgress> = {};
  for (const table of TABLES) tables[String(table)] = createFreshTable();
  return {
    version: SCHEMA_VERSION,
    facts,
    sessions: 0,
    tables,
    settings: { voice: true, sound: true, reducedMotion: null },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.floor(value);
}

function sanitizeFacts(raw: unknown, state: ProgressState): void {
  if (!isRecord(raw)) return;
  for (const key of Object.keys(state.facts)) {
    const entry = raw[key];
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

/** v1 → v2: todo el progreso v1 era de ×3; se conserva sin pérdida. */
function migrateV1(raw: Record<string, unknown>): ProgressState {
  const state = createFreshProgress();
  state.sessions = nonNegativeInt(raw.sessions, 0);

  if (isRecord(raw.settings)) {
    state.settings.voice = typeof raw.settings.voice === 'boolean' ? raw.settings.voice : true;
    state.settings.sound = typeof raw.settings.sound === 'boolean' ? raw.settings.sound : true;
  }

  // En v1 solo ×3 era jugable: sus sesiones y eclosión pasan a la ranura del 3.
  state.tables['3'].sessions = state.sessions;
  if (isRecord(raw.hatched)) {
    for (const table of TABLES) {
      state.tables[String(table)].hatched = raw.hatched[String(table)] === true;
    }
  }

  sanitizeFacts(raw.facts, state);
  return state;
}

function sanitizeV2(raw: Record<string, unknown>): ProgressState {
  const state = createFreshProgress();
  state.sessions = nonNegativeInt(raw.sessions, 0);

  if (isRecord(raw.settings)) {
    state.settings.voice = typeof raw.settings.voice === 'boolean' ? raw.settings.voice : true;
    state.settings.sound = typeof raw.settings.sound === 'boolean' ? raw.settings.sound : true;
    state.settings.reducedMotion =
      typeof raw.settings.reducedMotion === 'boolean' ? raw.settings.reducedMotion : null;
  }

  if (isRecord(raw.tables)) {
    for (const table of TABLES) {
      const key = String(table);
      const entry = raw.tables[key];
      if (isRecord(entry)) {
        state.tables[key] = {
          sessions: nonNegativeInt(entry.sessions, 0),
          hatched: entry.hatched === true,
        };
      } else if (isRecord(raw.hatched)) {
        // Tolerancia con datos v2 parciales que aún guardaran `hatched`.
        state.tables[key].hatched = raw.hatched[key] === true;
      }
    }
  } else if (isRecord(raw.hatched)) {
    for (const table of TABLES) {
      state.tables[String(table)].hatched = raw.hatched[String(table)] === true;
    }
  }

  sanitizeFacts(raw.facts, state);
  return state;
}

/** Convierte cualquier valor desconocido (v1 o v2) en un ProgressState válido. */
export function sanitizeProgress(raw: unknown): ProgressState {
  if (!isRecord(raw)) return createFreshProgress();
  if (raw.version === LEGACY_SCHEMA_VERSION) return migrateV1(raw);
  if (raw.version === SCHEMA_VERSION) return sanitizeV2(raw);
  return createFreshProgress();
}

/** Almacenamiento del navegador, o null si está bloqueado / no existe. */
export function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function readJson(storage: StorageLike, key: string): unknown | undefined {
  let text: string | null = null;
  try {
    text = storage.getItem(key);
  } catch {
    return undefined;
  }
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null; // presente pero corrupto
  }
}

function writeMigrated(storage: StorageLike, state: ProgressState, removeLegacy: boolean): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (removeLegacy) storage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // almacenamiento bloqueado o lleno: seguimos con el estado migrado en memoria
  }
}

/**
 * Lee el progreso guardado. Si solo existe el formato v1 (×3), lo migra a v2
 * sin pérdida y lo guarda en la clave nueva. Si falta o está corrupto → fresco.
 */
export function loadProgress(storage: StorageLike | null = getDefaultStorage()): ProgressState {
  if (!storage) return createFreshProgress();

  const current = readJson(storage, STORAGE_KEY);
  if (current !== undefined) {
    if (current === null) return createFreshProgress();
    if (isRecord(current) && current.version === LEGACY_SCHEMA_VERSION) {
      const migrated = migrateV1(current);
      writeMigrated(storage, migrated, false);
      return migrated;
    }
    return sanitizeProgress(current);
  }

  const legacy = readJson(storage, LEGACY_STORAGE_KEY);
  if (legacy === undefined || legacy === null) return createFreshProgress();
  if (!isRecord(legacy) || legacy.version !== LEGACY_SCHEMA_VERSION) return createFreshProgress();
  const migrated = migrateV1(legacy);
  writeMigrated(storage, migrated, true);
  return migrated;
}

/** Guarda el progreso; ignora errores de cuota o de almacenamiento bloqueado. */
export function saveProgress(state: ProgressState, storage: StorageLike | null = getDefaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Borra el progreso (v1 y v2) y deja un estado fresco guardado. */
export function resetProgress(storage: StorageLike | null = getDefaultStorage()): ProgressState {
  const fresh = createFreshProgress();
  if (storage) {
    try {
      storage.removeItem(LEGACY_STORAGE_KEY);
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

/** Registra un intento en un hecho y aplica la transición de caja. */
export function recordAttempt(state: ProgressState, fact: Fact, outcome: AnswerOutcome): FactProgress {
  const entry = state.facts[fact.id] ?? createFreshFact();
  state.facts[fact.id] = entry;
  entry.attempts += 1;
  if (outcome !== 'wrong') entry.correct += 1;
  entry.box = nextBox(entry.box, outcome);
  return entry;
}

function ensureTable(state: ProgressState, table: number): TableProgress {
  const key = String(table);
  const existing = state.tables[key];
  if (existing) return existing;
  const created = createFreshTable();
  state.tables[key] = created;
  return created;
}

/** Estado de progreso de una tabla (sesiones y eclosión). */
export function tableProgressOf(state: ProgressState, table: number): TableProgress {
  return ensureTable(state, table);
}

/** Cuenta una sesión completada (total y de esa tabla). Devuelve el total. */
export function recordSession(state: ProgressState, table: number): number {
  state.sessions += 1;
  ensureTable(state, table).sessions += 1;
  return state.sessions;
}

export function isHatched(state: ProgressState, table: number): boolean {
  return state.tables[String(table)]?.hatched === true;
}

export function markHatched(state: ProgressState, table: number): void {
  ensureTable(state, table).hatched = true;
}

export function setSetting<K extends keyof Settings>(state: ProgressState, key: K, value: Settings[K]): void {
  state.settings[key] = value;
}
