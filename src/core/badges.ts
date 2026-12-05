// Insignias coleccionables: pequeñas metas que dan ganas de seguir jugando.
import type { ExerciseKind, InputMode, Level } from './types';

/** Lo que una insignia necesita saber del jugador. */
export interface BadgeFacts {
  level: Level;
  answers: number;
  stars: number;
  bestCombo: number;
  dailyStreak: number;
  roundsPlayed: number;
  byMode: Partial<Record<InputMode, { n: number }>>;
  byKind: Partial<Record<ExerciseKind, { n: number; correct: number }>>;
  /** Última ronda terminada, si la hay. */
  lastRound?: { correct: number; total: number; avgSeconds: number };
}

export interface Badge {
  id: string;
  icon: string;
  name: string;
  /** Cómo se consigue (se muestra mientras está bloqueada). */
  how: string;
  earned: (f: BadgeFacts) => boolean;
}

const usedModes = (f: BadgeFacts) => Object.values(f.byMode).filter((m) => m && m.n > 0).length;

export const BADGES: Badge[] = [
  { id: 'first-round', icon: '🎉', name: 'Primera ronda', how: 'Termina tu primera ronda', earned: (f) => f.roundsPlayed >= 1 },
  { id: 'perfect', icon: '💯', name: 'Ronda perfecta', how: 'Acierta las 10 de una ronda', earned: (f) => !!f.lastRound && f.lastRound.correct === f.lastRound.total },
  { id: 'combo-5', icon: '🔥', name: 'En racha', how: 'Acierta 5 seguidas', earned: (f) => f.bestCombo >= 5 },
  { id: 'combo-10', icon: '⚡', name: 'Imparable', how: 'Acierta 10 seguidas', earned: (f) => f.bestCombo >= 10 },
  { id: 'speedy', icon: '🚀', name: 'Rayo veloz', how: 'Ronda con 8 aciertos en menos de 5 s cada una', earned: (f) => !!f.lastRound && f.lastRound.correct >= 8 && f.lastRound.avgSeconds < 5 },
  { id: 'streak-3', icon: '📅', name: 'Tres días', how: 'Juega 3 días seguidos', earned: (f) => f.dailyStreak >= 3 },
  { id: 'streak-7', icon: '🏆', name: 'Semana completa', how: 'Juega 7 días seguidos', earned: (f) => f.dailyStreak >= 7 },
  { id: 'level-3', icon: '🧮', name: 'Calculista', how: 'Llega al nivel 3', earned: (f) => f.level >= 3 },
  { id: 'level-5', icon: '🧠', name: 'Genio', how: 'Llega al nivel 5', earned: (f) => f.level >= 5 },
  { id: 'hundred', icon: '💪', name: '100 ejercicios', how: 'Resuelve 100 ejercicios', earned: (f) => f.answers >= 100 },
  { id: 'stars-30', icon: '⭐', name: 'Coleccionista', how: 'Gana 30 estrellas', earned: (f) => f.stars >= 30 },
  { id: 'artist', icon: '✏️', name: 'Artista', how: 'Responde 10 veces dibujando', earned: (f) => (f.byMode.draw?.n ?? 0) >= 10 },
  { id: 'hands', icon: '🖐️', name: 'Manos mágicas', how: 'Responde 10 veces con tus dedos', earned: (f) => (f.byMode.camera?.n ?? 0) >= 10 },
  { id: 'voice', icon: '🎤', name: 'Voz de trueno', how: 'Responde 10 veces con tu voz', earned: (f) => (f.byMode.voice?.n ?? 0) >= 10 },
  { id: 'explorer', icon: '🧭', name: 'Explorador total', how: 'Prueba las 4 formas de responder', earned: (f) => usedModes(f) >= 4 },
];

/** Insignias que el jugador acaba de ganar (las que cumple y aún no tenía). */
export function newBadges(facts: BadgeFacts, owned: readonly string[]): Badge[] {
  return BADGES.filter((b) => !owned.includes(b.id) && b.earned(facts));
}
