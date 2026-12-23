import {
  buildableFactsForTable,
  factsForTable,
  isTableReady,
  type AnswerOutcome,
  type Fact,
} from './facts';
import {
  boxOf,
  isHatched,
  markHatched,
  recordAttempt,
  recordSession,
  tableProgressOf,
  type ProgressState,
} from './progress';
import { selectFact, shuffle } from './selection';

export const TABLES_MIN = 1;
export const TABLES_MAX = 10;
/** Hechos de Construir por sesión (M3.6: sesiones cortas y frescas). */
export const BUILD_COUNT = 3;
/** Preguntas de Dominar por sesión (dentro del rango 6–8 del diseño). */
export const RECALL_COUNT = 7;
/** Niveles de pista en Dominar: 0 = ninguna, 1 = grupos, 2 = contar, 3 = solución. */
export const MAX_HINT_LEVEL = 3;

export type SessionPhase = 'ver' | 'construir' | 'dominar' | 'resumen';

export interface AnswerFeedback {
  fact: Fact;
  value: number;
  correct: boolean;
  /** Nivel de pista que se muestra DESPUÉS de este intento. */
  hintLevel: number;
  /** Número de pregunta (1..RECALL_COUNT). */
  questionNumber: number;
  totalQuestions: number;
  /** Acierto al primer intento, sin pistas. */
  firstTry: boolean;
  /** ¿Este intento completa la ronda de Dominar? */
  lastQuestion: boolean;
}

export interface FinishResult {
  /** Tabla de la sesión. */
  table: number;
  /** Todos los hechos de la tabla están en caja >= 2. */
  hatchReady: boolean;
  /** La eclosión de esta tabla ocurre por primera vez en esta sesión. */
  newlyHatched: boolean;
  /** Sesiones completadas en total. */
  sessions: number;
  /** Sesiones completadas de esta tabla. */
  tableSessions: number;
}

/**
 * Plan de Construir (y Ver): hasta 3 hechos construibles (a × b ≤ 36) de la
 * tabla, con las cajas más bajas primero. En la primera sesión de la tabla
 * (sin sesiones completadas) los empates van en orden amigable (a×1, a×2, …);
 * en sesiones posteriores los empates se barajan con el rng inyectado.
 */
export function planBuildFacts(
  progress: ProgressState,
  table: number,
  rng: () => number = Math.random,
): Fact[] {
  const facts = buildableFactsForTable(table);
  if (facts.length === 0) return [];
  const firstSession = tableProgressOf(progress, table).sessions === 0;
  const ordered = firstSession ? facts : shuffle(facts, rng);
  return ordered
    .map((fact, index) => ({ fact, index }))
    .sort((x, y) => boxOf(progress, x.fact) - boxOf(progress, y.fact) || x.index - y.index)
    .slice(0, BUILD_COUNT)
    .map((entry) => entry.fact);
}

/**
 * Opciones de respuesta para Dominar: el producto correcto + 3 distractores
 * verosímiles (producto ±1, producto ±3 y otros productos de la misma tabla).
 */
export function makeOptions(fact: Fact, rng: () => number = Math.random): number[] {
  const product = fact.product;
  const near1 = [product - 1, product + 1].filter((n) => n > 0);
  const near3 = [product - 3, product + 3].filter((n) => n > 0);
  const otherProducts = factsForTable(fact.a)
    .filter((other) => other.b !== fact.b)
    .map((other) => other.product);

  const distractors: number[] = [];
  const addFrom = (candidates: number[]): void => {
    for (const candidate of shuffle(candidates, rng)) {
      if (candidate > 0 && candidate !== product && !distractors.includes(candidate)) {
        distractors.push(candidate);
        return;
      }
    }
  };

  addFrom(near1);
  addFrom(near3);
  addFrom(otherProducts);

  const extras = shuffle(
    [...near1, ...near3, ...otherProducts, product - 2, product + 2].filter(
      (n) => n > 0 && n !== product,
    ),
    rng,
  );
  for (const candidate of extras) {
    if (distractors.length >= 3) break;
    if (!distractors.includes(candidate)) distractors.push(candidate);
  }
  for (let delta = 4; distractors.length < 3; delta += 1) {
    for (const candidate of [product - delta, product + delta]) {
      if (distractors.length >= 3) break;
      if (candidate > 0 && candidate !== product && !distractors.includes(candidate)) {
        distractors.push(candidate);
      }
    }
  }

  return shuffle([product, ...distractors.slice(0, 3)], rng);
}

/**
 * Motor de una sesión de cualquier tabla (×1..×10):
 * Ver → Construir → Dominar → resumen/eclosión.
 * No toca el DOM: la UI lo conduce y guarda `progress` tras cada cambio.
 */
export class SessionEngine {
  readonly progress: ProgressState;
  readonly table: number;
  readonly rng: () => number;
  readonly verFacts: Fact[];
  readonly buildFacts: Fact[];
  phase: SessionPhase = 'ver';
  verIndex = 0;
  buildIndex = 0;
  questionIndex = 0;
  currentFact: Fact | null = null;
  lastQuestionId: string | null = null;
  wrongAttempts = 0;
  private awaitingNext = false;
  private finished = false;

