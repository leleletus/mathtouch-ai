"""Simulador de alumnos con habilidad latente (modelo tipo IRT).

Sirve para dos cosas:
  1. generar datos de entrenamiento donde la etiqueta NO es una función
     directa de las variables observables (depende de la habilidad oculta);
  2. evaluar políticas de adaptación en lazo cerrado.

No sustituye a datos reales de niños: es un banco de pruebas controlado.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field

from .contract import (
    MAX_LEVEL,
    MIN_LEVEL,
    Answer,
    clamp_level,
    optimal_level,
    p_correct,
)

# Modos de entrada: probabilidad de acertar al azar.
GUESS_RATES = (0.25, 0.0)  # botones (4 opciones) / respuesta libre


@dataclass
class Learner:
    theta: float            # habilidad en la escala de niveles
    speed: float            # multiplicador personal de tiempo de respuesta
    slip: float             # prob. de fallar sabiendo la respuesta
    learn_rate: float       # cuánto sube theta por ejercicio bien calibrado
    guess: float            # depende del modo de entrada
    careless_guess: float   # prob. de responder al azar rápido cuando es difícil
    rng: random.Random = field(repr=False, default_factory=random.Random)

    def answer(self, level: int) -> Answer:
        gap = level - self.theta
        rng = self.rng

        # Adivinar rápido cuando el ejercicio le queda grande.
        if gap > 0.5 and rng.random() < self.careless_guess * min(1.0, gap / 2):
            correct = rng.random() < self.guess
            rt = self.speed * math.exp(rng.gauss(-0.9, 0.3))
        else:
            p = p_correct(self.theta, level, self.guess) * (1.0 - self.slip)
            correct = rng.random() < p
            median = self.speed * math.exp(0.35 * max(-2.0, min(2.5, gap)))
            rt = median * math.exp(rng.gauss(0.0, 0.35))
            if not correct:
                rt *= 1.15

        # Aprende más cuando el reto está cerca de su nivel.
        closeness = math.exp(-0.5 * (gap / 0.9) ** 2)
        self.theta = min(MAX_LEVEL + 1.0, self.theta + self.learn_rate * closeness * (1.0 if correct else 0.4))
        return Answer(correct=correct, rt_ratio=max(0.05, rt), level=level)

    def best_level(self) -> int:
        return optimal_level(self.theta, self.guess)


def sample_learner(rng: random.Random) -> Learner:
    return Learner(
        theta=rng.uniform(MIN_LEVEL - 0.8, MAX_LEVEL + 0.8),
        speed=math.exp(rng.gauss(0.0, 0.3)),
        slip=rng.uniform(0.0, 0.08),
        learn_rate=rng.uniform(0.0, 0.03),
        guess=rng.choice(GUESS_RATES),
        careless_guess=rng.uniform(0.0, 0.5),
        rng=random.Random(rng.getrandbits(64)),
    )


def random_walk_level(level: int, rng: random.Random) -> int:
    """Política de exploración para generar datos con buena cobertura."""
    r = rng.random()
    if r < 0.22:
        return clamp_level(level + 1)
    if r < 0.44:
        return clamp_level(level - 1)
    return level
