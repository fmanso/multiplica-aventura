import { describe, expect, it } from 'vitest';
import { factsForTable, isTableMastered, isTableReady } from './facts';
import {
  boxOf,
  createFreshProgress,
  markHatched,
  recordAttempt,
  recordSession,
  type ProgressState,
} from './progress';
import {
  ACTIVE_TABLE,
  BUILD_COUNT,
  RECALL_COUNT,
  SessionEngine,
  makeOptions,
  planBuildFacts,
  seededRng,
} from './session';

const table3 = factsForTable(ACTIVE_TABLE);

function allBoxes(state: ProgressState, box: number): void {
  for (const fact of table3) {
    state.facts[fact.id] = { box, attempts: 0, correct: 0 };
  }
}

describe('plan de Construir', () => {
  it('primera sesión: 5 hechos en orden amigable (3×1 … 3×5)', () => {
    const state = createFreshProgress();
    expect(planBuildFacts(state, seededRng(1)).map((f) => f.id)).toEqual([
      '3x1',
      '3x2',
      '3x3',
      '3x4',
      '3x5',
    ]);
  });

  it('sesiones posteriores: primero las cajas más bajas', () => {
    const state = createFreshProgress();
    state.sessions = 1;
    allBoxes(state, 4);
    state.facts['3x8'].box = 1;
    state.facts['3x2'].box = 1;
    state.facts['3x5'].box = 2;
    state.facts['3x9'].box = 3;
    state.facts['3x1'].box = 3;
    const plan = planBuildFacts(state, seededRng(3));
    expect(plan).toHaveLength(BUILD_COUNT);
    expect(plan.slice(0, 2).map((f) => f.id).sort()).toEqual(['3x2', '3x8']);
    expect(plan[2].id).toBe('3x5');
    // los dos restantes salen de caja 3 (3x1, 3x9) antes que caja 4
    expect(plan.slice(3).map((f) => f.id).sort()).toEqual(['3x1', '3x9']);
  });

  it('es determinista con la misma semilla', () => {
    const state = createFreshProgress();
    state.sessions = 2;
    const a = planBuildFacts(state, seededRng(55)).map((f) => f.id);
    const b = planBuildFacts(state, seededRng(55)).map((f) => f.id);
    expect(a).toEqual(b);
  });
});

describe('makeOptions (4 botones de respuesta)', () => {
  it('para todos los hechos de ×3 y muchas semillas: 4 opciones únicas, positivas, con el producto', () => {
    for (const fact of table3) {
      for (let seed = 1; seed <= 60; seed += 1) {
        const options = makeOptions(fact, seededRng(seed));
        expect(options).toHaveLength(4);
        expect(new Set(options).size).toBe(4);
        expect(options).toContain(fact.product);
        for (const option of options) {
          expect(Number.isInteger(option)).toBe(true);
          expect(option).toBeGreaterThan(0);
        }
      }
    }
  });

  it('incluye distractores verosímiles (cerca del producto o de la misma tabla)', () => {
    const fact = table3[3]; // 3 × 4 = 12
    for (let seed = 1; seed <= 40; seed += 1) {
      const options = makeOptions(fact, seededRng(seed));
      const others = options.filter((n) => n !== fact.product);
      const plausible = new Set([11, 13, 9, 15, 3, 6, 9, 15, 18, 21, 24, 27, 30]);
      for (const other of others) expect(plausible.has(other)).toBe(true);
    }
  });

  it('funciona también con hechos pequeños (3×1) sin opciones negativas ni repetidas', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const options = makeOptions(table3[0], seededRng(seed));
      expect(options).toHaveLength(4);
      expect(new Set(options).size).toBe(4);
      expect(Math.min(...options)).toBeGreaterThan(0);
      expect(options).toContain(3);
    }
  });
});

