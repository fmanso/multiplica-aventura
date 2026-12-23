import { describe, expect, it } from 'vitest';
import {
  BUILD_PRODUCT_LIMIT,
  allFacts,
  buildableFactsForTable,
  factsForTable,
  isBuildable,
  isTableMastered,
  isTableReady,
} from './facts';
import {
  boxOf,
  createFreshProgress,
  isHatched,
  markHatched,
  recordAttempt,
  recordSession,
  tableProgressOf,
  type ProgressState,
} from './progress';
import {
  BUILD_COUNT,
  RECALL_COUNT,
  SessionEngine,
  makeOptions,
  planBuildFacts,
  seededRng,
} from './session';

function allBoxes(state: ProgressState, table: number, box: number): void {
  for (const fact of factsForTable(table)) {
    state.facts[fact.id] = { box, attempts: 0, correct: 0 };
  }
}

function runPerfectSession(state: ProgressState, table: number, seed = 1) {
  const engine = new SessionEngine(state, table, seededRng(seed));
  engine.skipVer();
  while (engine.completeBuild()) {
    // construir
  }
  for (let i = 0; i < RECALL_COUNT; i += 1) {
    const fact = engine.currentFact!;
    engine.answer(fact.product);
    engine.nextQuestion();
  }
  return engine.finish();
}

describe('Construir: elegibilidad a × b ≤ 36', () => {
  it('la regla es producto ≤ 36', () => {
    expect(BUILD_PRODUCT_LIMIT).toBe(36);
    for (const fact of allFacts()) {
      expect(isBuildable(fact)).toBe(fact.product <= 36);
    }
  });

  it('cada tabla tiene sus hechos construibles correctos', () => {
    const expectedCounts: Record<number, number> = {
      1: 10, // 1×1..1×10
      2: 10, // 2×1..2×10 (máx 20)
      3: 10, // 3×1..3×10 (máx 30)
      4: 9, // 4×10=40 fuera
      5: 7, // 5×1..5×7=35
      6: 6, // 6×1..6×6=36
      7: 5, // 7×1..7×5=35
      8: 4, // 8×1..8×4=32
      9: 4, // 9×1..9×4=36
      10: 3, // 10×1..10×3=30
    };
    for (let table = 1; table <= 10; table += 1) {
      const buildable = buildableFactsForTable(table);
      expect(buildable).toHaveLength(expectedCounts[table]);
      expect(buildable.every((fact) => fact.a === table && fact.product <= 36)).toBe(true);
    }
    expect(buildableFactsForTable(4).some((fact) => fact.id === '4x10')).toBe(false);
    expect(buildableFactsForTable(10).map((fact) => fact.id)).toEqual(['10x1', '10x2', '10x3']);
  });

  it('plan de Construir de ×3 primera sesión: 3 hechos en orden amigable (3×1 … 3×3)', () => {
    const state = createFreshProgress();
    expect(BUILD_COUNT).toBe(3);
    expect(planBuildFacts(state, 3, seededRng(1)).map((f) => f.id)).toEqual(['3x1', '3x2', '3x3']);
  });

  it('plan de Construir por tabla: nunca incluye hechos > 36 y usa como máximo 3', () => {
    const state = createFreshProgress();
    expect(planBuildFacts(state, 2, seededRng(1)).map((f) => f.id)).toEqual(['2x1', '2x2', '2x3']);
    expect(planBuildFacts(state, 10, seededRng(1)).map((f) => f.id)).toEqual(['10x1', '10x2', '10x3']);
    expect(planBuildFacts(state, 7, seededRng(1)).map((f) => f.id)).toEqual(['7x1', '7x2', '7x3']);
    expect(planBuildFacts(state, 8, seededRng(1)).map((f) => f.id)).toEqual(['8x1', '8x2', '8x3']);
    for (let table = 1; table <= 10; table += 1) {
      const plan = planBuildFacts(state, table, seededRng(table + 10));
      expect(plan.length).toBe(Math.min(BUILD_COUNT, buildableFactsForTable(table).length));
      for (const fact of plan) {
        expect(fact.a).toBe(table);
        expect(fact.product).toBeLessThanOrEqual(36);
      }
    }
  });

  it('las 3 por sesión rotan y acaban cubriendo todos los hechos construibles de la tabla', () => {
    for (let table = 1; table <= 10; table += 1) {
      const state = createFreshProgress();
      const buildable = buildableFactsForTable(table);
      const seen = new Set<string>();
      const sessionsNeeded = Math.ceil(buildable.length / BUILD_COUNT);
      for (let round = 0; round < sessionsNeeded; round += 1) {
        const plan = planBuildFacts(state, table, seededRng(100 + table * 7 + round));
        expect(plan).toHaveLength(Math.min(BUILD_COUNT, buildable.length));
        for (const fact of plan) seen.add(fact.id);
        // Simula que esta sesión salió bien: los hechos construidos suben de caja.
        for (const fact of plan) state.facts[fact.id].box = Math.min(5, state.facts[fact.id].box + 1);
        recordSession(state, table);
      }
      expect([...seen].sort(), `tabla ×${table}`).toEqual(buildable.map((fact) => fact.id).sort());
    }
  });

  it('sesiones posteriores: primero las cajas más bajas (×3)', () => {
    const state = createFreshProgress();
    tableProgressOf(state, 3).sessions = 1;
    allBoxes(state, 3, 4);
    state.facts['3x8'].box = 1;
    state.facts['3x2'].box = 1;
    state.facts['3x5'].box = 3;
    state.facts['3x9'].box = 2;
    state.facts['3x1'].box = 3;
    const plan = planBuildFacts(state, 3, seededRng(3));
    expect(plan).toHaveLength(BUILD_COUNT);
    expect(plan.slice(0, 2).map((f) => f.id).sort()).toEqual(['3x2', '3x8']);
    expect(plan[2].id).toBe('3x9');
  });

  it('la primera sesión es por tabla: ×2 nueva no hereda las sesiones de ×3', () => {
    const state = createFreshProgress();
    recordSession(state, 3);
    expect(planBuildFacts(state, 2, seededRng(1)).map((f) => f.id)).toEqual(['2x1', '2x2', '2x3']);
  });

  it('es determinista con la misma semilla', () => {
    const state = createFreshProgress();
    tableProgressOf(state, 5).sessions = 2;
    const a = planBuildFacts(state, 5, seededRng(55)).map((f) => f.id);
    const b = planBuildFacts(state, 5, seededRng(55)).map((f) => f.id);
    expect(a).toEqual(b);
  });
});

