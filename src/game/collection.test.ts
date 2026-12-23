import { describe, expect, it } from 'vitest';
import { deriveCollection, deriveSlotForTable } from './collection';
import { factsForTable } from './facts';
import {
  createFreshProgress,
  markHatched,
  recordAttempt,
  recordSession,
  type ProgressState,
} from './progress';

function setAllBoxes(state: ProgressState, table: number, box: number): void {
  for (const fact of factsForTable(table)) {
    state.facts[fact.id] = { box, attempts: box, correct: box };
  }
}

describe('estado de la colección (guardería)', () => {
  it('con progreso nuevo hay 10 ranuras: ×3 es huevo y las demás están bloqueadas', () => {
    const collection = deriveCollection(createFreshProgress());
    expect(collection.slots).toHaveLength(10);
    expect(collection.hatchedCount).toBe(0);
    for (const slot of collection.slots) {
      if (slot.table === 3) {
        expect(slot.state).toBe('egg');
        expect(slot.ready).toBe(0);
        expect(slot.mastered).toBe(0);
      } else {
        expect(slot.state).toBe('locked');
      }
      expect(slot.total).toBe(10);
    }
  });

  it('×3 pasa de huevo a dragón solo cuando está marcado como nacido', () => {
    const state = createFreshProgress();
    setAllBoxes(state, 3, 2);
    expect(deriveSlotForTable(state, 3)?.state).toBe('egg');
    expect(deriveSlotForTable(state, 3)?.ready).toBe(10);

    markHatched(state, 3);
    const slot = deriveSlotForTable(state, 3);
    expect(slot?.state).toBe('hatched');
    expect(slot?.mastered).toBe(0);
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
    // 0..2 caja 4, 3 caja 2, 4..6 caja 5, 7..9 caja 1 → 7 listos y 6 dominados.
    const slot = deriveSlotForTable(state, 3);
    expect(slot?.ready).toBe(7);
    expect(slot?.mastered).toBe(6);
  });

  it('las tablas que no son ×3 permanecen bloqueadas aunque tengan progreso', () => {
    const state = createFreshProgress();
    setAllBoxes(state, 2, 5);
    markHatched(state, 2);
    recordSession(state);
    const collection = deriveCollection(state);
    const slot2 = collection.slots.find((slot) => slot.table === 2);
    expect(slot2?.state).toBe('locked');
    expect(slot2?.ready).toBe(10);
    expect(slot2?.mastered).toBe(10);
    expect(collection.hatchedCount).toBe(0);
  });

  it('hatchedCount cuenta los dragones nacidos (×3 en M2)', () => {
    const state = createFreshProgress();
    markHatched(state, 3);
    expect(deriveCollection(state).hatchedCount).toBe(1);
  });

  it('derivar la colección no modifica el progreso', () => {
    const state = createFreshProgress();
    recordAttempt(state, factsForTable(3)[0], 'correct');
    recordAttempt(state, factsForTable(3)[1], 'correct');
    recordAttempt(state, factsForTable(3)[1], 'correct');
    markHatched(state, 3);
    const snapshot = JSON.stringify(state);
    deriveCollection(state);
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
      expect(slot.info.playable).toBe(slot.table === 3);
    }
  });
});
