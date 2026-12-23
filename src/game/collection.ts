import { MASTERED_BOX, READY_BOX, factsForTable } from './facts';
import { boxOf, isHatched, type ProgressState } from './progress';
import { TABLES_INFO, type TableInfo } from './tables';

/**
 * Derivación pura del estado de la colección (Guardería) a partir del
 * progreso de M1. No modifica el progreso ni el esquema de localStorage.
 */

export type CollectionSlotState = 'hatched' | 'egg' | 'locked';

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
  /** Dragones ya nacidos (solo cuentan las tablas jugables). */
  hatchedCount: number;
  total: number;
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
  let state: CollectionSlotState;
  if (!info.playable) state = 'locked';
  else if (isHatched(progress, info.table)) state = 'hatched';
  else state = 'egg';
  return {
    table: info.table,
    info,
    state,
    ready,
    mastered,
    total: facts.length,
  };
}

/** Estado de las diez ranuras de la guardería, en orden ×1..×10. */
export function deriveCollection(progress: ProgressState): CollectionSummary {
  const slots = TABLES_INFO.map((info) => deriveSlot(progress, info));
  return {
    slots,
    hatchedCount: slots.filter((slot) => slot.state === 'hatched').length,
    total: slots.length,
  };
}

/** Estado de una sola ranura; undefined si la tabla no existe. */
export function deriveSlotForTable(progress: ProgressState, table: number): CollectionSlot | undefined {
  const info = TABLES_INFO.find((item) => item.table === table);
  return info ? deriveSlot(progress, info) : undefined;
}
