/**
 * Modelo de aprendizaje puro (sin DOM ni Three.js): hechos de multiplicar,
 * cajas tipo Leitner (1..5), preparado / dominado y elegibilidad de eclosión.
 */

export const BOX_MIN = 1;
export const BOX_MAX = 5;
/** Un hecho está "listo" (puede contribuir a eclosionar) desde la caja 2. */
export const READY_BOX = 2;
/** Un hecho está "dominado" desde la caja 4. */
export const MASTERED_BOX = 4;

export const TABLES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const TABLES_MIN = 1;
export const TABLES_MAX = 10;
/**
 * Regla de Construir (M3): solo los hechos con producto ≤ 36 se construyen
 * huevo a huevo; los mayores pasan directos a Dominar con pistas con dibujo.
 */
export const BUILD_PRODUCT_LIMIT = 36;

export interface Fact {
  /** Identificador estable, p. ej. "3x4". */
  readonly id: string;
  readonly a: number;
  readonly b: number;
  readonly product: number;
}

/** Resultado de un intento de respuesta. */
export type AnswerOutcome = 'correct' | 'correct-with-hint' | 'wrong';

const ALL_FACTS: Fact[] = [];
for (let a = TABLES_MIN; a <= TABLES_MAX; a += 1) {
  for (let b = TABLES_MIN; b <= TABLES_MAX; b += 1) {
    ALL_FACTS.push(Object.freeze({ id: `${a}x${b}`, a, b, product: a * b }));
  }
}
Object.freeze(ALL_FACTS);

export function factId(a: number, b: number): string {
  return `${a}x${b}`;
}

export function factKey(a: number, b: number): string {
  return factId(a, b);
}

/** Todos los hechos de las tablas 1..10 (100 hechos). */
export function allFacts(): readonly Fact[] {
  return ALL_FACTS;
}

/** Hechos de una tabla (a × 1 .. a × 10), en orden de b. */
export function factsForTable(a: number): Fact[] {
  if (!Number.isInteger(a) || a < TABLES_MIN || a > TABLES_MAX) return [];
  return ALL_FACTS.filter((fact) => fact.a === a);
}

export function clampBox(box: number): number {
  if (!Number.isFinite(box)) return BOX_MIN;
  return Math.min(BOX_MAX, Math.max(BOX_MIN, Math.round(box)));
}

/**
 * Transición de caja de un hecho:
 * - correct con pista → la caja no cambia
 * - correct sin pista → caja + 1 (máx. 5)
 * - fallo → caja = 1
 */
export function nextBox(box: number, outcome: AnswerOutcome): number {
  const current = clampBox(box);
  switch (outcome) {
    case 'correct':
      return Math.min(BOX_MAX, current + 1);
    case 'correct-with-hint':
      return current;
    case 'wrong':
      return BOX_MIN;
  }
}

export function isReady(box: number): boolean {
  return clampBox(box) >= READY_BOX;
}

export function isMastered(box: number): boolean {
  return clampBox(box) >= MASTERED_BOX;
}

/** ¿Se puede construir este hecho huevo a huevo (producto ≤ 36)? */
export function isBuildable(fact: Fact): boolean {
  return fact.product <= BUILD_PRODUCT_LIMIT;
}

/** Hechos de una tabla que entran en Construir (a × b ≤ 36), en orden de b. */
export function buildableFactsForTable(a: number): Fact[] {
  return factsForTable(a).filter(isBuildable);
}

/** ¿Están todos los hechos de la tabla en caja >= 2? */
export function isTableReady(boxOf: (fact: Fact) => number, table: number): boolean {
  const facts = factsForTable(table);
  return facts.length > 0 && facts.every((fact) => isReady(boxOf(fact)));
}

/** Maestría de tabla: todos los hechos en caja >= 4. */
export function isTableMastered(boxOf: (fact: Fact) => number, table: number): boolean {
  const facts = factsForTable(table);
  return facts.length > 0 && facts.every((fact) => isMastered(boxOf(fact)));
}

export function countReady(boxOf: (fact: Fact) => number, table: number): number {
  return factsForTable(table).filter((fact) => isReady(boxOf(fact))).length;
}

export function countMastered(boxOf: (fact: Fact) => number, table: number): number {
  return factsForTable(table).filter((fact) => isMastered(boxOf(fact))).length;
}