describe('makeOptions (4 botones de respuesta) para todas las tablas', () => {
  it('para los 100 hechos y muchas semillas: 4 opciones únicas, positivas, con el producto', () => {
    for (const fact of allFacts()) {
      for (let seed = 1; seed <= 20; seed += 1) {
        const options = makeOptions(fact, seededRng(seed));
        expect(options, fact.id).toHaveLength(4);
        expect(new Set(options).size, fact.id).toBe(4);
        expect(options).toContain(fact.product);
        for (const option of options) {
          expect(Number.isInteger(option)).toBe(true);
          expect(option).toBeGreaterThan(0);
        }
      }
    }
  });

  it('incluye distractores verosímiles (cerca del producto o de la misma tabla)', () => {
    const fact = factsForTable(3)[3]; // 3 × 4 = 12
    for (let seed = 1; seed <= 40; seed += 1) {
      const options = makeOptions(fact, seededRng(seed));
      const others = options.filter((n) => n !== fact.product);
      const plausible = new Set([11, 13, 9, 15, 3, 6, 9, 15, 18, 21, 24, 27, 30]);
      for (const other of others) expect(plausible.has(other)).toBe(true);
    }
  });

  it('funciona también con hechos pequeños (1×1, 1×3, 3×1) sin opciones negativas ni repetidas', () => {
    for (const fact of [factsForTable(1)[0], factsForTable(1)[2], factsForTable(3)[0]]) {
      for (let seed = 1; seed <= 30; seed += 1) {
        const options = makeOptions(fact, seededRng(seed));
        expect(options).toHaveLength(4);
        expect(new Set(options).size).toBe(4);
        expect(Math.min(...options)).toBeGreaterThan(0);
        expect(options).toContain(fact.product);
      }
    }
  });
});

