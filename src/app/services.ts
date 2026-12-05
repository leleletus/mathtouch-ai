import { AdaptEngine } from '../core/adapt/engine';
import { loadAdaptModel } from '../ml/adapt-models';
import type { DigitRecognizer } from '../ml/digits';

/** Motor de adaptación compartido por toda la app. */
export const engine = new AdaptEngine(loadAdaptModel);

let digits: Promise<DigitRecognizer> | undefined;

/** Lector de dígitos: se carga una vez y se reutiliza. */
export function getDigitRecognizer(): Promise<DigitRecognizer> {
  if (!digits) {
    digits = import('../ml/digits').then((m) => m.DigitRecognizer.load());
    digits.catch(() => (digits = undefined));
  }
  return digits;
}
