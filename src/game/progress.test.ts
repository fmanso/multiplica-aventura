import { describe, expect, it } from 'vitest';
import { allFacts, factsForTable, isTableReady } from './facts';
import {
  SCHEMA_VERSION,
  STORAGE_KEY,
  boxOf,
  createFreshProgress,
  isHatched,
  loadProgress,
  markHatched,
  recordAttempt,
  recordSession,
  resetProgress,
  sanitizeProgress,
  saveProgress,
  setSetting,
  type ProgressState,
  type StorageLike,
} from './progress';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  failWrites = false;
  failReads = false;
  getItem(key: string): string | null {
    if (this.failReads) throw new Error('bloqueado');
    return this.data.has(key) ? (this.data.get(key) ?? null) : null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('cuota');
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

describe('estado inicial', () => {
  it('tiene los 100 hechos en caja 1, sin sesiones, sin dragón y con voz/sonido activos', () => {
    const fresh = createFreshProgress();
    expect(fresh.version).toBe(SCHEMA_VERSION);
    expect(Object.keys(fresh.facts)).toHaveLength(100);
    for (const fact of allFacts()) {
      expect(fresh.facts[fact.id]).toEqual({ box: 1, attempts: 0, correct: 0 });
    }
    expect(fresh.sessions).toBe(0);
    expect(isHatched(fresh, 3)).toBe(false);
    expect(fresh.settings).toEqual({ voice: true, sound: true });
  });
});

describe('registro de intentos y sesiones', () => {
  it('aplica las transiciones de caja y cuenta intentos/aciertos', () => {
    const state = createFreshProgress();
    const fact = factsForTable(3)[3]; // 3x4
    recordAttempt(state, fact, 'correct');
    expect(state.facts['3x4']).toEqual({ box: 2, attempts: 1, correct: 1 });
    recordAttempt(state, fact, 'correct');
    expect(state.facts['3x4']).toEqual({ box: 3, attempts: 2, correct: 2 });
    recordAttempt(state, fact, 'wrong');
    expect(state.facts['3x4']).toEqual({ box: 1, attempts: 3, correct: 2 });
    expect(boxOf(state, fact)).toBe(1);
    recordAttempt(state, fact, 'correct-with-hint');
    expect(state.facts['3x4']).toEqual({ box: 1, attempts: 4, correct: 3 });
  });

  it('cuenta sesiones y marca eclosión', () => {
    const state = createFreshProgress();
    recordSession(state);
    recordSession(state);
    expect(state.sessions).toBe(2);
    markHatched(state, 3);
    expect(isHatched(state, 3)).toBe(true);
    expect(isHatched(state, 2)).toBe(false);
  });

  it('cambia ajustes', () => {
    const state = createFreshProgress();
    setSetting(state, 'voice', false);
    setSetting(state, 'sound', false);
    expect(state.settings).toEqual({ voice: false, sound: false });
  });
});

describe('persistencia', () => {
  it('guarda y carga en una sola clave versionada (ida y vuelta)', () => {
    const storage = new MemoryStorage();
    const state = createFreshProgress();
    const fact = factsForTable(3)[0];
    recordAttempt(state, fact, 'correct');
    recordSession(state);
    markHatched(state, 3);
    setSetting(state, 'voice', false);
    expect(saveProgress(state, storage)).toBe(true);
    expect([...storage.data.keys()]).toEqual([STORAGE_KEY]);
    expect(loadProgress(storage)).toEqual(state);
  });

  it('sin datos guardados devuelve estado fresco', () => {
    const storage = new MemoryStorage();
    expect(loadProgress(storage)).toEqual(createFreshProgress());
  });

  it('JSON corrupto devuelve estado fresco y no lanza', () => {
    const storage = new MemoryStorage();
    storage.data.set(STORAGE_KEY, '{esto no es json');
    expect(loadProgress(storage)).toEqual(createFreshProgress());
  });

  it('datos con forma inválida devuelven estado fresco', () => {
    for (const raw of ['null', '42', '"hola"', '[]', 'true', '{"version":999}', '{"foo":1}']) {
      const storage = new MemoryStorage();
      storage.data.set(STORAGE_KEY, raw);
      expect(loadProgress(storage)).toEqual(createFreshProgress());
    }
  });

  it('sanea campos corruptos dentro de un esquema válido', () => {
    const good = createFreshProgress();
    const corrupt: unknown = {
      version: 1,
      sessions: -5,
      hatched: { '3': 'sí' },
      settings: { voice: 'no', sound: false },
      facts: {
        '3x1': { box: 99, attempts: 3.7, correct: 99 },
        '3x2': { box: 'alta', attempts: -1, correct: -2 },
        '3x4': null,
        '3x999': { box: 5 },
      },
    };
    const state = sanitizeProgress(corrupt);
    expect(Object.keys(state.facts)).toHaveLength(100);
    expect(state.sessions).toBe(0);
    expect(isHatched(state, 3)).toBe(false);
    expect(state.settings).toEqual({ voice: true, sound: false });
    expect(state.facts['3x1']).toEqual({ box: 5, attempts: 3, correct: 3 });
    expect(state.facts['3x2']).toEqual({ box: 1, attempts: 0, correct: 0 });
    expect(state.facts['3x4']).toEqual({ box: 1, attempts: 0, correct: 0 });
    expect(state.facts['3x999']).toBeUndefined();
    expect(state.facts['3x3']).toEqual(good.facts['3x3']);
  });

  it('campos ausentes se completan con valores por defecto', () => {
    const state = sanitizeProgress({ version: 1 });
    expect(state).toEqual(createFreshProgress());
    const partial = sanitizeProgress({ version: 1, sessions: 3, facts: { '3x4': { box: 4, attempts: 2, correct: 2 } } });
    expect(partial.sessions).toBe(3);
    expect(partial.facts['3x4']).toEqual({ box: 4, attempts: 2, correct: 2 });
    expect(partial.facts['3x5']).toEqual({ box: 1, attempts: 0, correct: 0 });
  });

  it('si localStorage lee o escribe con error no lanza', () => {
    const storage = new MemoryStorage();
    storage.failReads = true;
    expect(loadProgress(storage)).toEqual(createFreshProgress());
    storage.failReads = false;
    storage.failWrites = true;
    expect(saveProgress(createFreshProgress(), storage)).toBe(false);
    expect(loadProgress(null)).toEqual(createFreshProgress());
    expect(saveProgress(createFreshProgress(), null)).toBe(false);
  });
});

describe('borrar progreso', () => {
  it('deja un estado fresco guardado y borra lo anterior', () => {
    const storage = new MemoryStorage();
    const state = createFreshProgress();
    for (const fact of factsForTable(3)) {
      recordAttempt(state, fact, 'correct');
      recordAttempt(state, fact, 'correct');
    }
    markHatched(state, 3);
    recordSession(state);
    saveProgress(state, storage);
    expect(isTableReady((f) => boxOf(state, f), 3)).toBe(true);

    const fresh = resetProgress(storage);
    expect(fresh).toEqual(createFreshProgress());
    expect(loadProgress(storage)).toEqual(createFreshProgress());
    expect(storage.data.get(STORAGE_KEY)).toBe(JSON.stringify(createFreshProgress()));
  });

  it('reset funciona aunque el almacenamiento esté bloqueado', () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    storage.failReads = true;
    const fresh: ProgressState = resetProgress(storage);
    expect(fresh).toEqual(createFreshProgress());
  });
});
