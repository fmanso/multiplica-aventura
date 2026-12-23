import { describe, expect, it } from 'vitest';
import { allFacts, factsForTable, isTableReady } from './facts';
import {
  LEGACY_STORAGE_KEY,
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
  tableProgressOf,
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

/** Payload v1 tal y como lo guardaba M1/M2 (solo ×3 jugable). */
function v1Payload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const facts: Record<string, { box: number; attempts: number; correct: number }> = {};
  for (let a = 1; a <= 10; a += 1) {
    for (const fact of factsForTable(a)) {
      facts[fact.id] = { box: 1, attempts: 0, correct: 0 };
    }
  }
  facts['3x1'] = { box: 4, attempts: 6, correct: 5 };
  facts['3x2'] = { box: 3, attempts: 3, correct: 3 };
  facts['3x7'] = { box: 2, attempts: 4, correct: 2 };
  facts['3x10'] = { box: 5, attempts: 9, correct: 9 };
  return {
    version: 1,
    facts,
    sessions: 4,
    hatched: { '1': false, '2': false, '3': true, '4': false, '5': false, '6': false, '7': false, '8': false, '9': false, '10': false },
    settings: { voice: false, sound: true },
    ...overrides,
  };
}

describe('estado inicial v2', () => {
  it('tiene los 100 hechos en caja 1, 10 tablas sin nacer y ajustes por defecto', () => {
    const fresh = createFreshProgress();
    expect(fresh.version).toBe(2);
    expect(SCHEMA_VERSION).toBe(2);
    expect(STORAGE_KEY).toBe('multiplica-aventura/progress/v2');
    expect(Object.keys(fresh.facts)).toHaveLength(100);
    for (const fact of allFacts()) {
      expect(fresh.facts[fact.id]).toEqual({ box: 1, attempts: 0, correct: 0 });
    }
    expect(fresh.sessions).toBe(0);
    expect(Object.keys(fresh.tables)).toHaveLength(10);
    for (let table = 1; table <= 10; table += 1) {
      expect(isHatched(fresh, table)).toBe(false);
      expect(tableProgressOf(fresh, table)).toEqual({ sessions: 0, hatched: false });
    }
    expect(fresh.settings).toEqual({ voice: true, sound: true, reducedMotion: null });
  });
});

describe('registro de intentos y sesiones por tabla', () => {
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

  it('cuenta sesiones en total y por tabla, y marca eclosión por tabla', () => {
    const state = createFreshProgress();
    recordSession(state, 3);
    recordSession(state, 3);
    recordSession(state, 10);
    expect(state.sessions).toBe(3);
    expect(tableProgressOf(state, 3).sessions).toBe(2);
    expect(tableProgressOf(state, 10).sessions).toBe(1);
    expect(tableProgressOf(state, 2).sessions).toBe(0);
    markHatched(state, 10);
    expect(isHatched(state, 10)).toBe(true);
    expect(isHatched(state, 3)).toBe(false);
  });

  it('cambia ajustes, incluido movimiento reducido', () => {
    const state = createFreshProgress();
    setSetting(state, 'voice', false);
    setSetting(state, 'sound', false);
    setSetting(state, 'reducedMotion', true);
    expect(state.settings).toEqual({ voice: false, sound: false, reducedMotion: true });
    setSetting(state, 'reducedMotion', null);
    expect(state.settings.reducedMotion).toBeNull();
  });
});