  constructor(progress: ProgressState, table: number, rng: () => number = Math.random) {
    if (!Number.isInteger(table) || table < TABLES_MIN || table > TABLES_MAX) {
      throw new Error(`Tabla desconocida: ${table}`);
    }
    this.progress = progress;
    this.table = table;
    this.rng = rng;
    this.buildFacts = planBuildFacts(progress, table, rng);
    this.verFacts = [...this.buildFacts];
    if (this.verFacts.length === 0) {
      this.phase = 'construir';
      if (this.buildFacts.length === 0) this.startDominar();
    }
  }

  get currentVerFact(): Fact | null {
    return this.verFacts[this.verIndex] ?? null;
  }

  get currentBuildFact(): Fact | null {
    return this.buildFacts[this.buildIndex] ?? null;
  }

  /** Nivel de pista visible ahora mismo (0..3). */
  get hintLevel(): number {
    return Math.min(this.wrongAttempts, MAX_HINT_LEVEL);
  }

  get questionNumber(): number {
    return Math.min(this.questionIndex + 1, RECALL_COUNT);
  }

  /** Avanza al siguiente hecho de Ver. Devuelve false cuando Ver termina y empieza Construir. */
  advanceVer(): boolean {
    if (this.phase !== 'ver') return false;
    this.verIndex += 1;
    if (this.verIndex >= this.verFacts.length) {
      this.enterBuild();
      return false;
    }
    return true;
  }

  /** Salta todo lo que queda de Ver y empieza Construir. */
  skipVer(): void {
    if (this.phase !== 'ver') return;
    this.verIndex = this.verFacts.length;
    this.enterBuild();
  }

  private enterBuild(): void {
    this.phase = 'construir';
    this.buildIndex = 0;
    if (this.buildFacts.length === 0) this.startDominar();
  }

  /**
   * Marca el hecho actual de Construir como completado y avanza.
   * Devuelve true si quedan más hechos de Construir; false cuando pasa a Dominar.
   */
  completeBuild(): boolean {
    if (this.phase !== 'construir') return false;
    this.buildIndex += 1;
    if (this.buildIndex >= this.buildFacts.length) {
      this.startDominar();
      return false;
    }
    return true;
  }

  private startDominar(): void {
    this.phase = 'dominar';
    this.questionIndex = 0;
    this.lastQuestionId = null;
    this.awaitingNext = false;
    this.pickQuestion();
  }

  private pickQuestion(): void {
    const fact = selectFact(
      factsForTable(this.table),
      (candidate) => boxOf(this.progress, candidate),
      this.lastQuestionId,
      this.rng,
    );
    this.currentFact = fact;
    this.lastQuestionId = fact.id;
    this.wrongAttempts = 0;
    this.awaitingNext = false;
  }

  /** Registra una respuesta a la pregunta actual. */
  answer(value: number): AnswerFeedback {
    if (this.phase !== 'dominar' || !this.currentFact) {
      throw new Error('No hay pregunta activa');
    }
    if (this.awaitingNext) {
      throw new Error('La pregunta ya está respondida');
    }
    const fact = this.currentFact;
    const hinted = this.wrongAttempts > 0;
    const correct = value === fact.product;
    const outcome: AnswerOutcome = correct ? (hinted ? 'correct-with-hint' : 'correct') : 'wrong';
    recordAttempt(this.progress, fact, outcome);
    if (correct) {
      this.awaitingNext = true;
    } else {
      this.wrongAttempts += 1;
    }
    return {
      fact,
      value,
      correct,
      hintLevel: this.hintLevel,
      questionNumber: this.questionNumber,
      totalQuestions: RECALL_COUNT,
      firstTry: correct && !hinted,
      lastQuestion: this.questionIndex >= RECALL_COUNT - 1,
    };
  }

  /**
   * Tras un acierto, pasa a la siguiente pregunta. Devuelve null si la ronda
   * de Dominar ha terminado (hay que llamar a finish()).
   */
  nextQuestion(): Fact | null {
    if (this.phase !== 'dominar' || !this.awaitingNext) return this.currentFact;
    this.questionIndex += 1;
    if (this.questionIndex >= RECALL_COUNT) {
      this.awaitingNext = false;
      this.currentFact = null;
      return null;
    }
    this.pickQuestion();
    return this.currentFact;
  }

  /** Cierra la sesión: cuenta la sesión y decide si toca eclosión de esta tabla. */
  finish(): FinishResult {
    if (this.finished && this.finishResult) return this.finishResult;
    this.finished = true;
    this.phase = 'resumen';
    const sessions = recordSession(this.progress, this.table);
    const tableSessions = tableProgressOf(this.progress, this.table).sessions;
    const hatchReady = isTableReady((fact) => boxOf(this.progress, fact), this.table);
    let newlyHatched = false;
    if (hatchReady && !isHatched(this.progress, this.table)) {
      markHatched(this.progress, this.table);
      newlyHatched = true;
    }
    this.finishResult = { table: this.table, hatchReady, newlyHatched, sessions, tableSessions };
    return this.finishResult;
  }

  private finishResult: FinishResult | null = null;
}

/** RNG determinista (mulberry32) para tests y para variaciones reproducibles. */
export function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
