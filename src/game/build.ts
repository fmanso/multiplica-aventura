/**
 * Lógica pura de Construir "Reparte los huevos" (M3.6).
 *
 * El nido guarda `a × b` huevos y hay `a` cajas. El niño reparte tocando
 * cajas (sin bloquear al llegar a `b`): cada toque añade un huevo a esa caja,
 * tocar un huevo de una caja lo devuelve al nido y "Deshacer" devuelve el
 * último huevo colocado. Cuando el nido se queda vacío se evalúa el reparto:
 * exacto → celebración; si alguna caja queda corta o pasada → pistas suaves.
 */

/** Tope de huevos por caja (el mayor factor construible es 10). */
export const MAX_EGGS_PER_CRATE = 10;
/** Las pistas habladas por caja existen para las cajas 1–3; el resto usa pistas genéricas. */
export const HINT_VOICE_MAX_CRATE = 3;
/** Las pistas habladas de "sobra" existen para 1–5 huevos de más. */
export const HINT_VOICE_MAX_OVER = 5;

export interface BuildBoard {
  /** Huevos colocados en cada caja (índice 0 = caja 1). */
  counts: number[];
  /** Orden de colocación (índice de caja) para poder deshacer. */
  history: number[];
}

export interface CrateEvaluation {
  /** Índice 0-based de la caja. */
  index: number;
  count: number;
  kind: 'short' | 'exact' | 'over';
  /** Huevos que faltan para llegar a `b` (0 si no está corta). */
  missing: number;
  /** Huevos de más por encima de `b` (0 si no está pasada). */
  extra: number;
}

export interface BuildEvaluation {
  /** Total de huevos a repartir (`a × b`). */
  target: number;
  placed: number;
  nestLeft: number;
  /** Todas las cajas tienen exactamente `b` huevos. */
  exact: boolean;
  crates: CrateEvaluation[];
  /** Índices 0-based de cajas cortas / pasadas / exactas. */
  shortCrates: number[];
  overCrates: number[];
  readyCrates: number[];
}

export type BuildHint =
  | { kind: 'short'; crate: number; n: number }
  | { kind: 'over'; crate: number; n: number }
  | { kind: 'anyShort' }
  | { kind: 'anyOver' }
  | { kind: 'returnEgg' };

function sanitizeCount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_EGGS_PER_CRATE, Math.floor(value)));
}

function sanitizeCrates(crateCount: number): number {
  if (!Number.isFinite(crateCount)) return 1;
  return Math.max(1, Math.min(10, Math.floor(crateCount)));
}

/** Tablero vacío: `a` cajas vacías y todos los huevos en el nido. */
export function createBuildBoard(crateCount: number): BuildBoard {
  const a = sanitizeCrates(crateCount);
  return { counts: Array.from({ length: a }, () => 0), history: [] };
}

export function placedEggs(board: BuildBoard): number {
  return board.counts.reduce((sum, n) => sum + n, 0);
}

/** Huevos que quedan por repartir en el nido. */
export function eggsInNest(board: BuildBoard, perCrate: number): number {
  const target = board.counts.length * Math.max(0, Math.floor(perCrate) || 0);
  return Math.max(0, target - placedEggs(board));
}

function isValidCrate(board: BuildBoard, crate: number): boolean {
  return Number.isInteger(crate) && crate >= 0 && crate < board.counts.length;
}

/** Se puede añadir un huevo a esa caja si quedan huevos en el nido y la caja no está llena. */
export function canAddEgg(board: BuildBoard, crate: number, perCrate: number): boolean {
  if (!isValidCrate(board, crate)) return false;
  if (eggsInNest(board, perCrate) <= 0) return false;
  return (board.counts[crate] ?? 0) < MAX_EGGS_PER_CRATE;
}

/** Añade el siguiente huevo del nido a la caja indicada (0-based). */
export function addEgg(board: BuildBoard, crate: number, perCrate: number): BuildBoard {
  if (!canAddEgg(board, crate, perCrate)) return board;
  const counts = [...board.counts];
  counts[crate] = (counts[crate] ?? 0) + 1;
  return { counts, history: [...board.history, crate] };
}

