import { es } from '../i18n/es';

/**
 * Metadatos de las diez tablas y sus dragones (×1..×10) en un solo lugar.
 * Los textos (nombre, presentación, descripción) viven en `src/i18n/es.ts`;
 * aquí van los colores, la seña de identidad y el patrón del huevo.
 * En M3 las diez tablas son jugables desde el principio.
 */

export const TABLE_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/** Orden recomendado del mapa (fáciles primero; decisión del owner). */
export const RECOMMENDED_ORDER = [2, 5, 10, 1, 3, 4, 6, 7, 8, 9] as const;

export type DragonFeature =
  | 'single-horn'
  | 'twin-horn'
  | 'triple-crest'
  | 'four-spikes'
  | 'star-tail'
  | 'six-spots'
  | 'big-wings'
  | 'round-ears'
  | 'swirl-horn'
  | 'crown';

export type EggPattern = 'dots' | 'stripes' | 'patches' | 'zigzag' | 'diamonds';

export interface DragonPalette {
  body: number;
  bodyLight: number;
  belly: number;
  accent: number;
  accentLight: number;
  cheek: number;
  eggShell: number;
  eggSpeckle: number;
  eggSpeckle2: number;
}

export interface TableInfo {
  table: number;
  name: string;
  nickname: string;
  eggName: string;
  description: string;
  /** Su "poder" de carta coleccionable (p. ej. "El dragón que agrupa de 3 en 3."). */
  power: string;
  palette: DragonPalette;
  feature: DragonFeature;
  eggPattern: EggPattern;
}

const PALETTES: Record<number, DragonPalette> = {
  1: {
    body: 0xf2b544,
    bodyLight: 0xffd36e,
    belly: 0xfff1d0,
    accent: 0xff8f75,
    accentLight: 0xffc0ad,
    cheek: 0xffb09c,
    eggShell: 0xfbe7c0,
    eggSpeckle: 0xe59a2f,
    eggSpeckle2: 0xfff6e4,
  },
  2: {
    body: 0xef7d6a,
    bodyLight: 0xffa391,
    belly: 0xffe9d6,
    accent: 0x7c5cc4,
    accentLight: 0xb9a3ec,
    cheek: 0xffc2b0,
    eggShell: 0xffe0d5,
    eggSpeckle: 0xef7d6a,
    eggSpeckle2: 0xffd166,
  },
  3: {
    body: 0x58b9aa,
    bodyLight: 0x7dd3c4,
    belly: 0xfff1d6,
    accent: 0xff967c,
    accentLight: 0xffb7a1,
    cheek: 0xffb7a1,
    eggShell: 0xfff2dc,
    eggSpeckle: 0xf28b74,
    eggSpeckle2: 0x62b8ab,
  },
  4: {
    body: 0x9b7fd4,
    bodyLight: 0xbba4ea,
    belly: 0xf6efff,
    accent: 0xffd166,
    accentLight: 0xffe39b,
    cheek: 0xf3b6d8,
    eggShell: 0xefe2ff,
    eggSpeckle: 0x9b7fd4,
    eggSpeckle2: 0xffd166,
  },
  5: {
    body: 0x7cc46a,
    bodyLight: 0xa4dd92,
    belly: 0xf4f8dc,
    accent: 0xff8f75,
    accentLight: 0xffc0ad,
    cheek: 0xffc9b4,
    eggShell: 0xe8f6dc,
    eggSpeckle: 0x5aa64c,
    eggSpeckle2: 0xffd166,
  },
  6: {
    body: 0x62a8de,
    bodyLight: 0x8fc6ef,
    belly: 0xf0f7ff,
    accent: 0xffb347,
    accentLight: 0xffd58f,
    cheek: 0xf7b7c9,
    eggShell: 0xdff0ff,
    eggSpeckle: 0x4f93cd,
    eggSpeckle2: 0xffb347,
  },
  7: {
    body: 0xe06fa8,
    bodyLight: 0xf29ac7,
    belly: 0xfff0f6,
    accent: 0x62b8ab,
    accentLight: 0x9ad9cd,
    cheek: 0xffc0d4,
    eggShell: 0xffe3f0,
    eggSpeckle: 0xd95c98,
    eggSpeckle2: 0x62b8ab,
  },
  8: {
    body: 0xf08a3c,
    bodyLight: 0xffb06b,
    belly: 0xfff0dd,
    accent: 0x6b4fb3,
    accentLight: 0xb9a3ec,
    cheek: 0xffc9a3,
    eggShell: 0xffe9d4,
    eggSpeckle: 0xe07a2c,
    eggSpeckle2: 0x6b4fb3,
  },
  9: {
    body: 0x6f7fd8,
    bodyLight: 0x99a7f0,
    belly: 0xeef0ff,
    accent: 0xffcf5c,
    accentLight: 0xffe08a,
    cheek: 0xf5b5c8,
    eggShell: 0xe5e8ff,
    eggSpeckle: 0x5d6bc4,
    eggSpeckle2: 0xffcf5c,
  },
  10: {
    body: 0xb57a4e,
    bodyLight: 0xd9a373,
    belly: 0xfff0dc,
    accent: 0xffcf5c,
    accentLight: 0xffe08a,
    cheek: 0xffbfa8,
    eggShell: 0xf6e3c8,
    eggSpeckle: 0xb57a4e,
    eggSpeckle2: 0xffcf5c,
  },
};

const FEATURES: Record<number, DragonFeature> = {
  1: 'single-horn',
  2: 'twin-horn',
  3: 'triple-crest',
  4: 'four-spikes',
  5: 'star-tail',
  6: 'six-spots',
  7: 'big-wings',
  8: 'round-ears',
  9: 'swirl-horn',
  10: 'crown',
};

const EGG_PATTERNS: Record<number, EggPattern> = {
  1: 'zigzag',
  2: 'stripes',
  3: 'dots',
  4: 'patches',
  5: 'diamonds',
  6: 'stripes',
  7: 'zigzag',
  8: 'patches',
  9: 'diamonds',
  10: 'stripes',
};

function buildTableInfo(table: number): TableInfo {
  const copy = es.dragons[table];
  const palette = PALETTES[table];
  if (!copy || !palette) throw new Error(`Tabla desconocida: ${table}`);
  return Object.freeze({
    table,
    name: copy.name,
    nickname: copy.nickname,
    eggName: copy.eggName,
    description: copy.description,
    power: copy.power,
    palette: Object.freeze({ ...palette }),
    feature: FEATURES[table],
    eggPattern: EGG_PATTERNS[table],
  });
}

/** Los diez dragones en orden ×1..×10. */
export const TABLES_INFO: readonly TableInfo[] = Object.freeze(TABLE_NUMBERS.map(buildTableInfo));

/** Los diez dragones en el orden recomendado del mapa (×2, ×5, ×10, ×1, …). */
export function tablesInRecommendedOrder(): TableInfo[] {
  return RECOMMENDED_ORDER.map((table) => tableInfo(table));
}

/** Metadatos de una tabla (1..10); undefined si está fuera de rango. */
export function getTableInfo(table: number): TableInfo | undefined {
  if (!Number.isInteger(table) || table < 1 || table > 10) return undefined;
  return TABLES_INFO[table - 1];
}

/** Igual que getTableInfo pero para tablas que siempre son válidas. */
export function tableInfo(table: number): TableInfo {
  const info = getTableInfo(table);
  if (!info) throw new Error(`Tabla desconocida: ${table}`);
  return info;
}

/** Color numérico (0xRRGGBB) a cadena CSS (#rrggbb) para estilos del DOM. */
export function hexColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
