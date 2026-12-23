import { MASTERED_BOX, READY_BOX, factsForTable } from './facts';
import { boxOf, isHatched, type ProgressState } from './progress';
import { RECOMMENDED_ORDER, TABLES_INFO, type TableInfo } from './tables';

/**
 * Derivación pura del estado de la colección (Guardería) y del mapa a partir
 * del progreso. No modifica el progreso ni el esquema de localStorage.
 */

export type CollectionSlotState = 'hatched' | 'egg';

export interface CollectionSlot {
  table: number;
  info: TableInfo;
  state: CollectionSlotState;
  /** Hechos en caja >= 2 (huevos listos), 0..10. */
  ready: number;
  /** Hechos en caja >= 4 (dominados), 0..10. */
  mastered: number;
  total: number;
}

export interface CollectionSummary {
  slots: CollectionSlot[];
  /** Dragones ya nacidos (cualquiera de las 10 tablas). */
  hatchedCount: number;
  total: number;
  /** Primera tabla del orden recomendado aún sin eclosionar; null si ya están los 10. */
  nextRecommended: number | null;
}

function deriveSlot(progress: ProgressState, info: TableInfo): CollectionSlot {
  const facts = factsForTable(info.table);
  let ready = 0;
  let mastered = 0;
  for (const fact of facts) {
    const box = boxOf(progress, fact);
    if (box >= READY_BOX) ready += 1;
    if (box >= MASTERED_BOX) mastered += 1;
  }
  return {
    table: info.table,
    info,
    state: isHatched(progress, info.table) ? 'hatched' : 'egg',
    ready,
    mastered,
    total: facts.length,
  };
}

/** Primera tabla recomendada que aún no ha eclosionado (o null si ya están las 10). */
export function nextRecommendedTable(progress: ProgressState): number | null {
  for (const table of RECOMMENDED_ORDER) {
    if (!isHatched(progress, table)) return table;
  }
  return null;
}

/** Estado de las diez ranuras de la guardería, en orden ×1..×10. */
export function deriveCollection(progress: ProgressState): CollectionSummary {
  const slots = TABLES_INFO.map((info) => deriveSlot(progress, info));
  return {
    slots,
    hatchedCount: slots.filter((slot) => slot.state === 'hatched').length,
    total: slots.length,
    nextRecommended: nextRecommendedTable(progress),
  };
}

/** Estado de una sola ranura; undefined si la tabla no existe. */
export function deriveSlotForTable(progress: ProgressState, table: number): CollectionSlot | undefined {
  const info = TABLES_INFO.find((item) => item.table === table);
  return info ? deriveSlot(progress, info) : undefined;
}