export function canRemoveEgg(board: BuildBoard, crate: number): boolean {
  return isValidCrate(board, crate) && (board.counts[crate] ?? 0) > 0;
}

/** Devuelve un huevo de la caja al nido (quita la colocación más reciente de esa caja). */
export function removeEgg(board: BuildBoard, crate: number): BuildBoard {
  if (!canRemoveEgg(board, crate)) return board;
  const counts = [...board.counts];
  counts[crate] = (counts[crate] ?? 0) - 1;
  const history = [...board.history];
  const at = history.lastIndexOf(crate);
  if (at >= 0) history.splice(at, 1);
  return { counts, history };
}

export function canUndo(board: BuildBoard): boolean {
  return board.history.length > 0;
}

/** Devuelve al nido el último huevo colocado, sea en la caja que sea. */
export function undoLastEgg(board: BuildBoard): BuildBoard {
  if (board.history.length === 0) return board;
  const history = [...board.history];
  const crate = history.pop();
  if (crate === undefined) return board;
  const counts = [...board.counts];
  if ((counts[crate] ?? 0) > 0) counts[crate] = (counts[crate] ?? 0) - 1;
  return { counts, history };
}

/** Evalúa el reparto: estado por caja, totales y si es exacto. */
export function evaluateBuild(counts: readonly number[], perCrate: number): BuildEvaluation {
  const b = Math.max(0, Math.floor(perCrate) || 0);
  const crates: CrateEvaluation[] = counts.map((raw, index) => {
    const count = sanitizeCount(raw);
    const kind: CrateEvaluation['kind'] = count < b ? 'short' : count > b ? 'over' : 'exact';
    return {
      index,
      count,
      kind,
      missing: kind === 'short' ? b - count : 0,
      extra: kind === 'over' ? count - b : 0,
    };
  });
  const target = crates.length * b;
  const placed = crates.reduce((sum, crate) => sum + crate.count, 0);
  const shortCrates = crates.filter((crate) => crate.kind === 'short').map((crate) => crate.index);
  const overCrates = crates.filter((crate) => crate.kind === 'over').map((crate) => crate.index);
  const readyCrates = crates.filter((crate) => crate.kind === 'exact').map((crate) => crate.index);
  return {
    target,
    placed,
    nestLeft: Math.max(0, target - placed),
    exact: crates.length > 0 && shortCrates.length === 0 && overCrates.length === 0,
    crates,
    shortCrates,
    overCrates,
    readyCrates,
  };
}

/**
 * Elige las pistas suaves cuando el nido está vacío y el reparto no es exacto.
 * Reutiliza las pistas habladas por caja (cajas 1–3, falta 1–10 / sobra 1–5)
 * cuando caben en pocas cajas; si no, usa las pistas genéricas válidas para
 * cualquier número de cajas (4–10 incluidas) y recuerda cómo devolver huevos.
 */
export function buildHints(evaluation: BuildEvaluation): BuildHint[] {
  const wrong = evaluation.crates.filter((crate) => crate.kind !== 'exact');
  if (wrong.length === 0) return [];

  const perCrateFits =
    wrong.length <= 2 &&
    wrong.every((crate) => {
      if (crate.index >= HINT_VOICE_MAX_CRATE) return false;
      if (crate.kind === 'short') return crate.missing >= 1 && crate.missing <= 10;
      return crate.extra >= 1 && crate.extra <= HINT_VOICE_MAX_OVER;
    });

  if (perCrateFits) {
    const hints: BuildHint[] = wrong.map((crate) =>
      crate.kind === 'short'
        ? { kind: 'short', crate: crate.index + 1, n: crate.missing }
        : { kind: 'over', crate: crate.index + 1, n: crate.extra },
    );
    if (evaluation.overCrates.length > 0) hints.push({ kind: 'returnEgg' });
    return hints;
  }

  const hints: BuildHint[] = [];
  if (evaluation.shortCrates.length > 0) hints.push({ kind: 'anyShort' });
  if (evaluation.overCrates.length > 0) hints.push({ kind: 'anyOver' });
  if (evaluation.overCrates.length > 0) hints.push({ kind: 'returnEgg' });
  return hints;
}
