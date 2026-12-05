import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-web';

export const root = resolve(__dirname, '..');

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(resolve(root, path), 'utf8')) as T;
}

/** Abre un modelo ONNX con el mismo runtime (WASM) que usa la app. */
export async function openModel(path: string) {
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
  const session = await ort.InferenceSession.create(readFileSync(resolve(root, path)));
  return async (input: Float32Array, dims: number[]): Promise<Float32Array> => {
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, dims) }, ['probabilities']);
    return out.probabilities.data as Float32Array;
  };
}
