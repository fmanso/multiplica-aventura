import { describe, expect, it } from 'vitest';
import {
  BOX_MAX,
  BOX_MIN,
  BUILD_PRODUCT_LIMIT,
  MASTERED_BOX,
  READY_BOX,
  allFacts,
  buildableFactsForTable,
  factKey,
  factsForTable,
  isBuildable,
  isMastered,
  isReady,
  isTableMastered,
  isTableReady,
  nextBox,
} from './facts';

describe('facts', () => {
  it('genera los 100 hechos de las tablas 1..10', () => {
    const facts = allFacts();
    expect(facts).toHaveLength(100);
    const ids = new Set(facts.map((fact) => fact.id));
    expect(ids.size).toBe(100);
    for (const fact of facts) {
      expect(fact.product).toBe(fact.a * fact.b);
      expect(fact.id).toBe(factKey(fact.a, fact.b));
    }
  });

  it('la tabla del 3 tiene 10 hechos en orden', () => {
    const facts = factsForTable(3);
    expect(facts.map((fact) => fact.id)).toEqual([
      '3x1',
      '3x2',
      '3x3',
      '3x4',
      '3x5',
      '3x6',
      '3x7',
      '3x8',
      '3x9',
      '3x10',
    ]);
    expect(facts.map((fact) => fact.product)).toEqual([3, 6, 9, 12, 15, 18, 21, 24, 27, 30]);
  });

  it('devuelve lista vacía para tablas fuera de rango', () => {
    expect(factsForTable(0)).toEqual([]);
    expect(factsForTable(11)).toEqual([]);
    expect(factsForTable(2.5)).toEqual([]);
  });
});

describe('nextBox (Leitner 1..5)', () => {
  it('acierto sin pista sube una caja y tope en 5', () => {
    expect(nextBox(1, 'correct')).toBe(2);
    expect(nextBox(2, 'correct')).toBe(3);
    expect(nextBox(3, 'correct')).toBe(4);
    expect(nextBox(4, 'correct')).toBe(5);
    expect(nextBox(5, 'correct')).toBe(5);
  });

  it('acierto con pista deja la caja igual', () => {
    for (let box = 1; box <= 5; box += 1) {
      expect(nextBox(box, 'correct-with-hint')).toBe(box);
    }
  });

  it('fallo baja la caja a 1', () => {
    for (let box = 1; box <= 5; box += 1) {
      expect(nextBox(box, 'wrong')).toBe(1);
    }
  });

  it('normaliza cajas fuera de rango', () => {
    expect(nextBox(0, 'correct')).toBe(2);
    expect(nextBox(99, 'correct')).toBe(5);
    expect(nextBox(Number.NaN, 'correct-with-hint')).toBe(1);
  });

  it('constantes del modelo', () => {
    expect([BOX_MIN, BOX_MAX, READY_BOX, MASTERED_BOX]).toEqual([1, 5, 2, 4]);
  });
});

describe('preparado, dominado y eclosión', () => {
  it('listo desde caja 2 y dominado desde caja 4', () => {
    expect(isReady(1)).toBe(false);
    expect(isReady(2)).toBe(true);
    expect(isMastered(3)).toBe(false);
    expect(isMastered(4)).toBe(true);
    expect(isMastered(5)).toBe(true);
  });

  it('una tabla está lista cuando sus 10 hechos llegan a caja 2', () => {
    const boxes = new Map<string, number>();
    for (const fact of factsForTable(3)) boxes.set(fact.id, 1);
    const boxOf = (fact: { id: string }): number => boxes.get(fact.id) ?? 1;
    expect(isTableReady(boxOf, 3)).toBe(false);
    for (const fact of factsForTable(3)) boxes.set(fact.id, 2);
    expect(isTableReady(boxOf, 3)).toBe(true);
    expect(isTableMastered(boxOf, 3)).toBe(false);
    boxes.set('3x4', 1);
    expect(isTableReady(boxOf, 3)).toBe(false);
  });

  it('la maestría de tabla exige los 10 hechos en caja 4+', () => {
    const boxes = new Map<string, number>();
    for (const fact of factsForTable(3)) boxes.set(fact.id, 4);
    const boxOf = (fact: { id: string }): number => boxes.get(fact.id) ?? 1;
    expect(isTableMastered(boxOf, 3)).toBe(true);
    boxes.set('3x10', 3);
    expect(isTableMastered(boxOf, 3)).toBe(false);
  });

  it('preparado y maestría funcionan para cualquier tabla (×2, ×7, ×10)', () => {
    for (const table of [2, 7, 10]) {
      const boxes = new Map<string, number>();
      for (const fact of factsForTable(table)) boxes.set(fact.id, 2);
      const boxOf = (fact: { id: string }): number => boxes.get(fact.id) ?? 1;
      expect(isTableReady(boxOf, table)).toBe(true);
      expect(isTableMastered(boxOf, table)).toBe(false);
      for (const fact of factsForTable(table)) boxes.set(fact.id, 4);
      expect(isTableMastered(boxOf, table)).toBe(true);
      boxes.set(`${table}x5`, 2);
      expect(isTableMastered(boxOf, table)).toBe(false);
      expect(isTableReady(boxOf, table)).toBe(true);
    }
  });

  it('Construir solo admite hechos con producto ≤ 36', () => {
    expect(BUILD_PRODUCT_LIMIT).toBe(36);
    expect(isBuildable(factsForTable(6)[5])).toBe(true); // 6×6 = 36
    expect(isBuildable(factsForTable(6)[6])).toBe(false); // 6×7 = 42
    expect(isBuildable(factsForTable(4)[8])).toBe(true); // 4×9 = 36
    expect(isBuildable(factsForTable(4)[9])).toBe(false); // 4×10 = 40
    expect(isBuildable(factsForTable(1)[9])).toBe(true); // 1×10 = 10
    expect(isBuildable(factsForTable(10)[2])).toBe(true); // 10×3 = 30
    expect(isBuildable(factsForTable(10)[3])).toBe(false); // 10×4 = 40
    expect(buildableFactsForTable(10)).toHaveLength(3);
    expect(buildableFactsForTable(1)).toHaveLength(10);
    expect(buildableFactsForTable(8)).toHaveLength(4);
    expect(buildableFactsForTable(0)).toEqual([]);
  });
});
