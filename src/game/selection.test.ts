import { describe, expect, it } from 'vitest';
import { factsForTable, type Fact } from './facts';
import { seededRng } from './session';
import { presentBoxes, selectFact, shuffle } from './selection';

const table3 = factsForTable(3);

function boxesFrom(map: Record<string, number>): (fact: Fact) => number {
  return (fact) => map[fact.id] ?? 1;
}

describe('selectFact (selección adaptativa)', () => {
  it('nunca repite el mismo hecho dos veces seguidas', () => {
    const rng = seededRng(1234);
    let lastId: string | null = null;
    for (let i = 0; i < 2000; i += 1) {
      const fact = selectFact(table3, () => 1 + (i % 5), lastId, rng);
      expect(fact.id).not.toBe(lastId);
      lastId = fact.id;
    }
  });

  it('también evita repetir cuando el hecho anterior es el único de la caja más baja', () => {
    const rng = seededRng(77);
    const boxes: Record<string, number> = {};
    for (const fact of table3) boxes[fact.id] = 5;
    boxes['3x4'] = 1;
    let lastId: string | null = '3x4';
    const counts = new Map<string, number>();
    for (let i = 0; i < 500; i += 1) {
      const fact = selectFact(table3, boxesFrom(boxes), lastId, rng);
      expect(fact.id).not.toBe(lastId);
      lastId = fact.id;
      counts.set(fact.id, (counts.get(fact.id) ?? 0) + 1);
    }
    expect(counts.get('3x4') ?? 0).toBeGreaterThan(0);
    expect(counts.size).toBeGreaterThan(1);
  });

  it('elige sobre todo de las cajas más bajas', () => {
    const rng = seededRng(2026);
    const boxes: Record<string, number> = {};
    for (const fact of table3) boxes[fact.id] = 5;
    boxes['3x7'] = 1;
    let lowest = 0;
    const total = 1000;
    for (let i = 0; i < total; i += 1) {
      const fact = selectFact(table3, boxesFrom(boxes), null, rng);
      if (fact.id === '3x7') lowest += 1;
    }
    // Con un solo hecho en caja 1 y nueve en caja 5, la mayoría viene de la caja 1.
    expect(lowest / total).toBeGreaterThan(0.8);
    // Pero también hay repaso de cajas altas.
    expect(lowest).toBeLessThan(total);
    expect(total - lowest).toBeGreaterThan(20);
  });

  it('con un solo hecho en la caja más baja alterna con repaso sin repetirse', () => {
    const rng = seededRng(2027);
    const boxes: Record<string, number> = {};
    for (const fact of table3) boxes[fact.id] = 5;
    boxes['3x7'] = 1;
    let lowest = 0;
    let lastId: string | null = null;
    const total = 1000;
    for (let i = 0; i < total; i += 1) {
      const fact = selectFact(table3, boxesFrom(boxes), lastId, rng);
      expect(fact.id).not.toBe(lastId);
      if (fact.id === '3x7') lowest += 1;
      lastId = fact.id;
    }
    // Tras responder 3x7, el siguiente debe ser de repaso; luego 3x7 vuelve a estar disponible.
    expect(lowest / total).toBeGreaterThan(0.4);
    expect(lowest / total).toBeLessThan(0.7);
  });

  it('deja algo de repaso cuando hay hechos en cajas altas', () => {
    const rng = seededRng(99);
    const boxes: Record<string, number> = {};
    for (const fact of table3) boxes[fact.id] = 1;
    boxes['3x10'] = 5;
    boxes['3x9'] = 4;
    let review = 0;
    let lastId: string | null = null;
    for (let i = 0; i < 1000; i += 1) {
      const fact = selectFact(table3, boxesFrom(boxes), lastId, rng);
      if (fact.id === '3x10' || fact.id === '3x9') review += 1;
      lastId = fact.id;
    }
    expect(review).toBeGreaterThan(10);
    expect(review / 1000).toBeLessThan(0.4);
  });

  it('con cajas 1..5 presentes favorece las más bajas', () => {
    const rng = seededRng(5);
    const boxes: Record<string, number> = {
      '3x1': 1,
      '3x2': 1,
      '3x3': 2,
      '3x4': 2,
      '3x5': 3,
      '3x6': 3,
      '3x7': 4,
      '3x8': 4,
      '3x9': 5,
      '3x10': 5,
    };
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let lastId: string | null = null;
    for (let i = 0; i < 3000; i += 1) {
      const fact = selectFact(table3, boxesFrom(boxes), lastId, rng);
      counts[boxes[fact.id]] += 1;
      lastId = fact.id;
    }
    expect(counts[1]).toBeGreaterThan(counts[2]);
    expect(counts[2]).toBeGreaterThan(counts[3]);
    expect(counts[3]).toBeGreaterThan(counts[4]);
    expect(counts[4]).toBeGreaterThan(counts[5]);
    expect(counts[1] / 3000).toBeGreaterThan(0.45);
    expect(counts[5]).toBeGreaterThan(0);
  });

  it('es determinista con el mismo rng inyectado', () => {
    const boxes: Record<string, number> = {};
    table3.forEach((fact, index) => {
      boxes[fact.id] = (index % 5) + 1;
    });
    const sequence = (seed: number): string[] => {
      const rng = seededRng(seed);
      const out: string[] = [];
      let lastId: string | null = null;
      for (let i = 0; i < 50; i += 1) {
        const fact = selectFact(table3, boxesFrom(boxes), lastId, rng);
        out.push(fact.id);
        lastId = fact.id;
      }
      return out;
    };
    expect(sequence(42)).toEqual(sequence(42));
    expect(sequence(42)).not.toEqual(sequence(43));
  });

  it('con un solo hecho lo devuelve aunque sea el último', () => {
    const only = table3[0];
    const fact = selectFact([only], () => 1, only.id, seededRng(1));
    expect(fact.id).toBe(only.id);
  });

  it('lanza error si no hay hechos', () => {
    expect(() => selectFact([], () => 1, null)).toThrow();
  });

  it('tolera rng que devuelve valores límite', () => {
    const fact = selectFact(table3, () => 1, null, () => 1);
    expect(table3).toContain(fact);
    const fact2 = selectFact(table3, () => 1, null, () => -3);
    expect(table3).toContain(fact2);
  });

  it('funciona con cualquier tabla (×1, ×2, ×10): solo devuelve hechos de esa tabla', () => {
    for (const table of [1, 2, 5, 10]) {
      const facts = factsForTable(table);
      const rng = seededRng(100 + table);
      let lastId: string | null = null;
      const seen = new Set<string>();
      for (let i = 0; i < 300; i += 1) {
        const fact = selectFact(facts, () => 1 + (i % 5), lastId, rng);
        expect(fact.a).toBe(table);
        expect(fact.id).not.toBe(lastId);
        seen.add(fact.id);
        lastId = fact.id;
      }
      expect(seen.size).toBe(10);
    }
  });
});

describe('utilidades de selección', () => {
  it('shuffle es una permutación y es determinista con semilla', () => {
    const rng = seededRng(8);
    const mixed = shuffle(table3, rng);
    expect([...mixed].sort((a, b) => a.b - b.b)).toEqual(table3);
    expect(shuffle(table3, seededRng(8))).toEqual(mixed);
  });

  it('presentBoxes devuelve las cajas presentes ordenadas', () => {
    const boxes: Record<string, number> = {};
    table3.forEach((fact, index) => {
      boxes[fact.id] = [5, 1, 3, 1, 5, 2, 4, 1, 3, 5][index];
    });
    expect(presentBoxes(table3, boxesFrom(boxes))).toEqual([1, 2, 3, 4, 5]);
  });
});
