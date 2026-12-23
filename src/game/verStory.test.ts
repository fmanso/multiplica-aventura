import { describe, expect, it } from 'vitest';
import {
  RACHA_TARGET,
  isRachaMoment,
  nextRacha,
  verCountKey,
  verHookKey,
  verStoryPlan,
  verTotalKey,
  verYourTurnKey,
} from './verStory';
import { TABLE_NUMBERS, TABLES_INFO, tableInfo } from './tables';
import { dragonCopies, es } from '../i18n/es';
import { resolveVoiceLine } from '../audio/voice';

describe('Ver: variantes del mini-cuento', () => {
  it('cada hecho tiene un plan determinista y la siguiente pasada cambia todas las frases', () => {
    for (let a = 1; a <= 10; a += 1) {
      for (let b = 1; b <= 10; b += 1) {
        const first = verStoryPlan(a, b, 0);
        const again = verStoryPlan(a, b, 0);
        expect(again).toEqual(first);
        const second = verStoryPlan(a, b, 1);
        expect(second.hook).not.toBe(first.hook);
        expect(second.count).not.toBe(first.count);
        expect(second.total).not.toBe(first.total);
        expect(first.hook).toBeGreaterThanOrEqual(0);
        expect(first.hook).toBeLessThan(2);
        expect(first.count).toBeGreaterThanOrEqual(0);
        expect(first.count).toBeLessThan(3);
        expect(first.total).toBeGreaterThanOrEqual(0);
        expect(first.total).toBeLessThan(2);
      }
    }
  });

  it('rotar las variantes recorre todas las frases disponibles (2 ganchos, 3 contar, 2 totales)', () => {
    const hooks = new Set<string>();
    const counts = new Set<string>();
    const totals = new Set<string>();
    for (let play = 0; play < 6; play += 1) {
      const plan = verStoryPlan(3, 4, play);
      hooks.add(verHookKey(plan.hook));
      counts.add(verCountKey(plan.count));
      totals.add(verTotalKey(plan.total));
    }
    expect([...hooks].sort()).toEqual(['ver.hook0', 'ver.hook1']);
    expect([...counts].sort()).toEqual(['groups', 'ver.count1', 'ver.count2']);
    expect([...totals].sort()).toEqual(['exclaim', 'ver.total1']);
  });

  it('hechos distintos no empiezan siempre igual', () => {
    const seeds = new Set<number>();
    for (let a = 1; a <= 10; a += 1) {
      for (let b = 1; b <= 10; b += 1) {
        const plan = verStoryPlan(a, b, 0);
        seeds.add(plan.hook * 100 + plan.count * 10 + plan.total);
      }
    }
    expect(seeds.size).toBeGreaterThanOrEqual(6);
  });

  it('las claves de Ver resuelven a textos no vacíos y con variedad real', () => {
    const texts = new Set<string>();
    for (let a = 1; a <= 10; a += 1) {
      for (let b = 1; b <= 10; b += 1) {
        for (const key of ['groups', 'ver.hook0', 'ver.hook1', 'ver.count1', 'ver.count2', 'exclaim', 'ver.total1', 'array'] as const) {
          const line = resolveVoiceLine(key, { a, b });
          expect(line, `${key}.${a}x${b}`).not.toBeNull();
          expect(line?.text.length ?? 0).toBeGreaterThan(3);
          texts.add(`${line?.key}|${line?.text}`);
        }
      }
    }
    // 8 frases por hecho × 100 hechos; algunas se repiten (p. ej. "¡Doce!"), pero hay mucha variedad.
    expect(texts.size).toBeGreaterThan(700);
  });

  it('las frases fijas nuevas (pausa, ánimo, racha, choca esos cinco) existen', () => {
    for (const key of ['praise.correct', 'praise.1', 'praise.2', 'praise.3', 'praise.4', 'retry.tryAgain', 'retry.1'] as const) {
      expect(resolveVoiceLine(key)?.text.length ?? 0).toBeGreaterThan(3);
    }
    expect(new Set(es.praise.lines).size).toBe(es.praise.lines.length);
    expect(new Set(es.racha.lines).size).toBe(3);
    expect(new Set(es.resumen.highfive).size).toBe(2);
    expect(new Set(es.ver.yourTurn).size).toBe(3);
    for (let i = 0; i < 3; i += 1) {
      expect(resolveVoiceLine(verYourTurnKey(i))?.key).toBe(`ver.yourTurn.${i}`);
    }
    for (const rachaKey of ['racha.0', 'racha.1', 'racha.2'] as const) {
      expect(resolveVoiceLine(rachaKey)?.text.length).toBeGreaterThan(5);
    }
    expect(resolveVoiceLine('dragon.cheer')?.text.length).toBeGreaterThan(5);
    expect(resolveVoiceLine('dragon.bravo')?.text.length).toBeGreaterThan(5);
    expect(resolveVoiceLine('dragon.oops')?.text.length).toBeGreaterThan(5);
    expect(resolveVoiceLine('hatch.card')?.text.length).toBeGreaterThan(5);
  });
});

