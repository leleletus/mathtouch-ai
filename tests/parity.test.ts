// Comprueba que la app calcula exactamente lo mismo que el código de
// entrenamiento en Python (ml/adaptive/contract.py) y que los ONNX exportados
// dan en el runtime web las mismas probabilidades que en Python.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  bayesAction,
  bayesTheta,
  extractFeatures,
  guardAllowsChange,
  rulesAction,
} from '../src/core/adapt/contract';
import { AdaptEngine } from '../src/core/adapt/engine';
import type { AdaptAnswer, Level } from '../src/core/types';
import { openModel, readJson } from './helpers';

interface Fixture {
  history: AdaptAnswer[];
  level: number;
  guess: number;
  features: number[];
  rules: number;
  bayes: number;
  bayesTheta: number;
  guard: boolean;
  rfProbs: number[];
  mlpProbs: number[];
}

const fixtures = readJson<Fixture[]>('ml/artifacts/adaptive_fixtures.json');

describe('paridad con el entrenamiento en Python', () => {
  it('tiene casos de prueba', () => {
    expect(fixtures.length).toBeGreaterThan(30);
  });

  it('extrae las mismas variables', () => {
    for (const f of fixtures) {
      const got = Array.from(extractFeatures(f.history, f.level, f.guess));
      got.forEach((v, i) => expect(v).toBeCloseTo(f.features[i], 4));
    }
  });

  it('las políticas de reglas y bayesiana deciden igual', () => {
    for (const f of fixtures) {
      expect(rulesAction(f.history, f.level, f.guess)).toBe(f.rules);
      expect(bayesAction(f.history, f.level, f.guess)).toBe(f.bayes);
      expect(bayesTheta(f.history, f.guess)).toBeCloseTo(f.bayesTheta, 3);
      expect(guardAllowsChange(f.history, f.level)).toBe(f.guard);
    }
  });

  describe('modelos ONNX en el runtime web', () => {
    let rf: Awaited<ReturnType<typeof openModel>>;
    let mlp: Awaited<ReturnType<typeof openModel>>;
    beforeAll(async () => {
      rf = await openModel('public/models/adapt_rf.onnx');
      mlp = await openModel('public/models/adapt_mlp.onnx');
    });

    it('dan las mismas probabilidades que en Python', async () => {
      for (const f of fixtures) {
        const x = extractFeatures(f.history, f.level, f.guess);
        const a = await rf(x, [1, 12]);
        const b = await mlp(x, [1, 12]);
        f.rfProbs.forEach((p, i) => expect(a[i]).toBeCloseTo(p, 3));
        f.mlpProbs.forEach((p, i) => expect(b[i]).toBeCloseTo(p, 3));
      }
    });

    it('el motor aplica la guarda y limita el nivel a 1..5', async () => {
      const engine = new AdaptEngine(async (id) => {
        const run = id === 'rf' ? rf : mlp;
        return { predict: async (x) => { const p = await run(x, [1, 12]); return [p[0], p[1], p[2]]; } };
      });
      const allRight: AdaptAnswer[] = Array.from({ length: 8 }, () => ({ correct: true, rtRatio: 0.5, level: 5 }));
      const allWrong: AdaptAnswer[] = Array.from({ length: 8 }, () => ({ correct: false, rtRatio: 2, level: 1 }));
      for (const model of ['bayes', 'rules', 'rf', 'mlp'] as const) {
        const up = await engine.decide(model, allRight, 5 as Level, 0);
        expect(up.newLevel).toBe(5);
        const down = await engine.decide(model, allWrong, 1 as Level, 0);
        expect(down.newLevel).toBe(1);
        // Con solo dos respuestas ningún modelo puede cambiar el nivel.
        const early = await engine.decide(model, allRight.slice(0, 2).map((a) => ({ ...a, level: 2 })), 2 as Level, 0);
        expect(early.action).toBe(0);
        // Ocho aciertos rápidos seguidos en nivel 2: todos deben subir.
        const easy = await engine.decide(model, allRight.map((a) => ({ ...a, level: 2 })), 2 as Level, 0);
        expect(easy.action).toBe(1);
        // Ocho fallos seguidos en nivel 4: todos deben bajar.
        const hard = await engine.decide(model, allWrong.map((a) => ({ ...a, level: 4 })), 4 as Level, 0);
        expect(hard.action).toBe(-1);
      }
      const fixed = await engine.decide('fixed', allRight, 3 as Level, 0);
      expect(fixed.action).toBe(0);
    });

    it('si un modelo no carga, usa el bayesiano y lo marca', async () => {
      const engine = new AdaptEngine(async () => { throw new Error('sin modelo'); });
      const history: AdaptAnswer[] = Array.from({ length: 6 }, () => ({ correct: true, rtRatio: 0.5, level: 1 }));
      const d = await engine.decide('mlp', history, 1 as Level, 0);
      expect(d.fallback).toBe(true);
      expect(d.action).toBe(1);
    });
  });
});