describe('SessionEngine: flujo Ver → Construir → Dominar → fin', () => {
  it('recorre las fases y hace 5 construcciones y 7 preguntas', () => {
    const state = createFreshProgress();
    const engine = new SessionEngine(state, seededRng(10));
    expect(engine.phase).toBe('ver');
    expect(engine.verFacts.map((f) => f.id)).toEqual(engine.buildFacts.map((f) => f.id));
    expect(engine.verFacts).toHaveLength(BUILD_COUNT);

    // Ver: 5 hechos y luego pasa a Construir
    expect(engine.advanceVer()).toBe(true);
    expect(engine.advanceVer()).toBe(true);
    expect(engine.advanceVer()).toBe(true);
    expect(engine.advanceVer()).toBe(true);
    expect(engine.advanceVer()).toBe(false);
    expect(engine.phase).toBe('construir');

    // Construir: 5 hechos
    let remaining = 0;
    while (engine.completeBuild()) remaining += 1;
    expect(remaining).toBe(BUILD_COUNT - 1);
    expect(engine.phase).toBe('dominar');
    expect(engine.currentFact).not.toBeNull();

    // Dominar: 7 preguntas respondidas bien a la primera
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
      expect(asked[i]).not.toBe(asked[i - 1]); // nunca la misma pregunta dos veces seguidas
    }
    const finish = engine.finish();
    expect(engine.phase).toBe('resumen');
    expect(state.sessions).toBe(1);
    expect(finish.sessions).toBe(1);
  });

  it('skipVer pasa directamente a Construir', () => {
    const state = createFreshProgress();
    const engine = new SessionEngine(state, seededRng(2));
    engine.skipVer();
    expect(engine.phase).toBe('construir');
    expect(engine.currentVerFact).toBeNull();
    expect(engine.currentBuildFact?.id).toBe('3x1');
  });

  it('fallo: caja a 1, sube la pista; acierto con pista no sube la caja', () => {
    const state = createFreshProgress();
    const engine = new SessionEngine(state, seededRng(4));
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
    expect(state.facts[fact.id].box).toBe(1); // con pista no sube
    expect(state.facts[fact.id].correct).toBe(1);
  });

  it('acierto sin pista sube la caja y acierto con pista la mantiene', () => {
    const state = createFreshProgress();
    allBoxes(state, 3);
    state.facts['3x4'].box = 2;
    state.facts['3x6'].box = 5;
    const engine = new SessionEngine(state, seededRng(6));
    engine.skipVer();
    while (engine.completeBuild()) {
      // construir
    }
    // Forzamos preguntas hasta ver un hecho en caja 3 que podamos responder
    let sawHinted = false;
    let sawFirstTry = false;
    for (let i = 0; i < RECALL_COUNT; i += 1) {
      const fact = engine.currentFact!;
      const before = state.facts[fact.id].box;
      if (!sawHinted && i === 0) {
        engine.answer(fact.product === 1 ? 2 : 1);
        const fb = engine.answer(fact.product);
        expect(fb.correct).toBe(true);
        expect(state.facts[fact.id].box).toBe(1); // venía de un fallo → caja 1, con pista sigue 1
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

describe('SessionEngine: eclosión', () => {
  function runPerfectSession(state: ProgressState, seed = 1) {
    const engine = new SessionEngine(state, seededRng(seed));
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

  it('no eclosiona hasta que los 10 hechos de ×3 están en caja >= 2', () => {
    const state = createFreshProgress();
    const first = runPerfectSession(state, 11);
    expect(isTableReady((f) => boxOf(state, f), ACTIVE_TABLE)).toBe(false);
    expect(first.hatchReady).toBe(false);
    expect(first.newlyHatched).toBe(false);
    expect(state.hatched['3']).toBe(false);
  });

  it('eclosiona la primera vez que todos los hechos llegan a caja 2 y solo se celebra una vez', () => {
    const state = createFreshProgress();
    for (const fact of table3.slice(0, 9)) {
      state.facts[fact.id].box = 2;
    }
    // 3x10 sigue en caja 1: la sesión perfecta lo responderá y lo subirá a 2.
    const first = runPerfectSession(state, 12);
    expect(isTableReady((f) => boxOf(state, f), ACTIVE_TABLE)).toBe(true);
    expect(first.hatchReady).toBe(true);
    expect(first.newlyHatched).toBe(true);
    expect(state.hatched['3']).toBe(true);

    const second = runPerfectSession(state, 13);
    expect(second.hatchReady).toBe(true);
    expect(second.newlyHatched).toBe(false);
  });

  it('no eclosiona si ya estaba marcado como eclosionado', () => {
    const state = createFreshProgress();
    allBoxes(state, 2);
    markHatched(state, 3);
    const result = runPerfectSession(state, 14);
    expect(result.hatchReady).toBe(true);
    expect(result.newlyHatched).toBe(false);
  });

  it('con 2 sesiones perfectas seguidas se alcanza la eclosión (sin contar construir)', () => {
    const state = createFreshProgress();
    const first = runPerfectSession(state, 21);
    expect(first.newlyHatched).toBe(false);
    const second = runPerfectSession(state, 22);
    expect(isTableReady((f) => boxOf(state, f), ACTIVE_TABLE)).toBe(true);
    expect(second.newlyHatched).toBe(true);
    expect(state.sessions).toBe(2);
    // Ninguno está dominado todavía (caja 4) con solo 2 sesiones perfectas.
    expect(isTableMastered((f) => boxOf(state, f), ACTIVE_TABLE)).toBe(false);
  });

  it('finish es idempotente (no cuenta la sesión dos veces)', () => {
    const state = createFreshProgress();
    const engine = new SessionEngine(state, seededRng(31));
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
  });

  it('registrar respuestas de construcción no toca las cajas (solo Dominar)', () => {
    const state = createFreshProgress();
    const fact = table3[0];
    recordAttempt(state, fact, 'correct');
    recordSession(state);
    expect(state.facts[fact.id].box).toBe(2);
  });
});
