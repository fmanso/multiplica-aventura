/**
 * Guion de la explicación de Ver (M3.5): un mini-cuento en 3 tiempos
 * (gancho del dragón → contamos juntos → ¡cuenta tú! → revelación → cuadrícula)
 * con 2–3 variantes por hecho que rotan de forma determinista.
 *
 * Cada hecho (a × b) recibe un desfase estable por sus números y, en cada
 * reproducción (avance normal u "Otra vez"), se suma 1: así la segunda vez
 * nunca suena igual y todas las variantes acaban saliendo. Sin azar.
 */

export type VerHookKey = 'ver.hook0' | 'ver.hook1';
export type VerCountKey = 'groups' | 'ver.count1' | 'ver.count2';
export type VerTotalKey = 'exclaim' | 'ver.total1';

export const VER_HOOK_VARIANTS = 2 as const;
export const VER_COUNT_VARIANTS = 3 as const;
export const VER_TOTAL_VARIANTS = 2 as const;

export interface VerStoryPlan {
  /** Variante del gancho (0..1). */
  hook: number;
  /** Variante de "contamos juntos" (0..2). */
  count: number;
  /** Variante de la revelación del total (0..1). */
  total: number;
}

/** Desfase estable por hecho (0..5): hechos distintos empiezan por variantes distintas. */
export function verStorySeed(a: number, b: number): number {
  const table = Number.isFinite(a) ? Math.trunc(a) : 0;
  const factor = Number.isFinite(b) ? Math.trunc(b) : 0;
  const product = table * factor;
  return (((table * 5 + factor * 3 + product + 1) % 6) + 6) % 6;
}

/** Plan de variantes para la reproducción `playIndex` (0 = primera vez) del hecho a × b. */
export function verStoryPlan(a: number, b: number, playIndex = 0): VerStoryPlan {
  const play = Number.isFinite(playIndex) ? Math.max(0, Math.trunc(playIndex)) : 0;
  const seed = verStorySeed(a, b);
  return {
    hook: (seed + play) % VER_HOOK_VARIANTS,
    count: (seed + play) % VER_COUNT_VARIANTS,
    total: (seed + play) % VER_TOTAL_VARIANTS,
  };
}

export function verHookKey(variant: number): VerHookKey {
  return variant % 2 === 0 ? 'ver.hook0' : 'ver.hook1';
}

export function verCountKey(variant: number): VerCountKey {
  const index = ((variant % 3) + 3) % 3;
  return index === 0 ? 'groups' : index === 1 ? 'ver.count1' : 'ver.count2';
}

export function verTotalKey(variant: number): VerTotalKey {
  return variant % 2 === 0 ? 'exclaim' : 'ver.total1';
}

/** Clave de la frase "¡Cuenta tú!" (3 variantes fijas en voz de dragón). */
export function verYourTurnKey(variant: number): 'ver.yourTurn.0' | 'ver.yourTurn.1' | 'ver.yourTurn.2' {
  const index = ((variant % 3) + 3) % 3;
  return `ver.yourTurn.${index}` as 'ver.yourTurn.0' | 'ver.yourTurn.1' | 'ver.yourTurn.2';
}

/** Puntuación de racha: acierto suma, fallo vuelve a cero. */
export function nextRacha(streak: number, correct: boolean): number {
  const base = Number.isFinite(streak) && streak > 0 ? Math.trunc(streak) : 0;
  return correct ? base + 1 : 0;
}

export const RACHA_TARGET = 3;

/** ¿Este acierto completa una racha de 3 (3, 6, 9…)? */
export function isRachaMoment(previousStreak: number, correct: boolean): boolean {
  if (!correct) return false;
  const next = nextRacha(previousStreak, true);
  return next > 0 && next % RACHA_TARGET === 0;
}

/** Cuántas variantes tiene cada frase hablada de Ver (para tests y UI). */
export const VER_TOTAL_SCRIPT_LINES = VER_HOOK_VARIANTS + VER_COUNT_VARIANTS + VER_TOTAL_VARIANTS + 3;
