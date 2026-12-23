import { describe, expect, it } from 'vitest';
import { es } from '../i18n/es';
import {
  RECOMMENDED_ORDER,
  TABLE_NUMBERS,
  TABLES_INFO,
  getTableInfo,
  hexColor,
  tableInfo,
  tablesInRecommendedOrder,
} from './tables';

describe('metadatos de las diez tablas', () => {
  it('hay exactamente 10 tablas, de ×1 a ×10 y en orden', () => {
    expect(TABLES_INFO).toHaveLength(10);
    expect(TABLES_INFO.map((info) => info.table)).toEqual([...TABLE_NUMBERS]);
  });

  it('cada dragón tiene nombre, presentación, huevo y descripción en español', () => {
    for (const info of TABLES_INFO) {
      expect(info.name.trim().length).toBeGreaterThan(2);
      expect(info.nickname.trim().length).toBeGreaterThan(2);
      expect(info.eggName.trim().length).toBeGreaterThan(2);
      expect(info.description.trim().length).toBeGreaterThan(10);
      expect(info.description.endsWith('.')).toBe(true);
    }
  });

  it('los nombres son únicos y el de ×3 es Trío', () => {
    const names = TABLES_INFO.map((info) => info.name);
    expect(new Set(names).size).toBe(10);
    expect(tableInfo(3).name).toBe('Trío');
    expect(tableInfo(3).nickname).toBe('el de los tríos');
    expect(es.dragons[3].name).toBe('Trío');
  });

  it('los colores principales y las paletas de huevo son únicos', () => {
    expect(new Set(TABLES_INFO.map((info) => info.palette.body)).size).toBe(10);
    expect(new Set(TABLES_INFO.map((info) => info.palette.bodyLight)).size).toBe(10);
    expect(new Set(TABLES_INFO.map((info) => info.palette.eggShell)).size).toBe(10);
    expect(
      new Set(TABLES_INFO.map((info) => `${info.palette.eggShell}-${info.palette.eggSpeckle}`)).size,
    ).toBe(10);
  });

  it('cada dragón tiene una seña de identidad distinta', () => {
    const features = TABLES_INFO.map((info) => info.feature);
    expect(new Set(features).size).toBe(10);
  });

  it('cada huevo tiene un patrón válido', () => {
    const valid = new Set(['dots', 'stripes', 'patches', 'zigzag', 'diamonds']);
    for (const info of TABLES_INFO) expect(valid.has(info.eggPattern)).toBe(true);
  });

  it('orden recomendado: ×2, ×5, ×10, ×1, ×3, ×4, ×6, ×7, ×8, ×9', () => {
    expect([...RECOMMENDED_ORDER]).toEqual([2, 5, 10, 1, 3, 4, 6, 7, 8, 9]);
    expect(tablesInRecommendedOrder().map((info) => info.table)).toEqual([...RECOMMENDED_ORDER]);
    expect(new Set(tablesInRecommendedOrder()).size).toBe(10);
  });

  it('getTableInfo devuelve undefined fuera de rango y tableInfo lanza', () => {
    expect(getTableInfo(0)).toBeUndefined();
    expect(getTableInfo(11)).toBeUndefined();
    expect(getTableInfo(2.5)).toBeUndefined();
    expect(getTableInfo(10)?.name).toBe('Diezito');
    expect(() => tableInfo(11)).toThrow();
  });

  it('los metadatos están congelados (no se pueden alterar por accidente)', () => {
    expect(Object.isFrozen(TABLES_INFO)).toBe(true);
    expect(Object.isFrozen(TABLES_INFO[0])).toBe(true);
    expect(Object.isFrozen(TABLES_INFO[0].palette)).toBe(true);
  });

  it('hexColor produce colores CSS de 6 dígitos', () => {
    expect(hexColor(0x58b9aa)).toBe('#58b9aa');
    expect(hexColor(0x00ff00)).toBe('#00ff00');
  });
});
