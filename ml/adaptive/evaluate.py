"""Evaluación en lazo cerrado de las políticas de adaptación.

Cada política dirige la dificultad de alumnos simulados que no se usaron para
entrenar. Se mide lo que importa en el aula, no la exactitud de clasificación:
cuánto tiempo pasa el alumno en su nivel óptimo y cuánto tarda en llegar.

Uso:  python -m ml.adaptive.evaluate
Salida: ml/artifacts/policy_eval.json
"""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Callable

import numpy as np
import onnxruntime as ort

from .contract import (
    TARGET_SUCCESS,
    Answer,
    clamp_level,
    bayes_action,
    extract_features,
    guard_allows_change,
    p_correct,
    rules_action,
)
from .simulator import sample_learner

ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = ROOT / "public" / "models"
ARTIFACTS = ROOT / "ml" / "artifacts"

N_LEARNERS = 3000
SESSION_LEN = 40
START_LEVEL = 1

Policy = Callable[[list[Answer], int, float], int]


def onnx_policy(name: str) -> Policy:
    sess = ort.InferenceSession(str(MODELS_DIR / name), providers=["CPUExecutionProvider"])

    def act(history: list[Answer], level: int, guess: float) -> int:
        x = np.asarray([extract_features(history, level, guess)], dtype=np.float32)
        probs = sess.run(["probabilities"], {"features": x})[0][0]
        return int(probs.argmax()) - 1

    return act


def run(policy: Policy | None, seed: int, oracle: bool = False, fixed: int | None = None) -> dict:
    rng = random.Random(seed)
    in_zone = within_one = changes = correct_total = 0
    err_sum = 0.0
    zone_dev = 0.0
    reach_steps: list[int] = []
    late_in_zone = late_n = 0

    for _ in range(N_LEARNERS):
        learner = sample_learner(rng)
        level = fixed if fixed is not None else START_LEVEL
        history: list[Answer] = []
        reached = None
        for step in range(SESSION_LEN):
            best = learner.best_level()
            gap = abs(level - best)
            in_zone += gap == 0
            within_one += gap <= 1
            err_sum += gap
            zone_dev += abs(p_correct(learner.theta, level, learner.guess) - TARGET_SUCCESS)
            if step >= 10:
                late_in_zone += gap == 0
                late_n += 1
            if reached is None and gap == 0:
                reached = step
            ans = learner.answer(level)
            history.append(ans)
            correct_total += ans.correct

            if fixed is not None:
                continue
            if oracle:
                new_level = learner.best_level()
            elif guard_allows_change(history, level):
                new_level = clamp_level(level + policy(history, level, learner.guess))
            else:
                new_level = level
            changes += new_level != level
            level = new_level
        reach_steps.append(reached if reached is not None else SESSION_LEN)

    total = N_LEARNERS * SESSION_LEN
    return {
        "en_nivel_optimo_pct": round(100 * in_zone / total, 1),
        "en_nivel_optimo_tras_10_pct": round(100 * late_in_zone / max(1, late_n), 1) if fixed is None or True else None,
        "a_un_nivel_o_menos_pct": round(100 * within_one / total, 1),
        "error_medio_niveles": round(err_sum / total, 3),
        "desvio_medio_del_80pct": round(zone_dev / total, 3),
        "aciertos_pct": round(100 * correct_total / total, 1),
        "ejercicios_hasta_nivel_optimo": round(float(np.mean(reach_steps)), 1),
        "cambios_de_nivel_por_sesion": round(changes / N_LEARNERS, 2),
    }


def main() -> None:
    seed = 2026
    results = {
        "fijo_nivel_1": run(None, seed, fixed=1),
        "fijo_nivel_3": run(None, seed, fixed=3),
        "reglas": run(rules_action, seed),
        "bayes": run(bayes_action, seed),
        "random_forest": run(onnx_policy("adapt_rf.onnx"), seed),
        "mlp": run(onnx_policy("adapt_mlp.onnx"), seed),
        "oraculo": run(None, seed, oracle=True),
    }
    out = {
        "nota": (
            f"{N_LEARNERS} alumnos simulados × {SESSION_LEN} ejercicios, empezando en nivel {START_LEVEL}. "
            "El oráculo conoce la habilidad real y marca el techo alcanzable. "
            "Resultados de simulación: hay que validarlos con datos reales."
        ),
        "politicas": results,
    }
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    (ARTIFACTS / "policy_eval.json").write_text(json.dumps(out, indent=2, ensure_ascii=False))

    cols = ["en_nivel_optimo_pct", "en_nivel_optimo_tras_10_pct", "error_medio_niveles",
            "ejercicios_hasta_nivel_optimo", "cambios_de_nivel_por_sesion", "aciertos_pct"]
    print(f"{'política':16s}" + "".join(f"{c[:22]:>24s}" for c in cols))
    for name, r in results.items():
        print(f"{name:16s}" + "".join(f"{r[c]:>24}" for c in cols))


if __name__ == "__main__":
    main()
