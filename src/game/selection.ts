import { BOX_MIN, clampBox, type Fact } from './facts';

/**
 * Selección adaptativa de hechos.
 *
 * Primero se elige una "caja" (nivel de Leitner) con pesos que favorecen las
 * cajas bajas pero dejan un poco de repaso de las altas; después se elige un
 * hecho al azar dentro de esa caja. El hecho anterior nunca se repite si hay
 * más de un candidato. La aleatoriedad se inyecta (`rng`) para poder testear.
 */

/** Peso de cada caja (índice 0 = caja 1 ... índice 4 = caja 5). */
export const BOX_WEIGHTS: readonly number[] = [12, 5, 2.5, 1.5, 1];

export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(safeRandom(rng) * (i + 1)));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Devuelve un número en [0, 1) aunque el rng inyectado devuelva 1 o valores raros. */
export function safeRandom(rng: () => number): number {
  const value = rng();
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 0.999999999999;
  return value;
}

export function selectFact(
  facts: readonly Fact[],
  boxOf: (fact: Fact) => number,
  lastId: string | null,
  rng: () => number = Math.random,
): Fact {
  if (facts.length === 0) {
    throw new Error('No hay hechos para elegir');
  }

  const pool = facts.length > 1 && lastId !== null ? facts.filter((fact) => fact.id !== lastId) : [...facts];
  const buckets = new Map<number, Fact[]>();
  for (const fact of pool) {
    const box = clampBox(boxOf(fact));
    const bucket = buckets.get(box);
    if (bucket) bucket.push(fact);
    else buckets.set(box, [fact]);
  }

  const levels = [...buckets.keys()].sort((a, b) => a - b);
  const weighted = levels.map((level) => ({
    level,
    weight: BOX_WEIGHTS[level - BOX_MIN] ?? 1,
  }));
  const totalWeight = weighted.reduce((sum, entry) => sum + entry.weight, 0);

  let roll = safeRandom(rng) * totalWeight;
  let chosenLevel = levels[levels.length - 1];
  for (const entry of weighted) {
    roll -= entry.weight;
    if (roll < 0) {
      chosenLevel = entry.level;
      break;
    }
  }

  const bucket = buckets.get(chosenLevel) ?? pool;
  const index = Math.min(bucket.length - 1, Math.floor(safeRandom(rng) * bucket.length));
  return bucket[index];
}

/** Cuántas cajas distintas hay en los hechos dados, ordenadas de menor a mayor. */
export function presentBoxes(facts: readonly Fact[], boxOf: (fact: Fact) => number): number[] {
  const levels = new Set<number>();
  for (const fact of facts) levels.add(clampBox(boxOf(fact)));
  return [...levels].sort((x, y) => x - y);
}
