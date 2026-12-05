"""Contrato compartido entre el entrenamiento (Python) y la app (TypeScript).

Todo lo que hay aquí tiene un gemelo en `src/core/adapt/` y la paridad se
comprueba con `ml/artifacts/adaptive_fixtures.json` (ver tests/parity.test.ts).
Si cambias algo aquí, cambia el gemelo y vuelve a entrenar.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

MIN_LEVEL = 1
MAX_LEVEL = 5

# Probabilidad de acierto que buscamos mantener (regla del ~80 %).
TARGET_SUCCESS = 0.80
# Pendiente de la curva logística habilidad-dificultad.
SLOPE = 1.5

FEATURE_NAMES = [
    "acc5",            # aciertos en las últimas 5 respuestas
    "acc10",           # aciertos en las últimas 10
    "acc_level",       # aciertos en el nivel actual (últimas 10)
    "rt_ratio5",       # tiempo de respuesta normalizado, media de las últimas 5
    "last_rt_ratio",   # tiempo normalizado de la última respuesta
    "consec_errors",   # errores seguidos (máx. 5)
    "streak",          # aciertos seguidos (máx. 10)
    "level",           # nivel actual 1..5
    "n_at_level",      # respuestas seguidas en el nivel actual (máx. 10)
    "last_correct",    # 1 si la última fue correcta
    "guess_rate",      # probabilidad de acertar al azar según el modo de entrada
    "n_obs",           # respuestas observadas (máx. 10)
]
N_FEATURES = len(FEATURE_NAMES)

# Clases del modelo: 0 = bajar, 1 = mantener, 2 = subir
ACTIONS = (-1, 0, 1)

# Guardas comunes a todos los modelos (evitan oscilaciones).
MIN_ANSWERS_BEFORE_ADAPT = 3
MIN_ANSWERS_AT_LEVEL = 2


@dataclass(frozen=True)
class Answer:
    correct: bool
    rt_ratio: float  # tiempo de respuesta / tiempo esperado para ese nivel y modo
    level: int


def p_correct(theta: float, level: float, guess: float) -> float:
    """Probabilidad de acierto de un alumno con habilidad `theta` en `level`."""
    return guess + (1.0 - guess) * (1.0 / (1.0 + math.exp(-SLOPE * (theta - level))))


def optimal_level(theta: float, guess: float) -> int:
    """Nivel cuyo acierto esperado queda más cerca del objetivo."""
    best, best_gap = MIN_LEVEL, float("inf")
    for level in range(MIN_LEVEL, MAX_LEVEL + 1):
        gap = abs(p_correct(theta, level, guess) - TARGET_SUCCESS)
        if gap < best_gap - 1e-12:
            best, best_gap = level, gap
    return best


def clamp_level(level: int) -> int:
    return max(MIN_LEVEL, min(MAX_LEVEL, level))


def extract_features(history: list[Answer], level: int, guess: float) -> list[float]:
    """Variables observables de la sesión. Gemelo: src/core/adapt/features.ts"""
    n = len(history)
    last5 = history[-5:]
    last10 = history[-10:]

    def acc(items: list[Answer]) -> float:
        return sum(1 for a in items if a.correct) / len(items) if items else 0.5

    at_level = [a for a in last10 if a.level == level]

    def clip_rt(x: float) -> float:
        return max(0.0, min(3.0, x))

    rt5 = sum(clip_rt(a.rt_ratio) for a in last5) / len(last5) if last5 else 1.0
    last_rt = clip_rt(history[-1].rt_ratio) if history else 1.0

    consec_errors = 0
    for a in reversed(history):
        if a.correct:
            break
        consec_errors += 1

    streak = 0
    for a in reversed(history):
        if not a.correct:
            break
        streak += 1

    n_at_level = 0
    for a in reversed(history):
        if a.level != level:
            break
        n_at_level += 1

    return [
        acc(last5),
        acc(last10),
        acc(at_level),
        rt5,
        last_rt,
        float(min(consec_errors, 5)),
        float(min(streak, 10)),
        float(level),
        float(min(n_at_level, 10)),
        1.0 if (history and history[-1].correct) else 0.0,
        guess,
        float(min(n, 10)),
    ]


def guard_allows_change(history: list[Answer], level: int) -> bool:
    """Guarda común: no adaptar con muy pocos datos ni justo tras un cambio."""
    if len(history) < MIN_ANSWERS_BEFORE_ADAPT:
        return False
    n_at_level = 0
    for a in reversed(history):
        if a.level != level:
            break
        n_at_level += 1
    return n_at_level >= MIN_ANSWERS_AT_LEVEL


# ── Política de reglas (línea base del proyecto original) ────────────────────

def rules_action(history: list[Answer], level: int, guess: float) -> int:
    f = extract_features(history, level, guess)
    acc10, consec_errors, streak = f[1], f[5], f[6]
    if consec_errors >= 3:
        return -1
    if streak >= 5:
        return 1
    if acc10 > 0.80:
        return 1
    if acc10 < 0.50:
        return -1
    return 0


# ── Política bayesiana (IRT en línea, sin entrenamiento) ─────────────────────
# Mantiene una distribución de probabilidad sobre la habilidad del alumno y la
# actualiza con cada respuesta. Es una función pura del historial.

BAYES_GRID = [round(-0.5 + 0.1 * i, 1) for i in range(71)]  # -0.5 .. 6.5
BAYES_SLIP = 0.04
BAYES_FORGET = 0.94  # descuenta respuestas antiguas: el alumno aprende


def bayes_posterior(history: list[Answer], guess: float) -> list[float]:
    """Gemelo: src/core/adapt/bayes.ts (allí es un bucle simple)."""
    import numpy as np

    grid = np.asarray(BAYES_GRID)
    log_post = np.zeros(len(grid))
    for a in history:
        p = (guess + (1.0 - guess) / (1.0 + np.exp(-SLOPE * (grid - a.level)))) * (1.0 - BAYES_SLIP)
        log_post = BAYES_FORGET * log_post + np.log(p if a.correct else 1.0 - p)
    weights = np.exp(log_post - log_post.max())
    return (weights / weights.sum()).tolist()


def bayes_theta(history: list[Answer], guess: float) -> float:
    post = bayes_posterior(history, guess)
    return sum(t * w for t, w in zip(BAYES_GRID, post))


def bayes_action(history: list[Answer], level: int, guess: float) -> int:
    target = optimal_level(bayes_theta(history, guess), guess)
    return (target > level) - (target < level)
