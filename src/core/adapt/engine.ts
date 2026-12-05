import type { Action, AdaptAnswer, AdapterId, Decision, Level } from '../types';
import {
  bayesAction,
  bayesTheta,
  clampLevel,
  extractFeatures,
  guardAllowsChange,
  rulesAction,
} from './contract';

/** Modelo entrenado que devuelve probabilidades [bajar, mantener, subir]. */
export interface ProbModel {
  predict(features: Float32Array): Promise<[number, number, number]>;
}

export type ModelLoader = (id: 'rf' | 'mlp') => Promise<ProbModel>;

export const ADAPTER_INFO: Record<AdapterId, { name: string; description: string }> = {
  bayes: {
    name: 'Bayesiano (IRT)',
    description: 'Estima la habilidad del alumno con cada respuesta. No necesita entrenamiento.',
  },
  rules: {
    name: 'Reglas',
    description: 'Umbrales fijos: sube con más de 80 % de aciertos, baja con menos de 50 %.',
  },
  rf: {
    name: 'Random Forest',
    description: '40 árboles de decisión entrenados con alumnos simulados (ONNX).',
  },
  mlp: {
    name: 'Red neuronal (MLP)',
    description: 'Red de 3 capas y 1 900 parámetros entrenada con alumnos simulados (ONNX).',
  },
  fixed: {
    name: 'Fijo',
    description: 'Sin adaptación: la dificultad no cambia. Sirve como grupo de control.',
  },
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class AdaptEngine {
  private cache = new Map<'rf' | 'mlp', Promise<ProbModel>>();

  constructor(private loader: ModelLoader) {}

  /** Descarga y compila el modelo por adelantado para no hacer esperar al niño. */
  preload(model: AdapterId): void {
    if (model === 'rf' || model === 'mlp') this.get(model).catch(() => undefined);
  }

  private get(id: 'rf' | 'mlp'): Promise<ProbModel> {
    let p = this.cache.get(id);
    if (!p) {
      p = this.loader(id);
      p.catch(() => this.cache.delete(id));
      this.cache.set(id, p);
    }
    return p;
  }

  async decide(model: AdapterId, history: AdaptAnswer[], level: Level, guess: number): Promise<Decision> {
    const t0 = now();
    let action: Action = 0;
    let probs: Decision['probs'];
    let confidence = 1;
    let reason = '';
    let fallback = false;

    if (model === 'fixed') {
      reason = 'Dificultad fija.';
    } else if (model === 'rules') {
      action = rulesAction(history, level, guess);
      reason = 'Umbrales de aciertos y rachas.';
    } else if (model === 'rf' || model === 'mlp') {
      try {
        const net = await this.get(model);
        probs = await net.predict(extractFeatures(history, level, guess));
        const best = probs.indexOf(Math.max(...probs));
        action = (best - 1) as Action;
        confidence = probs[best];
        reason = `El modelo ve ${Math.round(confidence * 100)} % de probabilidad.`;
      } catch {
        fallback = true;
      }
    }

    if (model === 'bayes' || fallback) {
      action = bayesAction(history, level, guess);
      const theta = bayesTheta(history, guess);
      reason = `Habilidad estimada: ${theta.toFixed(1)}.`;
    }

    const guarded = model !== 'fixed' && action !== 0 && !guardAllowsChange(history, level);
    if (guarded) action = 0;

    return {
      model,
      action,
      newLevel: clampLevel(level + action),
      probs,
      confidence,
      reason,
      guarded,
      fallback: fallback || undefined,
      latencyMs: now() - t0,
    };
  }

  async compareAll(history: AdaptAnswer[], level: Level, guess: number): Promise<Decision[]> {
    const ids: AdapterId[] = ['bayes', 'rules', 'rf', 'mlp'];
    return Promise.all(ids.map((id) => this.decide(id, history, level, guess)));
  }
}
