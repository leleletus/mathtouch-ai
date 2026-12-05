// Gemelo de ml/adaptive/contract.py. La paridad se comprueba en tests/parity.test.ts.
import type { Action, AdaptAnswer, Level } from '../types';

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 5;
export const TARGET_SUCCESS = 0.8;
export const SLOPE = 1.5;
export const N_FEATURES = 12;

export const MIN_ANSWERS_BEFORE_ADAPT = 3;
export const MIN_ANSWERS_AT_LEVEL = 2;

export function pCorrect(theta: number, level: number, guess: number): number {
  return guess + (1 - guess) / (1 + Math.exp(-SLOPE * (theta - level)));
}

export function optimalLevel(theta: number, guess: number): Level {
  let best = MIN_LEVEL;
  let bestGap = Infinity;
  for (let level = MIN_LEVEL; level <= MAX_LEVEL; level++) {
    const gap = Math.abs(pCorrect(theta, level, guess) - TARGET_SUCCESS);
    if (gap < bestGap - 1e-12) {
      best = level;
      bestGap = gap;
    }
  }
  return best as Level;
}

export function clampLevel(level: number): Level {
  return Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, Math.round(level))) as Level;
}

function tailCount(history: AdaptAnswer[], keep: (a: AdaptAnswer) => boolean): number {
  let n = 0;
  for (let i = history.length - 1; i >= 0 && keep(history[i]); i--) n++;
  return n;
}

const clipRt = (x: number) => Math.max(0, Math.min(3, x));

/** Variables observables de la sesión, en el mismo orden que FEATURE_NAMES de Python. */
export function extractFeatures(history: AdaptAnswer[], level: number, guess: number): Float32Array {
  return Float32Array.from(featureValues(history, level, guess));
}

/** Igual que extractFeatures pero en doble precisión, para comparar con umbrales. */
export function featureValues(history: AdaptAnswer[], level: number, guess: number): number[] {
  const last5 = history.slice(-5);
  const last10 = history.slice(-10);
  const acc = (items: AdaptAnswer[]) =>
    items.length ? items.filter((a) => a.correct).length / items.length : 0.5;
  const atLevel = last10.filter((a) => a.level === level);
  const last = history[history.length - 1];

  return [
    acc(last5),
    acc(last10),
    acc(atLevel),
    last5.length ? last5.reduce((s, a) => s + clipRt(a.rtRatio), 0) / last5.length : 1,
    last ? clipRt(last.rtRatio) : 1,
    Math.min(tailCount(history, (a) => !a.correct), 5),
    Math.min(tailCount(history, (a) => a.correct), 10),
    level,
    Math.min(tailCount(history, (a) => a.level === level), 10),
    last?.correct ? 1 : 0,
    guess,
    Math.min(history.length, 10),
  ];
}

/** Guarda común a todos los modelos: evita decidir con pocos datos u oscilar. */
export function guardAllowsChange(history: AdaptAnswer[], level: number): boolean {
  if (history.length < MIN_ANSWERS_BEFORE_ADAPT) return false;
  return tailCount(history, (a) => a.level === level) >= MIN_ANSWERS_AT_LEVEL;
}

// ── Reglas (línea base del proyecto original) ────────────────────────────────

export function rulesAction(history: AdaptAnswer[], level: number, guess: number): Action {
  const f = featureValues(history, level, guess);
  const acc10 = f[1];
  const consecErrors = f[5];
  const streak = f[6];
  if (consecErrors >= 3) return -1;
  if (streak >= 5) return 1;
  if (acc10 > 0.8) return 1;
  if (acc10 < 0.5) return -1;
  return 0;
}

// ── Estimador bayesiano de habilidad (IRT en línea) ──────────────────────────

const BAYES_GRID = Array.from({ length: 71 }, (_, i) => -0.5 + 0.1 * i);
const BAYES_SLIP = 0.04;
const BAYES_FORGET = 0.94;

export function bayesPosterior(history: AdaptAnswer[], guess: number): number[] {
  const logPost = new Array<number>(BAYES_GRID.length).fill(0);
  for (const a of history) {
    for (let i = 0; i < BAYES_GRID.length; i++) {
      const p = pCorrect(BAYES_GRID[i], a.level, guess) * (1 - BAYES_SLIP);
      logPost[i] = BAYES_FORGET * logPost[i] + Math.log(a.correct ? p : 1 - p);
    }
  }
  const top = Math.max(...logPost);
  const weights = logPost.map((v) => Math.exp(v - top));
  const total = weights.reduce((s, w) => s + w, 0);
  return weights.map((w) => w / total);
}

export function bayesTheta(history: AdaptAnswer[], guess: number): number {
  const post = bayesPosterior(history, guess);
  return post.reduce((s, w, i) => s + w * BAYES_GRID[i], 0);
}

export function bayesAction(history: AdaptAnswer[], level: number, guess: number): Action {
  const target = optimalLevel(bayesTheta(history, guess), guess);
  return (target > level ? 1 : target < level ? -1 : 0) as Action;
}
