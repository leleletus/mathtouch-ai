import type { AnswerValue, Exercise } from '../../core/types';

/** Datos del reconocedor que se guardan en la telemetría. */
export interface RecogMeta {
  ms?: number;
  confidence?: number;
  retries?: number;
  /** Modo Manos: tiempo de confirmación que estaba configurado. */
  holdMs?: number;
}

export interface InputProps {
  exercise: Exercise;
  /** No se aceptan respuestas (se está mostrando el resultado). */
  disabled: boolean;
  /** El juego está en pausa o en segundo plano: hay que soltar cámara y micrófono. */
  paused: boolean;
  onAnswer: (given: AnswerValue, meta?: RecogMeta) => void;
  /** El modo no se puede usar (sin permiso, sin cámara…): pasar a botones. */
  onFallback: () => void;
  result: { given: AnswerValue | null; correct: boolean } | null;
}
