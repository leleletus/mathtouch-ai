// Prueba de extremo a extremo del lector de dígitos: toma muestras de MNIST,
// las "dibuja" en un lienzo grande como lo haría un niño (trazo binario, en
// cualquier parte del lienzo, varios dígitos seguidos) y comprueba que el
// preprocesado de la app + el ONNX las leen bien.
import { beforeAll, describe, expect, it } from 'vitest';
import { inkFromRgba } from '../src/ml/digit-prep';
import { recognizeGrid, type DigitInfer } from '../src/ml/digits';
import { openModel, readJson } from './helpers';

interface Sample { label: number; pixels: number[] }

const samples = readJson<Sample[]>('ml/artifacts/digits_samples.json');
const CANVAS = 420;

/** Pinta una muestra 28×28 ampliada en el lienzo, con trazo binario. */
function paint(canvas: Uint8ClampedArray, sample: Sample, left: number, top: number, size: number): void {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // interpolación bilineal de la muestra
      const sx = Math.min(27, (x / size) * 28 - 0.5);
      const sy = Math.min(27, (y / size) * 28 - 0.5);
      const x0 = Math.max(0, Math.floor(sx));
      const y0 = Math.max(0, Math.floor(sy));
      const x1 = Math.min(27, x0 + 1);
      const y1 = Math.min(27, y0 + 1);
      const fx = Math.max(0, sx - x0);
      const fy = Math.max(0, sy - y0);
      const p = sample.pixels;
      const v =
        p[y0 * 28 + x0] * (1 - fx) * (1 - fy) + p[y0 * 28 + x1] * fx * (1 - fy) +
        p[y1 * 28 + x0] * (1 - fx) * fy + p[y1 * 28 + x1] * fx * fy;
      const cx = left + x;
      const cy = top + y;
      if (v > 90 && cx >= 0 && cy >= 0 && cx < CANVAS && cy < CANVAS) canvas[(cy * CANVAS + cx) * 4 + 3] = 255;
    }
  }
}

describe('lector de dígitos dibujados', () => {
  let infer: DigitInfer;
  beforeAll(async () => {
    const run = await openModel('public/models/digits_cnn.onnx');
    infer = (pixels, n) => run(pixels, [n, 1, 28, 28]);
  });

  it('un lienzo vacío no devuelve número', async () => {
    const r = await recognizeGrid(inkFromRgba(new Uint8ClampedArray(CANVAS * CANVAS * 4), CANVAS, CANVAS), infer);
    expect(r.value).toBeNull();
    expect(r.problem).toBe('empty');
  });

  it('lee un dígito en distintos tamaños y posiciones', async () => {
    let ok = 0;
    for (let i = 0; i < samples.length; i++) {
      const canvas = new Uint8ClampedArray(CANVAS * CANVAS * 4);
      const size = [140, 220, 300][i % 3];
      paint(canvas, samples[i], (i * 37) % (CANVAS - size), (i * 53) % (CANVAS - size), size);
      const r = await recognizeGrid(inkFromRgba(canvas, CANVAS, CANVAS), infer);
      if (r.value === samples[i].label) ok++;
    }
    const accuracy = ok / samples.length;
    console.log(`un dígito: ${(accuracy * 100).toFixed(1)} % (${ok}/${samples.length})`);
    expect(accuracy).toBeGreaterThan(0.96);
  });

  it('lee números de dos y tres dígitos', async () => {
    let ok = 0;
    let total = 0;
    for (let i = 0; i + 2 < samples.length; i += 7) {
      for (const count of [2, 3]) {
        const picks = Array.from({ length: count }, (_, k) => samples[(i + k * 41) % samples.length]);
        if (picks[0].label === 0) continue; // un número no empieza por 0
        const canvas = new Uint8ClampedArray(CANVAS * CANVAS * 4);
        const size = count === 2 ? 190 : 135;
        picks.forEach((s, k) => paint(canvas, s, 8 + k * (size + 2), 120 + (k % 2) * 14, size));
        const r = await recognizeGrid(inkFromRgba(canvas, CANVAS, CANVAS), infer);
        total++;
        if (r.value === Number(picks.map((p) => p.label).join(''))) ok++;
      }
    }
    const accuracy = ok / total;
    console.log(`varios dígitos: ${(accuracy * 100).toFixed(1)} % (${ok}/${total})`);
    expect(accuracy).toBeGreaterThan(0.9);
  });
});
