import { describe, expect, it } from 'vitest';
import { buildableFactsForTable } from './facts';
import {
  MAX_EGGS_PER_CRATE,
  addEgg,
  buildHints,
  canAddEgg,
  canRemoveEgg,
  canUndo,
  createBuildBoard,
  eggsInNest,
  evaluateBuild,
  placedEggs,
  removeEgg,
  undoLastEgg,
} from './build';

function distribute(a: number, b: number, counts?: number[]) {
  let board = createBuildBoard(a);
  const target = counts ?? Array.from({ length: a }, () => b);
  for (let c = 0; c < a; c += 1) {
    for (let i = 0; i < target[c]; i += 1) board = addEgg(board, c, b);
  }
  return board;
}

describe('Construir: tablero de reparto (nido → cajas)', () => {
  it('empieza con a cajas vacías y todos los huevos en el nido', () => {
    const board = createBuildBoard(3);
    expect(board.counts).toEqual([0, 0, 0]);
    expect(board.history).toEqual([]);
    expect(placedEggs(board)).toBe(0);
    expect(eggsInNest(board, 4)).toBe(12);
    expect(eggsInNest(board, 1)).toBe(3);
  });

  it('añadir mueve un huevo del nido a la caja y bloquea cuando el nido está vacío', () => {
    let board = createBuildBoard(2);
    board = addEgg(board, 1, 3);
    board = addEgg(board, 1, 3);
    board = addEgg(board, 0, 3);
    expect(board.counts).toEqual([1, 2]);
    expect(board.history).toEqual([1, 1, 0]);
    expect(eggsInNest(board, 3)).toBe(3);
    board = addEgg(board, 0, 3);
    board = addEgg(board, 0, 3);
    board = addEgg(board, 1, 3);
    expect(board.counts).toEqual([3, 3]);
    expect(eggsInNest(board, 3)).toBe(0);
    // Nido vacío: no se puede añadir más.
    expect(canAddEgg(board, 0, 3)).toBe(false);
    expect(addEgg(board, 0, 3)).toBe(board);
    expect(placedEggs(board)).toBe(6);
  });

  it('no bloquea al llegar a b: se puede pasar de b mientras queden huevos en el nido', () => {
    let board = createBuildBoard(2);
    for (let i = 0; i < 4; i += 1) board = addEgg(board, 0, 2);
    expect(board.counts).toEqual([4, 0]);
    expect(eggsInNest(board, 2)).toBe(0);
    expect(evaluateBuild(board.counts, 2).exact).toBe(false);
    expect(evaluateBuild(board.counts, 2).crates[0]).toMatchObject({ kind: 'over', extra: 2 });
    expect(evaluateBuild(board.counts, 2).crates[1]).toMatchObject({ kind: 'short', missing: 2 });
  });

  it('tope de 10 huevos por caja aunque queden huevos en el nido (×2 con b=10)', () => {
    let board = createBuildBoard(2);
    for (let i = 0; i < 12; i += 1) board = addEgg(board, 0, 10);
    expect(board.counts[0]).toBe(MAX_EGGS_PER_CRATE);
    expect(board.counts[0]).toBe(10);
    expect(canAddEgg(board, 0, 10)).toBe(false);
    expect(eggsInNest(board, 10)).toBe(10);
    board = addEgg(board, 1, 10);
    expect(board.counts).toEqual([10, 1]);
  });

  it('ignora cajas inexistentes o parámetros inválidos sin romperse', () => {
    const board = createBuildBoard(3);
    expect(addEgg(board, -1, 4)).toBe(board);
    expect(addEgg(board, 3, 4)).toBe(board);
    expect(addEgg(board, 1.5, 4)).toBe(board);
    expect(canRemoveEgg(board, 0)).toBe(false);
    expect(removeEgg(board, 0)).toBe(board);
    expect(canUndo(board)).toBe(false);
    expect(undoLastEgg(board)).toBe(board);
  });

  it('tocar un huevo de una caja lo devuelve al nido', () => {
    let board = distribute(3, 4, [5, 4, 3]);
    expect(eggsInNest(board, 4)).toBe(0);
    board = removeEgg(board, 0);
    expect(board.counts).toEqual([4, 4, 3]);
    expect(eggsInNest(board, 4)).toBe(1);
    expect(placedEggs(board)).toBe(11);
    // Quita la colocación más reciente de esa caja: deshacer devuelve el de la caja 3.
    board = undoLastEgg(board);
    expect(board.counts).toEqual([4, 4, 2]);
    expect(eggsInNest(board, 4)).toBe(2);
    expect(canRemoveEgg(board, 2)).toBe(true);
    board = removeEgg(board, 2);
    board = removeEgg(board, 2);
    expect(board.counts).toEqual([4, 4, 0]);
    expect(canRemoveEgg(board, 2)).toBe(false);
    expect(removeEgg(board, 2)).toBe(board);
  });

  it('deshacer devuelve el último huevo colocado, esté donde esté', () => {
    let board = createBuildBoard(3);
    board = addEgg(board, 0, 4);
    board = addEgg(board, 2, 4);
    board = addEgg(board, 0, 4);
    expect(board.counts).toEqual([2, 0, 1]);
    expect(board.history).toEqual([0, 2, 0]);
    board = undoLastEgg(board);
    expect(board.counts).toEqual([1, 0, 1]);
    expect(board.history).toEqual([0, 2]);
    board = undoLastEgg(board);
    expect(board.counts).toEqual([1, 0, 0]);
    board = undoLastEgg(board);
    expect(board.counts).toEqual([0, 0, 0]);
    expect(canUndo(board)).toBe(false);
    board = undoLastEgg(board);
    expect(board.counts).toEqual([0, 0, 0]);
  });

  it('después de un reparto incorrecto se puede arreglar devolviendo y volviendo a colocar', () => {
    // 3×4: [5, 5, 2] → devolver 1 de caja 1 y 1 de caja 2, añadir a caja 3.
    let board = distribute(3, 4, [5, 5, 2]);
    expect(evaluateBuild(board.counts, 4).exact).toBe(false);
    board = removeEgg(board, 0);
    board = removeEgg(board, 1);
    expect(eggsInNest(board, 4)).toBe(2);
    board = addEgg(board, 2, 4);
    board = addEgg(board, 2, 4);
    expect(board.counts).toEqual([4, 4, 4]);
    expect(eggsInNest(board, 4)).toBe(0);
    expect(evaluateBuild(board.counts, 4).exact).toBe(true);
  });
});

