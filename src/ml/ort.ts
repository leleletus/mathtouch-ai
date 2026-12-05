// Único punto de entrada a ONNX Runtime Web. Se carga bajo demanda (import
// dinámico) para que la app arranque sin los 15 MB del runtime. El binario
// .wasm lo empaqueta Vite junto al código, así que no hay nada que descargar.
import * as ort from 'onnxruntime-web/wasm';
import { assetUrl } from './assets';

let configured = false;

function configure(): void {
  if (configured) return;
  // Un hilo: el WebView de Android no ofrece SharedArrayBuffer sin cabeceras
  // especiales, y estos modelos son tan pequeños que no lo necesitan.
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
  configured = true;
}

export type Session = ort.InferenceSession;

export async function createSession(modelPath: string): Promise<Session> {
  configure();
  return ort.InferenceSession.create(assetUrl(modelPath), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
}

/** Ejecuta un modelo con una entrada float32 y devuelve la salida `probabilities`. */
export async function runProbabilities(
  session: Session,
  input: Float32Array,
  dims: number[],
): Promise<Float32Array> {
  const feeds = { [session.inputNames[0]]: new ort.Tensor('float32', input, dims) };
  const out = await session.run(feeds, ['probabilities']);
  return out.probabilities.data as Float32Array;
}