describe('persistencia v2', () => {
  it('guarda y carga en una sola clave versionada (ida y vuelta)', () => {
    const storage = new MemoryStorage();
    const state = createFreshProgress();
    const fact = factsForTable(10)[6]; // 10x7
    recordAttempt(state, fact, 'correct');
    recordAttempt(state, fact, 'correct');
    recordSession(state, 10);
    recordSession(state, 2);
    markHatched(state, 10);
    setSetting(state, 'reducedMotion', true);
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

  it('sanea campos corruptos dentro de un esquema v2 válido', () => {
    const good = createFreshProgress();
    const corrupt: unknown = {
      version: 2,
      sessions: -5,
      tables: {
        '3': { sessions: 2.9, hatched: 'sí' },
        '5': { sessions: -1, hatched: true },
        '7': null,
      },
      settings: { voice: 'no', sound: false, reducedMotion: 'auto' },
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
    expect(tableProgressOf(state, 3)).toEqual({ sessions: 2, hatched: false });
    expect(tableProgressOf(state, 5)).toEqual({ sessions: 0, hatched: true });
    expect(tableProgressOf(state, 7)).toEqual({ sessions: 0, hatched: false });
    expect(state.settings).toEqual({ voice: true, sound: false, reducedMotion: null });
    expect(state.facts['3x1']).toEqual({ box: 5, attempts: 3, correct: 3 });
    expect(state.facts['3x2']).toEqual({ box: 1, attempts: 0, correct: 0 });
    expect(state.facts['3x4']).toEqual({ box: 1, attempts: 0, correct: 0 });
    expect(state.facts['3x999']).toBeUndefined();
    expect(state.facts['3x3']).toEqual(good.facts['3x3']);
  });

  it('campos ausentes se completan con valores por defecto', () => {
    const state = sanitizeProgress({ version: 2 });
    expect(state).toEqual(createFreshProgress());
    const partial = sanitizeProgress({
      version: 2,
      sessions: 3,
      tables: { '3': { sessions: 3, hatched: true } },
      facts: { '3x4': { box: 4, attempts: 2, correct: 2 } },
    });
    expect(partial.sessions).toBe(3);
    expect(partial.tables['3']).toEqual({ sessions: 3, hatched: true });
    expect(partial.facts['3x4']).toEqual({ box: 4, attempts: 2, correct: 2 });
    expect(partial.facts['3x5']).toEqual({ box: 1, attempts: 0, correct: 0 });
    expect(partial.tables['2']).toEqual({ sessions: 0, hatched: false });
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

describe('migración v1 → v2 sin pérdida (×3)', () => {
  it('conserva hechos, sesiones y eclosión de ×3 desde la clave v1', () => {
    const storage = new MemoryStorage();
    const legacy = v1Payload();
    storage.data.set(LEGACY_STORAGE_KEY, JSON.stringify(legacy));

    const state = loadProgress(storage);
    expect(state.version).toBe(2);
    // Todo el progreso de ×3 se preserva exactamente.
    expect(state.facts['3x1']).toEqual({ box: 4, attempts: 6, correct: 5 });
    expect(state.facts['3x2']).toEqual({ box: 3, attempts: 3, correct: 3 });
    expect(state.facts['3x7']).toEqual({ box: 2, attempts: 4, correct: 2 });
    expect(state.facts['3x10']).toEqual({ box: 5, attempts: 9, correct: 9 });
    for (const fact of factsForTable(3)) {
      expect(state.facts[fact.id]).toEqual((legacy.facts as Record<string, unknown>)[fact.id]);
    }
    // Las 4 sesiones v1 eran de ×3; el dragón de ×3 sigue nacido.
    expect(state.sessions).toBe(4);
    expect(tableProgressOf(state, 3)).toEqual({ sessions: 4, hatched: true });
    expect(isHatched(state, 3)).toBe(true);
    expect(isHatched(state, 2)).toBe(false);
    expect(tableProgressOf(state, 2)).toEqual({ sessions: 0, hatched: false });
    // Ajustes v1 conservados; movimiento reducido sigue al sistema.
    expect(state.settings).toEqual({ voice: false, sound: true, reducedMotion: null });
    // Se guarda en la clave v2 y se limpia la v1.
    expect(storage.data.has(LEGACY_STORAGE_KEY)).toBe(false);
    expect(storage.data.has(STORAGE_KEY)).toBe(true);
    expect(loadProgress(storage)).toEqual(state);
  });

  it('también migra si el payload v1 está bajo la clave v2 (sin tocar nada más)', () => {
    const storage = new MemoryStorage();
    storage.data.set(STORAGE_KEY, JSON.stringify(v1Payload({ sessions: 2 })));
    const state = loadProgress(storage);
    expect(state.version).toBe(2);
    expect(tableProgressOf(state, 3).sessions).toBe(2);
    expect(state.facts['3x1'].box).toBe(4);
    expect(JSON.parse(storage.data.get(STORAGE_KEY) ?? '{}').version).toBe(2);
  });

  it('un v1 corrupto no rompe: estado fresco', () => {
    const storage = new MemoryStorage();
    storage.data.set(LEGACY_STORAGE_KEY, '{roto');
    expect(loadProgress(storage)).toEqual(createFreshProgress());
    storage.data.set(LEGACY_STORAGE_KEY, JSON.stringify({ version: 1, facts: 'no', sessions: -3 }));
    const state = loadProgress(storage);
    expect(state.version).toBe(2);
    expect(state.sessions).toBe(0);
    expect(Object.keys(state.facts)).toHaveLength(100);
  });

  it('un v2 válido tiene prioridad sobre un v1 viejo abandonado', () => {
    const storage = new MemoryStorage();
    storage.data.set(LEGACY_STORAGE_KEY, JSON.stringify(v1Payload()));
    const current = createFreshProgress();
    recordSession(current, 7);
    saveProgress(current, storage);
    const loaded = loadProgress(storage);
    expect(tableProgressOf(loaded, 3).hatched).toBe(false);
    expect(tableProgressOf(loaded, 7).sessions).toBe(1);
  });
});

describe('borrar progreso (todas las tablas)', () => {
  it('deja un estado fresco guardado y borra lo anterior (v1 y v2)', () => {
    const storage = new MemoryStorage();
    storage.data.set(LEGACY_STORAGE_KEY, JSON.stringify(v1Payload()));
    const state = createFreshProgress();
    for (const fact of factsForTable(3)) {
      recordAttempt(state, fact, 'correct');
      recordAttempt(state, fact, 'correct');
    }
    for (const fact of factsForTable(10)) {
      recordAttempt(state, fact, 'correct');
      recordAttempt(state, fact, 'correct');
    }
    markHatched(state, 3);
    markHatched(state, 10);
    recordSession(state, 3);
    recordSession(state, 10);
    saveProgress(state, storage);
    expect(isTableReady((f) => boxOf(state, f), 3)).toBe(true);
    expect(isTableReady((f) => boxOf(state, f), 10)).toBe(true);

    const fresh = resetProgress(storage);
    expect(fresh).toEqual(createFreshProgress());
    expect(loadProgress(storage)).toEqual(createFreshProgress());
    expect(storage.data.get(STORAGE_KEY)).toBe(JSON.stringify(createFreshProgress()));
    expect(storage.data.has(LEGACY_STORAGE_KEY)).toBe(false);
    for (let table = 1; table <= 10; table += 1) {
      expect(isHatched(fresh, table)).toBe(false);
      expect(tableProgressOf(fresh, table).sessions).toBe(0);
    }
  });

  it('reset funciona aunque el almacenamiento esté bloqueado', () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    storage.failReads = true;
    const fresh: ProgressState = resetProgress(storage);
    expect(fresh).toEqual(createFreshProgress());
  });
});
