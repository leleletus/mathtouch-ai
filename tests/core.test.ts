import { describe, expect, it } from 'vitest';
import { MAX_ANSWER, generateExercise, isCorrect } from '../src/core/exercises';
import { firstNumber, parseSpanishNumber } from '../src/core/numbers-es';
import { seededRng } from '../src/core/rng';
import { BADGES, newBadges, type BadgeFacts } from '../src/core/badges';
import { activeStreak, comboMultiplier, dayIndex, nextDailyStreak, pointsFor, rtRatio, starsFor, weekDays } from '../src/core/scoring';
import type { InputMode, Level } from '../src/core/types';

/** Evalúa una expresión aritmética del enunciado para comprobar la respuesta. */
function evaluate(expr: string): number {
  const js = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!/^[\d\s+\-*/()]+$/.test(js)) throw new Error(`expresión inesperada: ${expr}`);
  return Function(`"use strict"; return (${js});`)() as number;
}

const MODES: InputMode[] = ['buttons', 'draw', 'camera', 'voice'];
const LEVELS: Level[] = [1, 2, 3, 4, 5];

describe('generador de ejercicios', () => {
  it('genera ejercicios válidos en todos los niveles y modos', () => {
    const rng = seededRng(7);
    for (const mode of MODES) {
      for (const level of LEVELS) {
        for (let i = 0; i < 400; i++) {
          const ex = generateExercise({ level, mode, rng });
          expect(ex.level).toBe(level);
          expect(ex.prompt.length).toBeGreaterThan(2);
          expect(ex.prompt).not.toMatch(/undefined|NaN|null/);
          expect(ex.hint.length).toBeGreaterThan(5);

          if (typeof ex.answer === 'number') {
            expect(Number.isInteger(ex.answer)).toBe(true);
            expect(ex.answer).toBeGreaterThanOrEqual(0);
            expect(ex.answer).toBeLessThanOrEqual(MAX_ANSWER[mode]);
            expect(ex.options).toHaveLength(4);
          } else {
            expect(mode).toBe('buttons');
            expect(ex.options).toEqual(['<', '=', '>']);
          }
          expect(new Set(ex.options).size).toBe(ex.options.length);
          expect(ex.options.filter((o) => isCorrect(ex, o))).toHaveLength(1);
          for (const o of ex.options) if (typeof o === 'number') expect(o).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('la respuesta guardada coincide con la operación mostrada', () => {
    const rng = seededRng(11);
    let checked = 0;
    for (const mode of MODES) {
      for (const level of LEVELS) {
        for (let i = 0; i < 400; i++) {
          const ex = generateExercise({ level, mode, rng });
          if (ex.kind === 'problem' || ex.kind === 'sequence') continue;
          if (ex.kind === 'compare') {
            const [left, right] = ex.prompt.split('▢');
            const l = evaluate(left);
            const r = evaluate(right);
            expect(ex.answer).toBe(l < r ? '<' : l > r ? '>' : '=');
          } else if (ex.prompt.includes('▢')) {
            // "7 + ▢ = 12": al sustituir la respuesta, la igualdad se cumple.
            const [left, right] = ex.prompt.replace('▢', String(ex.answer)).split('=');
            expect(evaluate(left)).toBe(evaluate(right));
          } else {
            expect(evaluate(ex.prompt)).toBe(ex.answer);
          }
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(3000);
  });

  it('las secuencias siguen su patrón', () => {
    const rng = seededRng(3);
    for (const level of [1, 2] as Level[]) {
      for (let i = 0; i < 100; i++) {
        const ex = generateExercise({ level, mode: 'buttons', rng, kind: 'sequence' });
        const shown = ex.prompt.replace(', ▢', '').split(', ').map(Number);
        const step = shown[1] - shown[0];
        expect(ex.answer).toBe(shown[shown.length - 1] + step);
      }
    }
  });

  it('en modo manos la respuesta siempre cabe en diez dedos', () => {
    const rng = seededRng(5);
    for (const level of LEVELS) {
      for (let i = 0; i < 500; i++) {
        const ex = generateExercise({ level, mode: 'camera', rng });
        expect(ex.answer as number).toBeLessThanOrEqual(10);
      }
    }
  });

  it('no repite los enunciados recientes', () => {
    const rng = seededRng(9);
    const recent: string[] = [];
    for (let i = 0; i < 60; i++) {
      const ex = generateExercise({ level: 2, mode: 'buttons', rng, avoid: recent.slice(-6) });
      expect(recent.slice(-6)).not.toContain(ex.prompt);
      recent.push(ex.prompt);
    }
  });

  it('los niveles altos piden números más grandes', () => {
    const rng = seededRng(13);
    const mean = (level: Level) => {
      let sum = 0;
      for (let i = 0; i < 300; i++) sum += generateExercise({ level, mode: 'voice', rng, kind: 'add' }).answer as number;
      return sum / 300;
    };
    const means = LEVELS.map(mean);
    for (let i = 1; i < means.length; i++) expect(means[i]).toBeGreaterThan(means[i - 1]);
  });
});

describe('números hablados en español', () => {
  const cases: [string, number | null][] = [
    ['cero', 0], ['siete', 7], ['dieciséis', 16], ['veintitrés', 23], ['treinta y cinco', 35],
    ['cuarenta', 40], ['cien', 100], ['ciento dos', 102], ['doscientos cuarenta y ocho', 248],
    ['novecientos noventa y nueve', 999], ['quinientos', 500], ['42', 42], ['son 15', 15],
    ['es veintiuno', 21], ['la respuesta es ochenta y uno', 81], ['Doce.', 12], ['hola', null], ['', null],
  ];
  it.each(cases)('"%s" → %s', (text, expected) => {
    expect(parseSpanishNumber(text)).toBe(expected);
  });

  it('elige la primera alternativa que sea un número válido', () => {
    expect(firstNumber(['siete te', 'ciete'], 999)).toBe(7);
    expect(firstNumber(['no sé', 'nueve'], 999)).toBe(9);
    expect(firstNumber(['mil doscientos'], 999)).toBeNull();
    expect(firstNumber(['hola'], 999)).toBeNull();
  });
});

describe('puntuación', () => {
  it('el combo multiplica los puntos y la pista los reduce', () => {
    expect(comboMultiplier(1)).toBe(1);
    expect(comboMultiplier(3)).toBe(1.5);
    expect(comboMultiplier(5)).toBe(2);
    expect(comboMultiplier(12)).toBe(3);
    expect(pointsFor(2, 1.2, 1, false)).toBe(20);
    expect(pointsFor(2, 0.5, 1, false)).toBe(25);
    expect(pointsFor(2, 1.2, 5, false)).toBe(40);
    expect(pointsFor(2, 1.2, 1, true)).toBe(10);
  });

  it('las estrellas dependen de los aciertos', () => {
    expect(starsFor(10, 10)).toBe(3);
    expect(starsFor(8, 10)).toBe(2);
    expect(starsFor(5, 10)).toBe(1);
    expect(starsFor(2, 10)).toBe(0);
  });

  it('el tiempo se normaliza por nivel, tipo y modo', () => {
    expect(rtRatio(5, 1, 'add', 'buttons')).toBeCloseTo(1);
    expect(rtRatio(5, 1, 'add', 'draw')).toBeLessThan(1);
    expect(rtRatio(5, 3, 'problem', 'buttons')).toBeLessThan(0.5);
  });

  it('la racha diaria sube, se mantiene o se reinicia', () => {
    const today = new Date(2026, 10, 13, 18, 0);
    const at = (d: number, h = 9) => new Date(2026, 10, d, h).getTime();
    expect(nextDailyStreak(0, null, today)).toBe(1);
    expect(nextDailyStreak(4, at(13), today)).toBe(4);
    expect(nextDailyStreak(4, at(12, 23), today)).toBe(5);
    expect(nextDailyStreak(4, at(10), today)).toBe(1);
  });
});

describe('insignias y racha', () => {
  const base: BadgeFacts = { level: 1, answers: 0, stars: 0, bestCombo: 0, dailyStreak: 0, roundsPlayed: 0, byMode: {}, byKind: {} };

  it('un jugador nuevo no tiene insignias', () => {
    expect(newBadges(base, [])).toEqual([]);
  });

  it('la primera ronda perfecta da dos insignias y no se repiten', () => {
    const facts = { ...base, roundsPlayed: 1, answers: 10, lastRound: { correct: 10, total: 10, avgSeconds: 8 } };
    const ids = newBadges(facts, []).map((b) => b.id);
    expect(ids).toContain('first-round');
    expect(ids).toContain('perfect');
    expect(newBadges(facts, ids)).toEqual([]);
  });

  it('cada insignia tiene id único y se puede conseguir', () => {
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
    const max: BadgeFacts = {
      level: 5, answers: 500, stars: 99, bestCombo: 20, dailyStreak: 30, roundsPlayed: 50,
      byMode: { buttons: { n: 50 }, draw: { n: 50 }, camera: { n: 50 }, voice: { n: 50 } }, byKind: {},
      lastRound: { correct: 10, total: 10, avgSeconds: 2 },
    };
    expect(newBadges(max, [])).toHaveLength(BADGES.length);
  });

  it('la racha se pierde si pasa más de un día', () => {
    const today = new Date(2026, 10, 13, 18, 0);
    const at = (d: number) => new Date(2026, 10, d, 9).getTime();
    expect(activeStreak(5, at(13), today)).toBe(5);
    expect(activeStreak(5, at(12), today)).toBe(5);
    expect(activeStreak(5, at(11), today)).toBe(0);
    expect(activeStreak(0, null, today)).toBe(0);
  });

  it('la semana va de lunes a domingo e incluye hoy', () => {
    const friday = new Date(2026, 10, 13, 12, 0);
    const days = weekDays(friday);
    expect(days).toHaveLength(7);
    expect(days[4]).toBe(dayIndex(friday));
    expect(days[6] - days[0]).toBe(6);
  });
});