describe('racha: 3 aciertos seguidos', () => {
  it('suma con aciertos, se reinicia con fallos y avisa cada 3 seguidos', () => {
    expect(nextRacha(0, true)).toBe(1);
    expect(nextRacha(2, true)).toBe(3);
    expect(nextRacha(5, false)).toBe(0);
    expect(nextRacha(-2, true)).toBe(1);
    expect(isRachaMoment(0, true)).toBe(false);
    expect(isRachaMoment(1, true)).toBe(false);
    expect(isRachaMoment(2, true)).toBe(true);
    expect(isRachaMoment(2, false)).toBe(false);
    expect(isRachaMoment(4, true)).toBe(false);
    expect(isRachaMoment(5, true)).toBe(true);
    expect(RACHA_TARGET).toBe(3);
  });

  it('una secuencia con fallo en medio no dispara racha', () => {
    let streak = 0;
    const moments: number[] = [];
    for (const correct of [true, true, false, true, true, true, true, true]) {
      if (isRachaMoment(streak, correct)) moments.push(streak + 1);
      streak = nextRacha(streak, correct);
    }
    expect(moments).toEqual([3]);
    expect(streak).toBe(5);
  });
});

describe('cartas de dragón: metadatos completos', () => {
  it('cada tabla ×1..×10 tiene nombre, poder, presentación, huevo y descripción no vacíos y únicos', () => {
    expect(TABLES_INFO).toHaveLength(10);
    const powers = new Set<string>();
    const names = new Set<string>();
    for (const table of TABLE_NUMBERS) {
      const copy = dragonCopies[table];
      const info = tableInfo(table);
      expect(copy).toBeDefined();
      expect(copy.name.length).toBeGreaterThan(2);
      expect(copy.power.length).toBeGreaterThan(10);
      expect(copy.power, `el poder del ${table} debe nombrar su número`).toContain(String(table));
      expect(copy.power.endsWith('.')).toBe(true);
      expect(copy.description.length).toBeGreaterThan(10);
      expect(copy.nickname.length).toBeGreaterThan(3);
      expect(copy.eggName.length).toBeGreaterThan(3);
      expect(info.power).toBe(copy.power);
      expect(info.name).toBe(copy.name);
      powers.add(copy.power);
      names.add(copy.name);
    }
    expect(powers.size).toBe(10);
    expect(names.size).toBe(10);
    for (const table of TABLE_NUMBERS) {
      // La eclosión habla el nombre y la presentación del dragón en todas las tablas.
      expect(resolveVoiceLine('hatch', { table })?.text.length).toBeGreaterThan(10);
      expect(tableInfo(table).eggPattern.length).toBeGreaterThan(2);
    }
  });
});