describe('SessionEngine: flujo Ver → Construir → Dominar → fin (cualquier tabla)', () => {
  it('×3 recorre las fases y hace 3 construcciones y 7 preguntas', () => {
    const state = createFreshProgress();
    const engine = new SessionEngine(state, 3, seededRng(10));
    expect(engine.table).toBe(3);
    expect(engine.phase).toBe('ver');
    expect(engine.verFacts.map((f) => f.id)).toEqual(engine.buildFacts.map((f) => f.id));
    expect(engine.verFacts).toHaveLength(BUILD_COUNT);

    for (let i = 0; i < BUILD_COUNT - 1; i += 1) expect(engine.advanceVer()).toBe(true);
    expect(engine.advanceVer()).toBe(false);
    expect(engine.phase).toBe('construir');

    let remaining = 0;
    while (engine.completeBuild()) remaining += 1;
    expect(remaining).toBe(BUILD_COUNT - 1);
    expect(engine.phase).toBe('dominar');
    expect(engine.currentFact).not.toBeNull();

    const asked: string[] = [];
    for (let i = 0; i < RECALL_COUNT; i += 1) {
      const fact = engine.currentFact;
      expect(fact).not.toBeNull();
      if (!fact) break;
      asked.push(fact.id);
      expect(engine.questionNumber).toBe(i + 1);
      const feedback = engine.answer(fact.product);
      expect(feedback.correct).toBe(true);
      expect(feedback.firstTry).toBe(true);
      expect(feedback.hintLevel).toBe(0);
      expect(feedback.lastQuestion).toBe(i === RECALL_COUNT - 1);
      const next = engine.nextQuestion();
      if (i < RECALL_COUNT - 1) {
        expect(next).not.toBeNull();
        expect(next?.id).not.toBe(fact.id);
      } else {
        expect(next).toBeNull();
      }
    }
    expect(asked).toHaveLength(RECALL_COUNT);
    for (let i = 1; i < asked.length; i += 1) {
      expect(asked[i]).not.toBe(asked[i - 1]);
    }
    const finish = engine.finish();
    expect(engine.phase).toBe('resumen');
    expect(state.sessions).toBe(1);
    expect(finish.sessions).toBe(1);
    expect(finish.table).toBe(3);
    expect(finish.tableSessions).toBe(1);
  });

  it('×10: 3 hechos en Construir (todos ≤ 36) y Dominar puede preguntar los 10 hechos', () => {
    const state = createFreshProgress();
    const engine = new SessionEngine(state, 10, seededRng(7));
    expect(engine.verFacts.map((f) => f.id)).toEqual(['10x1', '10x2', '10x3']);
    expect(engine.buildFacts.map((f) => f.id)).toEqual(['10x1', '10x2', '10x3']);
    engine.skipVer();
    while (engine.completeBuild()) {
      // construir 3
    }
    expect(engine.phase).toBe('dominar');
    // Con muchas semillas, Dominar debe poder sacar también hechos > 36 (10×7…).
    const seen = new Set<string>();
    for (let seed = 1; seed <= 120; seed += 1) {
      const state2 = createFreshProgress();
      const e = new SessionEngine(state2, 10, seededRng(seed));
      e.skipVer();
      while (e.completeBuild()) {
        // construir
      }
      seen.add(e.currentFact!.id);
      expect(e.currentFact!.a).toBe(10);
    }
    expect(seen.size).toBe(10);
    expect(seen.has('10x10')).toBe(true);
    expect(seen.has('10x7')).toBe(true);
  });

  it('cada tabla juega su propia sesión y Dominar solo pregunta hechos de su tabla', () => {
    for (let table = 1; table <= 10; table += 1) {
      const state = createFreshProgress();
      const engine = new SessionEngine(state, table, seededRng(table * 13));
      const buildable = buildableFactsForTable(table);
      expect(engine.verFacts.length).toBe(Math.min(BUILD_COUNT, buildable.length));
      expect(engine.buildFacts.length).toBe(Math.min(BUILD_COUNT, buildable.length));
      for (const fact of [...engine.verFacts, ...engine.buildFacts]) {
        expect(fact.a).toBe(table);
        expect(fact.product).toBeLessThanOrEqual(36);
      }
      engine.skipVer();
      let steps = 0;
      while (engine.completeBuild()) {
        steps += 1;
        if (steps > 20) throw new Error('bucle de Construir');
      }
      expect(engine.phase).toBe('dominar');
      for (let i = 0; i < RECALL_COUNT; i += 1) {
        const fact = engine.currentFact!;
        expect(fact.a).toBe(table);
        engine.answer(fact.product);
        engine.nextQuestion();
      }
      const finish = engine.finish();
      expect(finish.table).toBe(table);
      expect(tableProgressOf(state, table).sessions).toBe(1);
      expect(state.sessions).toBe(1);
    }
  });

  it('skipVer pasa directamente a Construir', () => {
    const state = createFreshProgress();
    const engine = new SessionEngine(state, 2, seededRng(2));
    engine.skipVer();
    expect(engine.phase).toBe('construir');
    expect(engine.currentVerFact).toBeNull();
    expect(engine.currentBuildFact?.id).toBe('2x1');
  });

  it('rechaza tablas fuera de rango', () => {
    const state = createFreshProgress();
    expect(() => new SessionEngine(state, 0)).toThrow();
    expect(() => new SessionEngine(state, 11)).toThrow();
    expect(() => new SessionEngine(state, 2.5)).toThrow();
  });

  it('fallo: caja a 1, sube la pista; acierto con pista no sube la caja', () => {
    const state = createFreshProgress();
    const engine = new SessionEngine(state, 3, seededRng(4));
    engine.skipVer();
    while (engine.completeBuild()) {
      // construir
    }
    const fact = engine.currentFact!;
    const product = fact.product;
    const wrongValue = product === 1 ? 2 : 1;

    const wrong1 = engine.answer(wrongValue);
    expect(wrong1.correct).toBe(false);
    expect(wrong1.hintLevel).toBe(1);
    expect(state.facts[fact.id].box).toBe(1);

    const wrong2 = engine.answer(wrongValue);
    expect(wrong2.hintLevel).toBe(2);
    const wrong3 = engine.answer(wrongValue);
    expect(wrong3.hintLevel).toBe(3);
    const wrong4 = engine.answer(wrongValue);
    expect(wrong4.hintLevel).toBe(3);
    expect(state.facts[fact.id].attempts).toBe(4);
    expect(state.facts[fact.id].correct).toBe(0);

    const good = engine.answer(product);
    expect(good.correct).toBe(true);
    expect(good.firstTry).toBe(false);
    expect(good.hintLevel).toBe(3);
    expect(state.facts[fact.id].box).toBe(1);
    expect(state.facts[fact.id].correct).toBe(1);
  });

  it('acierto sin pista sube la caja y acierto con pista la mantiene', () => {
    const state = createFreshProgress();
    allBoxes(state, 3, 3);
    state.facts['3x4'].box = 2;
    state.facts['3x6'].box = 5;
    const engine = new SessionEngine(state, 3, seededRng(6));
    engine.skipVer();
    while (engine.completeBuild()) {
      // construir
    }
    let sawHinted = false;
    let sawFirstTry = false;
    for (let i = 0; i < RECALL_COUNT; i += 1) {
      const fact = engine.currentFact!;
      const before = state.facts[fact.id].box;
      if (!sawHinted && i === 0) {
        engine.answer(fact.product === 1 ? 2 : 1);
        const fb = engine.answer(fact.product);
        expect(fb.correct).toBe(true);
        expect(state.facts[fact.id].box).toBe(1);
        sawHinted = true;
      } else {
        const fb = engine.answer(fact.product);
        expect(fb.firstTry).toBe(true);
        expect(state.facts[fact.id].box).toBe(Math.min(5, before + 1));
        sawFirstTry = true;
      }
      engine.nextQuestion();
    }
    expect(sawHinted).toBe(true);
    expect(sawFirstTry).toBe(true);
  });
});

