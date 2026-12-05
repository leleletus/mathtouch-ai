export type InputMode = 'buttons' | 'draw' | 'camera' | 'voice';

export type ExerciseKind = 'add' | 'sub' | 'mul' | 'div' | 'mixed' | 'sequence' | 'problem' | 'compare';

export type Level = 1 | 2 | 3 | 4 | 5;

export type AnswerValue = number | '<' | '=' | '>';

export interface Exercise {
  id: string;
  kind: ExerciseKind;
  level: Level;
  /** Instrucción corta ("¿Cuánto es?"). */
  title: string;
  /** Operación o enunciado que se muestra en grande. */
  prompt: string;
  layout: 'expression' | 'text';
  answer: AnswerValue;
  /** Opciones para el modo botones (incluye la correcta). */
  options: AnswerValue[];
  hint: string;
}

export type AdapterId = 'bayes' | 'rules' | 'rf' | 'mlp' | 'fixed';

/** Respuesta resumida que alimenta a los modelos de adaptación. */
export interface AdaptAnswer {
  correct: boolean;
  /** Tiempo de respuesta dividido entre el tiempo esperado. */
  rtRatio: number;
  level: number;
}

export type Action = -1 | 0 | 1;

export interface Decision {
  model: AdapterId;
  action: Action;
  newLevel: Level;
  /** Probabilidades [bajar, mantener, subir] si el modelo las da. */
  probs?: [number, number, number];
  confidence: number;
  reason: string;
  /** La guarda común impidió cambiar (pocos datos o cambio reciente). */
  guarded: boolean;
  /** El modelo pedido no cargó y se usó el bayesiano. */
  fallback?: boolean;
  latencyMs: number;
}

export const LEVEL_NAMES: Record<Level, string> = {
  1: 'Explorador',
  2: 'Aprendiz',
  3: 'Calculista',
  4: 'Experto',
  5: 'Genio',
};

export const KIND_NAMES: Record<ExerciseKind, string> = {
  add: 'Sumas',
  sub: 'Restas',
  mul: 'Multiplicación',
  div: 'División',
  mixed: 'Operaciones combinadas',
  sequence: 'Secuencias',
  problem: 'Problemas',
  compare: 'Comparar',
};

export const MODE_NAMES: Record<InputMode, string> = {
  buttons: 'Tocar',
  draw: 'Dibujar',
  camera: 'Manos',
  voice: 'Voz',
};

/**
 * Probabilidad de acertar al azar según el modo de entrada. Los modelos se
 * entrenaron con estos dos valores (ver ml/adaptive/simulator.py).
 */
export function guessRate(mode: InputMode): number {
  return mode === 'buttons' ? 0.25 : 0;
}
