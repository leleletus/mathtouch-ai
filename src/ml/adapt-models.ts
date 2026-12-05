import type { ModelLoader } from '../core/adapt/engine';
import { N_FEATURES } from '../core/adapt/contract';

const FILES = { rf: 'models/adapt_rf.onnx', mlp: 'models/adapt_mlp.onnx' } as const;

/** Carga los modelos adaptativos entrenados (ONNX) para el motor de adaptación. */
export const loadAdaptModel: ModelLoader = async (id) => {
  const { createSession, runProbabilities } = await import('./ort');
  const session = await createSession(FILES[id]);
  return {
    async predict(features) {
      const p = await runProbabilities(session, features, [1, N_FEATURES]);
      return [p[0], p[1], p[2]];
    },
  };
};
