import { inkFromRgba, segmentDigits, type InkGrid } from './digit-prep';

export interface DigitResult {
  /** Número leído, o null si no se pudo leer. */
  value: number | null;
  digits: { digit: number; confidence: number }[];
  /** Confianza del dígito menos seguro. */
  confidence: number;
  ms: number;
  problem?: 'empty' | 'too-many';
}

/** Función de inferencia: recibe n imágenes 28×28 y devuelve n×10 probabilidades. */
export type DigitInfer = (pixels: Float32Array, n: number) => Promise<Float32Array>;

export const MAX_DIGITS = 3;

export async function recognizeGrid(grid: InkGrid, infer: DigitInfer): Promise<DigitResult> {
  const t0 = performance.now();
  const crops = segmentDigits(grid);
  if (!crops.length) return { value: null, digits: [], confidence: 0, ms: performance.now() - t0, problem: 'empty' };
  if (crops.length > MAX_DIGITS) {
    return { value: null, digits: [], confidence: 0, ms: performance.now() - t0, problem: 'too-many' };
  }

  const batch = new Float32Array(crops.length * 784);
  crops.forEach((c, i) => batch.set(c.pixels, i * 784));
  const probs = await infer(batch, crops.length);

  const digits = crops.map((_, i) => {
    let best = 0;
    for (let d = 1; d < 10; d++) if (probs[i * 10 + d] > probs[i * 10 + best]) best = d;
    return { digit: best, confidence: probs[i * 10 + best] };
  });
  return {
    value: Number(digits.map((d) => d.digit).join('')),
    digits,
    confidence: Math.min(...digits.map((d) => d.confidence)),
    ms: performance.now() - t0,
  };
}

export class DigitRecognizer {
  private constructor(private infer: DigitInfer) {}

  static async load(): Promise<DigitRecognizer> {
    const { createSession, runProbabilities } = await import('./ort');
    const session = await createSession('models/digits_cnn.onnx');
    const infer: DigitInfer = (pixels, n) => runProbabilities(session, pixels, [n, 1, 28, 28]);
    // Primera inferencia en frío: compila el grafo antes de que el niño dibuje.
    await infer(new Float32Array(784), 1);
    return new DigitRecognizer(infer);
  }

  recognize(image: ImageData): Promise<DigitResult> {
    return recognizeGrid(inkFromRgba(image.data, image.width, image.height), this.infer);
  }
}
