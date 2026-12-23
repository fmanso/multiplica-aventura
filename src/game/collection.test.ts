import { describe, expect, it } from 'vitest';
import { deriveCollection, deriveSlotForTable, nextRecommendedTable } from './collection';
import { factsForTable } from './facts';
import {
  createFreshProgress,
  markHatched,
  recordAttempt,
  recordSession,
  type ProgressState,
} from './progress';
import { RECOMMENDED_ORDER } from './tables';

function setAllBoxes(state: ProgressState, table: number, box: number): void {
  for (const fact of factsForTable(table)) {
    state.facts[fact.id] = { box, attempts: box, correct: box };
  }
}

describe('estado de la colección (guardería) — todas las tablas', () => {
  it('con progreso nuevo hay 10 ranuras, todas huevo (sin bloqueos)', () => {
    const collection = deriveCollection(createFreshProgress());
    expect(collection.slots).toHaveLength(10);
    expect(collection.hatchedCount).toBe(0);
    for (const slot of collection.slots) {
      expect(slot.state).toBe('egg');
      expect(slot.ready).toBe(0);
      expect(slot.mastered).toBe(0);
      expect(slot.total).toBe(10);
      expect(slot.info.table).toBe(slot.table);
    }
    expect(collection.nextRecommended).toBe(2);
  });

  it('cada tabla pasa de huevo a dragón solo cuando está marcado como nacida', () => {
    for (let table = 1; table <= 10; table += 1) {
      const state = createFreshProgress();
      setAllBoxes(state, table, 2);
      expect(deriveSlotForTable(state, table)?.state).toBe('egg');
      expect(deriveSlotForTable(state, table)?.ready).toBe(10);

      markHatched(state, table);
      const slot = deriveSlotForTable(state, table);
      expect(slot?.state).toBe('hatched');
      expect(slot?.mastered).toBe(0);
      expect(deriveCollection(state).hatchedCount).toBe(1);
      // las demás siguen siendo huevo
      expect(deriveCollection(state).slots.filter((s) => s.state === 'hatched')).toHaveLength(1);
    }
  });

  it('cuenta huevos listos (caja >= 2) y dominados (caja >= 4) por separado', () => {
    const state = createFreshProgress();
    const facts = factsForTable(3);
    for (let i = 0; i < 3; i += 1) {
      state.facts[facts[i].id] = { box: 4, attempts: 4, correct: 4 };
    }
    state.facts[facts[3].id] = { box: 2, attempts: 2, correct: 2 };
    for (let i = 4; i < 7; i += 1) {
      state.facts[facts[i].id] = { box: 5, attempts: 5, correct: 5 };
    }
    const slot = deriveSlotForTable(state, 3);
    expect(slot?.ready).toBe(7);
    expect(slot?.mastered).toBe(6);
  });

  it('las tablas distintas de ×3 también muestran su progreso real', () => {
    const state = createFreshProgress();
    setAllBoxes(state, 2, 5);
    markHatched(state, 2);
    recordSession(state, 2);
    const collection = deriveCollection(state);
    const slot2 = collection.slots.find((slot) => slot.table === 2);
    expect(slot2?.state).toBe('hatched');
    expect(slot2?.ready).toBe(10);
    expect(slot2?.mastered).toBe(10);
    expect(collection.hatchedCount).toBe(1);
    expect(collection.slots.find((slot) => slot.table === 3)?.state).toBe('egg');
  });

  it('siguiente recomendado: primera tabla del orden aún sin eclosionar', () => {
    const state = createFreshProgress();
    expect(RECOMMENDED_ORDER).toEqual([2, 5, 10, 1, 3, 4, 6, 7, 8, 9]);
    expect(nextRecommendedTable(state)).toBe(2);
    markHatched(state, 2);
    expect(nextRecommendedTable(state)).toBe(5);
    markHatched(state, 5);
    markHatched(state, 10);
    expect(nextRecommendedTable(state)).toBe(1);
    // Eclosionar ×7 (fuera de orden) no cambia el siguiente recomendado.
    markHatched(state, 7);
    expect(nextRecommendedTable(state)).toBe(1);
    for (const table of [1, 3, 4, 6, 8, 9]) markHatched(state, table);
    expect(nextRecommendedTable(state)).toBeNull();
    expect(deriveCollection(state).nextRecommended).toBeNull();
    expect(deriveCollection(state).hatchedCount).toBe(10);
  });

  it('derivar la colección no modifica el progreso', () => {
    const state = createFreshProgress();
    recordAttempt(state, factsForTable(7)[0], 'correct');
    recordAttempt(state, factsForTable(7)[1], 'correct');
    recordAttempt(state, factsForTable(7)[1], 'correct');
    markHatched(state, 7);
    const snapshot = JSON.stringify(state);
    deriveCollection(state);
    nextRecommendedTable(state);
    deriveSlotForTable(state, 3);
    deriveSlotForTable(state, 7);
    expect(JSON.stringify(state)).toBe(snapshot);
  });

  it('una tabla inexistente no tiene ranura', () => {
    expect(deriveSlotForTable(createFreshProgress(), 0)).toBeUndefined();
    expect(deriveSlotForTable(createFreshProgress(), 11)).toBeUndefined();
  });

  it('cada ranura enlaza con los metadatos de su tabla', () => {
    const collection = deriveCollection(createFreshProgress());
    for (const slot of collection.slots) {
      expect(slot.info.table).toBe(slot.table);
    }
  });
});