describe('SessionEngine: eclosión y maestría por tabla', () => {
  it('no eclosiona hasta que los 10 hechos de ×3 están en caja >= 2', () => {
    const state = createFreshProgress();
    const first = runPerfectSession(state, 3, 11);
    expect(isTableReady((f) => boxOf(state, f), 3)).toBe(false);
    expect(first.hatchReady).toBe(false);
    expect(first.newlyHatched).toBe(false);
    expect(isHatched(state, 3)).toBe(false);
  });

  it('eclosiona ×3 la primera vez que todos sus hechos llegan a caja 2 y solo una vez', () => {
    const state = createFreshProgress();
    for (const fact of factsForTable(3).slice(0, 9)) state.facts[fact.id].box = 2;
    const first = runPerfectSession(state, 3, 12);
    expect(isTableReady((f) => boxOf(state, f), 3)).toBe(true);
    expect(first.hatchReady).toBe(true);
    expect(first.newlyHatched).toBe(true);
    expect(isHatched(state, 3)).toBe(true);

    const second = runPerfectSession(state, 3, 13);
    expect(second.hatchReady).toBe(true);
    expect(second.newlyHatched).toBe(false);
  });

  it('eclosiona una tabla no ×3 (×2 y ×10) sin afectar a las demás', () => {
    for (const table of [2, 10]) {
      const state = createFreshProgress();
      for (const fact of factsForTable(table).slice(0, 9)) state.facts[fact.id].box = 2;
      const result = runPerfectSession(state, table, 30 + table);
      expect(result.hatchReady).toBe(true);
      expect(result.newlyHatched).toBe(true);
      expect(isHatched(state, table)).toBe(true);
      expect(isHatched(state, 3)).toBe(false);
      expect(tableProgressOf(state, table).sessions).toBe(1);
      expect(tableProgressOf(state, 3).sessions).toBe(0);
      expect(state.sessions).toBe(1);
    }
  });

  it('×10 eclosiona tras unas pocas sesiones perfectas cubriendo los 10 hechos', () => {
    const state = createFreshProgress();
    let newly = false;
    let sessionsRun = 0;
    for (let seed = 41; seed <= 50 && !newly; seed += 1) {
      const result = runPerfectSession(state, 10, seed);
      sessionsRun += 1;
      if (result.newlyHatched) newly = true;
    }
    expect(newly).toBe(true);
    expect(sessionsRun).toBeLessThanOrEqual(4);
    expect(isTableReady((f) => boxOf(state, f), 10)).toBe(true);
    expect(isHatched(state, 10)).toBe(true);
    expect(tableProgressOf(state, 10).sessions).toBe(sessionsRun);
    // Ninguno está dominado todavía (caja 4) con tan pocas sesiones perfectas.
    expect(isTableMastered((f) => boxOf(state, f), 10)).toBe(false);
  });

  it('no eclosiona si ya estaba marcado como eclosionado', () => {
    const state = createFreshProgress();
    allBoxes(state, 3, 2);
    markHatched(state, 3);
    const result = runPerfectSession(state, 3, 14);
    expect(result.hatchReady).toBe(true);
    expect(result.newlyHatched).toBe(false);
  });

  it('con 2 sesiones perfectas seguidas se alcanza la eclosión (sin contar construir)', () => {
    const state = createFreshProgress();
    const first = runPerfectSession(state, 3, 21);
    expect(first.newlyHatched).toBe(false);
    const second = runPerfectSession(state, 3, 22);
    expect(isTableReady((f) => boxOf(state, f), 3)).toBe(true);
    expect(second.newlyHatched).toBe(true);
    expect(state.sessions).toBe(2);
    expect(isTableMastered((f) => boxOf(state, f), 3)).toBe(false);
  });

  it('maestría de tabla: todos los hechos en caja >= 4 (×7)', () => {
    const state = createFreshProgress();
    const facts = factsForTable(7);
    for (const fact of facts) state.facts[fact.id].box = 4;
    expect(isTableMastered((f) => boxOf(state, f), 7)).toBe(true);
    state.facts['7x10'].box = 3;
    expect(isTableMastered((f) => boxOf(state, f), 7)).toBe(false);
    expect(isTableMastered((f) => boxOf(state, f), 3)).toBe(false);
  });

  it('finish es idempotente (no cuenta la sesión dos veces)', () => {
    const state = createFreshProgress();
    const engine = new SessionEngine(state, 5, seededRng(31));
    engine.skipVer();
    while (engine.completeBuild()) {
      // construir
    }
    for (let i = 0; i < RECALL_COUNT; i += 1) {
      engine.answer(engine.currentFact!.product);
      engine.nextQuestion();
    }
    const a = engine.finish();
    const b = engine.finish();
    expect(a).toEqual(b);
    expect(state.sessions).toBe(1);
    expect(tableProgressOf(state, 5).sessions).toBe(1);
  });

  it('registrar respuestas de construcción no toca las cajas (solo Dominar)', () => {
    const state = createFreshProgress();
    const fact = factsForTable(3)[0];
    recordAttempt(state, fact, 'correct');
    recordSession(state, 3);
    expect(state.facts[fact.id].box).toBe(2);
  });
});
