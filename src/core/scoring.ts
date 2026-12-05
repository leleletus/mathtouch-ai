import type { ExerciseKind, InputMode, Level } from './types';

export const ROUND_LENGTH = 10;

/** Segundos que un alumno tarda normalmente en un ejercicio de cada nivel. */
const BASE_SECONDS: Record<Level, number> = { 1: 5, 2: 7, 3: 10, 4: 14, 5: 18 };

const KIND_FACTOR: Record<ExerciseKind, number> = {
  add: 1, sub: 1, mul: 1, div: 1.1, mixed: 1.3, sequence: 1.4, problem: 1.9, compare: 0.8,
};

/** Dibujar, mostrar dedos o hablar lleva más tiempo que tocar un botón. */
const MODE_FACTOR: Record<InputMode, number> = { buttons: 1, draw: 1.5, camera: 1.6, voice: 1.4 };

export function expectedSeconds(level: Level, kind: ExerciseKind, mode: InputMode): number {
  return BASE_SECONDS[level] * KIND_FACTOR[kind] * MODE_FACTOR[mode];
}

/** Tiempo de respuesta normalizado: 1 = lo esperado, <1 rápido, >1 lento. */
export function rtRatio(seconds: number, level: Level, kind: ExerciseKind, mode: InputMode): number {
  return Math.max(0.05, seconds / expectedSeconds(level, kind, mode));
}

export function comboMultiplier(combo: number): number {
  if (combo >= 10) return 3;
  if (combo >= 5) return 2;
  if (combo >= 3) return 1.5;
  return 1;
}

/** Puntos por un acierto. `combo` ya incluye la respuesta actual. */
export function pointsFor(level: Level, ratio: number, combo: number, hintUsed: boolean): number {
  const speedBonus = ratio < 0.6 ? 5 : ratio < 1 ? 2 : 0;
  const base = level * 10 + speedBonus;
  return Math.round(base * comboMultiplier(combo) * (hintUsed ? 0.5 : 1));
}

export function starsFor(correct: number, total: number): 0 | 1 | 2 | 3 {
  if (total === 0) return 0;
  const acc = correct / total;
  if (acc >= 0.9) return 3;
  if (acc >= 0.7) return 2;
  if (acc >= 0.4) return 1;
  return 0;
}

const DAY_MS = 86_400_000;
/** Número de día local (para rachas y calendario). */
export const dayIndex = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60_000) / DAY_MS);

/** Racha de días seguidos practicando. */
export function nextDailyStreak(current: number, lastPlayed: number | null, now = new Date()): number {
  if (lastPlayed === null) return 1;
  const gap = dayIndex(now) - dayIndex(new Date(lastPlayed));
  if (gap <= 0) return Math.max(1, current);
  return gap === 1 ? current + 1 : 1;
}

/** Racha vigente: si pasó más de un día sin jugar, ya se perdió. */
export function activeStreak(streak: number, lastPlayed: number | null, now = new Date()): number {
  if (lastPlayed === null) return 0;
  return dayIndex(now) - dayIndex(new Date(lastPlayed)) <= 1 ? streak : 0;
}

/** Rondas que hay que completar cada día para cumplir la meta. */
export const DAILY_GOAL = 2;

/** Días de la semana actual (lunes a domingo) como números de día. */
export function weekDays(now = new Date()): number[] {
  const today = dayIndex(now);
  const monday = today - ((now.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, i) => monday + i);
}