describe('Construir: evaluación del reparto', () => {
  it('detecta reparto exacto, cajas cortas, pasadas y listas', () => {
    const exact = evaluateBuild([3, 3, 3], 3);
    expect(exact).toMatchObject({ target: 9, placed: 9, nestLeft: 0, exact: true });
    expect(exact.shortCrates).toEqual([]);
    expect(exact.overCrates).toEqual([]);
    expect(exact.readyCrates).toEqual([0, 1, 2]);
    expect(exact.crates.every((crate) => crate.kind === 'exact')).toBe(true);

    const mixed = evaluateBuild([5, 2, 3, 2], 3);
    expect(mixed.exact).toBe(false);
    expect(mixed.target).toBe(12);
    expect(mixed.placed).toBe(12);
    expect(mixed.shortCrates).toEqual([1, 3]);
    expect(mixed.overCrates).toEqual([0]);
    expect(mixed.readyCrates).toEqual([2]);
    expect(mixed.crates[0]).toMatchObject({ index: 0, count: 5, kind: 'over', extra: 2, missing: 0 });
    expect(mixed.crates[1]).toMatchObject({ index: 1, count: 2, kind: 'short', missing: 1, extra: 0 });
    expect(mixed.crates[2]).toMatchObject({ index: 2, count: 3, kind: 'exact', missing: 0, extra: 0 });
  });

  it('un reparto a medias no es exacto y conserva huevos en el nido', () => {
    const partial = evaluateBuild([3, 1], 3);
    expect(partial.exact).toBe(false);
    expect(partial.placed).toBe(4);
    expect(partial.target).toBe(6);
    expect(partial.nestLeft).toBe(2);
    expect(partial.readyCrates).toEqual([0]);
  });

  it('b=1: cada caja lista con 1 huevo; pasarse deja otra corta', () => {
    const exact = evaluateBuild([1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 1);
    expect(exact.exact).toBe(true);
    expect(exact.readyCrates).toHaveLength(10);
    const wrong = evaluateBuild([2, 0, 1, 1, 1, 1, 1, 1, 1, 1], 1);
    expect(wrong.exact).toBe(false);
    expect(wrong.overCrates).toEqual([0]);
    expect(wrong.shortCrates).toEqual([1]);
    expect(wrong.crates[0].extra).toBe(1);
    expect(wrong.crates[1].missing).toBe(1);
  });
});

describe('Construir: pistas suaves al vaciarse el nido', () => {
  it('reparto exacto no genera pistas', () => {
    expect(buildHints(evaluateBuild([4, 4, 4], 4))).toEqual([]);
  });

  it('dos cajas mal (1–3): pistas por caja existentes + devolver al nido', () => {
    // 3×4: [5, 4, 3] → caja 1 sobra 1, caja 3 falta 1.
    expect(buildHints(evaluateBuild([5, 4, 3], 4))).toEqual([
      { kind: 'over', crate: 1, n: 1 },
      { kind: 'short', crate: 3, n: 1 },
      { kind: 'returnEgg' },
    ]);
    // 2×5: [2, 8] → caja 1 falta 3, caja 2 sobran 3.
    expect(buildHints(evaluateBuild([2, 8], 5))).toEqual([
      { kind: 'short', crate: 1, n: 3 },
      { kind: 'over', crate: 2, n: 3 },
      { kind: 'returnEgg' },
    ]);
  });

  it('tres o más cajas mal usa pistas genéricas (cualquier número de cajas)', () => {
    // 3×4: [5, 5, 2] → 3 cajas mal.
    expect(buildHints(evaluateBuild([5, 5, 2], 4))).toEqual([
      { kind: 'anyShort' },
      { kind: 'anyOver' },
      { kind: 'returnEgg' },
    ]);
    // 4×3: [4, 4, 2, 2] → 4 cajas mal (incluye cajas 4–10).
    expect(buildHints(evaluateBuild([4, 4, 2, 2], 3))).toEqual([
      { kind: 'anyShort' },
      { kind: 'anyOver' },
      { kind: 'returnEgg' },
    ]);
  });

  it('cajas 4–10 usan pistas genéricas aunque solo haya dos cajas mal', () => {
    // 10×3: caja 1 corta 1, caja 10 pasada 1.
    const counts = [2, 3, 3, 3, 3, 3, 3, 3, 3, 4];
    expect(buildHints(evaluateBuild(counts, 3))).toEqual([
      { kind: 'anyShort' },
      { kind: 'anyOver' },
      { kind: 'returnEgg' },
    ]);
    // 5×4: caja 1 corta 1, caja 5 pasada 1.
    expect(buildHints(evaluateBuild([3, 4, 4, 4, 5], 4))).toEqual([
      { kind: 'anyShort' },
      { kind: 'anyOver' },
      { kind: 'returnEgg' },
    ]);
  });

  it('si una caja 1–3 tiene más de 5 huevos de sobra usa pista genérica', () => {
    // 4×2: [8, 0, 0, 0] → caja 1 sobra 6.
    expect(buildHints(evaluateBuild([8, 0, 0, 0], 2))).toEqual([
      { kind: 'anyShort' },
      { kind: 'anyOver' },
      { kind: 'returnEgg' },
    ]);
  });

  it('sin cajas pasadas (caso teórico) no hace falta devolver huevos', () => {
    // 3 cajas cortas y ninguna pasada → genérica solo de faltar.
    expect(buildHints(evaluateBuild([0, 0, 0], 3))).toEqual([{ kind: 'anyShort' }]);
    // 2 cajas cortas (1–3) → pistas por caja sin returnEgg.
    expect(buildHints(evaluateBuild([1, 2, 3], 3))).toEqual([
      { kind: 'short', crate: 1, n: 2 },
      { kind: 'short', crate: 2, n: 1 },
    ]);
  });

  it('todos los hechos construibles (a × b ≤ 36) se reparten exactos y detectan error', () => {
    let checked = 0;
    for (let table = 1; table <= 10; table += 1) {
      for (const fact of buildableFactsForTable(table)) {
        const a = fact.a;
        const b = fact.b;
        expect(a * b).toBeLessThanOrEqual(36);
        const board = distribute(a, b);
        expect(eggsInNest(board, b)).toBe(0);
        const evaluation = evaluateBuild(board.counts, b);
        expect(evaluation.exact, fact.id).toBe(true);
        expect(evaluation.readyCrates).toHaveLength(a);

        // Reparto incorrecto: quitar 1 de la primera caja y ponerlo en la última.
        // Con b = 10 (tope por caja) y el nido vacío cualquier reparto es exacto.
        if (a >= 2 && b < MAX_EGGS_PER_CRATE) {
          let wrong = removeEgg(board, 0);
          wrong = addEgg(wrong, a - 1, b);
          const hintEval = evaluateBuild(wrong.counts, b);
          expect(hintEval.exact, fact.id).toBe(false);
          const hints = buildHints(hintEval);
          expect(hints.length, fact.id).toBeGreaterThan(0);
          expect(hints.some((hint) => hint.kind === 'anyShort' || hint.kind === 'short'), fact.id).toBe(true);
          expect(hints.some((hint) => hint.kind === 'anyOver' || hint.kind === 'over'), fact.id).toBe(true);
          expect(hints[hints.length - 1], fact.id).toEqual({ kind: 'returnEgg' });
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
  });
});
