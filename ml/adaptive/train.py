"""Entrena los modelos adaptativos (Random Forest y MLP) y los exporta a ONNX.

Uso:  python -m ml.adaptive.train

Salidas:
  public/models/adapt_rf.onnx, public/models/adapt_mlp.onnx
  ml/artifacts/adaptive_report.json      métricas de clasificación
  ml/artifacts/adaptive_fixtures.json    casos para el test de paridad con la app
"""

from __future__ import annotations

import json
import random
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score
from skl2onnx import convert_sklearn
from skl2onnx.common.data_types import FloatTensorType
from torch import nn

from .contract import (
    FEATURE_NAMES,
    N_FEATURES,
    Answer,
    clamp_level,
    bayes_action,
    bayes_theta,
    extract_features,
    guard_allows_change,
    rules_action,
)
from .simulator import random_walk_level, sample_learner

ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = ROOT / "public" / "models"
ARTIFACTS = ROOT / "ml" / "artifacts"

SESSION_LEN = 40


def label_for(learner, level: int) -> int:
    """Clase objetivo: 0 bajar, 1 mantener, 2 subir (según la habilidad oculta)."""
    best = learner.best_level()
    return 0 if best < level else (2 if best > level else 1)


def generate(n_sessions: int, seed: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Devuelve X, y y el id de alumno de cada fila (para separar por alumno)."""
    rng = random.Random(seed)
    xs, ys, groups = [], [], []
    for sid in range(n_sessions):
        learner = sample_learner(rng)
        level = rng.randint(1, 5)
        history: list[Answer] = []
        # Mezcla de políticas de comportamiento para cubrir bien el espacio.
        policy = rng.choice(("walk", "rules", "bayes", "sticky"))
        for _ in range(SESSION_LEN):
            history.append(learner.answer(level))
            xs.append(extract_features(history, level, learner.guess))
            ys.append(label_for(learner, level))
            groups.append(sid)
            if policy == "walk" or rng.random() < 0.15:
                level = random_walk_level(level, rng)
            elif policy == "rules":
                level = clamp_level(level + rules_action(history, level, learner.guess))
            elif policy == "bayes":
                level = clamp_level(level + bayes_action(history, level, learner.guess))
    return np.asarray(xs, dtype=np.float32), np.asarray(ys, dtype=np.int64), np.asarray(groups)


class AdaptMLP(nn.Module):
    """MLP pequeño con la normalización y el softmax dentro del grafo."""

    def __init__(self, mean: np.ndarray, std: np.ndarray):
        super().__init__()
        self.register_buffer("mean", torch.tensor(mean, dtype=torch.float32))
        self.register_buffer("std", torch.tensor(std, dtype=torch.float32))
        self.net = nn.Sequential(
            nn.Linear(N_FEATURES, 48), nn.ReLU(),
            nn.Linear(48, 24), nn.ReLU(),
            nn.Linear(24, 3),
        )

    def logits(self, x: torch.Tensor) -> torch.Tensor:
        return self.net((x - self.mean) / self.std)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return torch.softmax(self.logits(x), dim=1)


def train_mlp(x_tr, y_tr, x_va, y_va, seed: int) -> AdaptMLP:
    torch.manual_seed(seed)
    mean, std = x_tr.mean(0), x_tr.std(0) + 1e-6
    model = AdaptMLP(mean, std)
    opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-4)
    epochs = 30
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-3, total_steps=epochs * (len(x_tr) // 512 + 1))
    xt, yt = torch.from_numpy(x_tr), torch.from_numpy(y_tr)
    xv, yv = torch.from_numpy(x_va), torch.from_numpy(y_va)
    loss_fn = nn.CrossEntropyLoss()
    best_state, best_loss = None, float("inf")
    for epoch in range(epochs):
        model.train()
        perm = torch.randperm(len(xt))
        for i in range(0, len(xt), 512):
            idx = perm[i:i + 512]
            opt.zero_grad()
            loss_fn(model.logits(xt[idx]), yt[idx]).backward()
            opt.step()
            sched.step()
        model.eval()
        with torch.no_grad():
            val_loss = loss_fn(model.logits(xv), yv).item()
        if val_loss < best_loss:
            best_loss = val_loss
            best_state = {k: v.clone() for k, v in model.state_dict().items()}
    model.load_state_dict(best_state)
    model.eval()
    return model


def metrics(y_true, y_pred) -> dict:
    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "f1_macro": round(float(f1_score(y_true, y_pred, average="macro")), 4),
        "confusion_matrix": confusion_matrix(y_true, y_pred, labels=[0, 1, 2]).tolist(),
    }


def onnx_probs(path: Path, x: np.ndarray) -> np.ndarray:
    sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    return sess.run(["probabilities"], {"features": x})[0]


def bench(path: Path, x: np.ndarray, reps: int = 2000) -> float:
    sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    row = x[:1]
    t0 = time.perf_counter()
    for _ in range(reps):
        sess.run(["probabilities"], {"features": row})
    return (time.perf_counter() - t0) / reps * 1000


def main() -> None:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    ARTIFACTS.mkdir(parents=True, exist_ok=True)

    # Alumnos distintos en entrenamiento, validación y prueba.
    x_tr, y_tr, _ = generate(6000, seed=1)
    x_va, y_va, _ = generate(1000, seed=2)
    x_te, y_te, _ = generate(2000, seed=3)
    print(f"train {x_tr.shape}  val {x_va.shape}  test {x_te.shape}")
    print("distribución de clases (test):", np.bincount(y_te) / len(y_te))

    # ── Random Forest ────────────────────────────────────────────────────────
    rf = RandomForestClassifier(
        n_estimators=40, max_depth=7, min_samples_leaf=60, n_jobs=-1, random_state=0
    )
    rf.fit(x_tr, y_tr)
    rf_path = MODELS_DIR / "adapt_rf.onnx"
    rf_onnx = convert_sklearn(
        rf,
        initial_types=[("features", FloatTensorType([None, N_FEATURES]))],
        options={id(rf): {"zipmap": False}},
        target_opset=17,
    )
    rf_path.write_bytes(rf_onnx.SerializeToString())

    # ── MLP ──────────────────────────────────────────────────────────────────
    mlp = train_mlp(x_tr, y_tr, x_va, y_va, seed=0)
    mlp_path = MODELS_DIR / "adapt_mlp.onnx"
    torch.onnx.export(
        mlp,
        (torch.zeros(1, N_FEATURES),),
        str(mlp_path),
        input_names=["features"],
        output_names=["probabilities"],
        dynamic_axes={"features": {0: "n"}, "probabilities": {0: "n"}},
        opset_version=17,
        dynamo=False,
    )

    # ── Métricas sobre alumnos no vistos, medidas con los ONNX exportados ────
    rf_probs = onnx_probs(rf_path, x_te)
    mlp_probs = onnx_probs(mlp_path, x_te)

    # Líneas base con las mismas filas.
    def baseline(fn) -> np.ndarray:
        rng = random.Random(3)
        preds = []
        for _ in range(2000):
            learner = sample_learner(rng)
            level = rng.randint(1, 5)
            history: list[Answer] = []
            policy = rng.choice(("walk", "rules", "bayes", "sticky"))
            for _ in range(SESSION_LEN):
                history.append(learner.answer(level))
                preds.append(fn(history, level, learner.guess) + 1)
                if policy == "walk" or rng.random() < 0.15:
                    level = random_walk_level(level, rng)
                elif policy == "rules":
                    level = clamp_level(level + rules_action(history, level, learner.guess))
                elif policy == "bayes":
                    level = clamp_level(level + bayes_action(history, level, learner.guess))
        return np.asarray(preds)

    report = {
        "nota": (
            "Datos simulados (alumnos con habilidad latente). La etiqueta depende de la "
            "habilidad oculta, no de las variables observables, por eso ningún modelo llega a 100 %."
        ),
        "features": FEATURE_NAMES,
        "train_rows": int(len(x_tr)),
        "test_rows": int(len(x_te)),
        "class_balance_test": (np.bincount(y_te) / len(y_te)).round(4).tolist(),
        "models": {
            "rules": metrics(y_te, baseline(rules_action)),
            "bayes": metrics(y_te, baseline(bayes_action)),
            "random_forest": {
                **metrics(y_te, rf_probs.argmax(1)),
                "onnx_kb": round(rf_path.stat().st_size / 1024, 1),
                "latency_ms_desktop": round(bench(rf_path, x_te), 4),
                "feature_importances": {
                    n: round(float(v), 4)
                    for n, v in sorted(zip(FEATURE_NAMES, rf.feature_importances_), key=lambda t: -t[1])
                },
            },
            "mlp": {
                **metrics(y_te, mlp_probs.argmax(1)),
                "onnx_kb": round(mlp_path.stat().st_size / 1024, 1),
                "latency_ms_desktop": round(bench(mlp_path, x_te), 4),
                "parameters": sum(p.numel() for p in mlp.parameters()),
            },
        },
    }

    # El ONNX del MLP debe coincidir con PyTorch.
    with torch.no_grad():
        ref = mlp(torch.from_numpy(x_te[:512])).numpy()
    drift = float(np.abs(ref - mlp_probs[:512]).max())
    assert drift < 1e-4, f"ONNX y PyTorch difieren: {drift}"
    assert np.abs(rf.predict_proba(x_te[:512]) - rf_probs[:512]).max() < 1e-4

    (ARTIFACTS / "adaptive_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False))
    for name, m in report["models"].items():
        print(f"{name:14s} acc={m['accuracy']:.3f}  f1_macro={m['f1_macro']:.3f}")

    # ── Fixtures de paridad para la app ──────────────────────────────────────
    rng = random.Random(99)
    cases = []
    for _ in range(60):
        learner = sample_learner(rng)
        level = rng.randint(1, 5)
        history: list[Answer] = []
        for _ in range(rng.randint(0, 25)):
            history.append(learner.answer(level))
            level = random_walk_level(level, rng)
        feats = extract_features(history, level, learner.guess)
        x = np.asarray([feats], dtype=np.float32)
        cases.append({
            "history": [
                {"correct": a.correct, "rtRatio": round(a.rt_ratio, 6), "level": a.level} for a in history
            ],
            "level": level,
            "guess": learner.guess,
            "features": [round(float(v), 6) for v in feats],
            "rules": rules_action(history, level, learner.guess),
            "bayes": bayes_action(history, level, learner.guess),
            "bayesTheta": round(bayes_theta(history, learner.guess), 6),
            "guard": guard_allows_change(history, level),
            "rfProbs": [round(float(v), 5) for v in onnx_probs(rf_path, x)[0]],
            "mlpProbs": [round(float(v), 5) for v in onnx_probs(mlp_path, x)[0]],
        })
    (ARTIFACTS / "adaptive_fixtures.json").write_text(json.dumps(cases))
    print("ok →", rf_path.name, mlp_path.name)


if __name__ == "__main__":
    main()
