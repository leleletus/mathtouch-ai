"""Entrena la CNN que reconoce dígitos dibujados con el dedo y la exporta a ONNX.

Uso:  python -m ml.digits.train [--epochs 14]

Diferencias con el modelo anterior (1 época, 421 k parámetros, 1.7 MB):
  - arquitectura compacta con BatchNorm y global average pooling;
  - aumentación pensada para trazos de niños en pantalla táctil
    (rotación, escala, inclinación, grosor del trazo, desplazamiento);
  - la normalización y el softmax van dentro del grafo: la app solo entrega
    tinta en [0, 1] y recibe probabilidades.

Salidas: public/models/digits_cnn.onnx, ml/artifacts/digits_report.json,
         ml/artifacts/digits_samples.json (muestras para el test de la app)
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import struct
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
import torch.nn.functional as F
from torch import nn

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "MNIST" / "raw"
MODELS_DIR = ROOT / "public" / "models"
ARTIFACTS = ROOT / "ml" / "artifacts"

MEAN, STD = 0.1307, 0.3081


MNIST_MIRROR = "https://ossci-datasets.s3.amazonaws.com/mnist/"


def read_idx(name: str) -> np.ndarray:
    """Lee un archivo IDX de MNIST; lo descarga la primera vez."""
    path = RAW / f"{name}.gz"
    if not path.exists():
        import urllib.request

        RAW.mkdir(parents=True, exist_ok=True)
        print(f"descargando {name}…", flush=True)
        urllib.request.urlretrieve(f"{MNIST_MIRROR}{name}.gz", path)
    with gzip.open(path, "rb") as fh:
        magic, n = struct.unpack(">II", fh.read(8))
        if magic == 2051:
            rows, cols = struct.unpack(">II", fh.read(8))
            return np.frombuffer(fh.read(), dtype=np.uint8).reshape(n, 1, rows, cols)
        return np.frombuffer(fh.read(), dtype=np.uint8)


class DigitNet(nn.Module):
    def __init__(self) -> None:
        super().__init__()

        def block(cin: int, cout: int) -> nn.Sequential:
            return nn.Sequential(
                nn.Conv2d(cin, cout, 3, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True)
            )

        self.features = nn.Sequential(
            block(1, 16), block(16, 16), nn.MaxPool2d(2),
            block(16, 32), block(32, 32), nn.MaxPool2d(2),
            block(32, 64),
        )
        self.dropout = nn.Dropout(0.2)
        self.head = nn.Linear(64, 10)

    def logits(self, ink: torch.Tensor) -> torch.Tensor:
        x = self.features((ink - MEAN) / STD)
        x = x.mean(dim=(2, 3))
        return self.head(self.dropout(x))

    def forward(self, ink: torch.Tensor) -> torch.Tensor:
        return torch.softmax(self.logits(ink), dim=1)


def augment(x: torch.Tensor) -> torch.Tensor:
    """x: [N,1,28,28] en [0,1]. Simula la variedad de trazos en un lienzo táctil."""
    n = x.shape[0]
    angle = (torch.rand(n) * 2 - 1) * math.radians(14)
    scale = 0.8 + torch.rand(n) * 0.4
    shear = (torch.rand(n) * 2 - 1) * 0.2
    tx = (torch.rand(n) * 2 - 1) * 0.12
    ty = (torch.rand(n) * 2 - 1) * 0.12
    stretch = 0.85 + torch.rand(n) * 0.3  # relación de aspecto

    cos, sin = torch.cos(angle), torch.sin(angle)
    theta = torch.zeros(n, 2, 3)
    theta[:, 0, 0] = cos / (scale * stretch)
    theta[:, 0, 1] = (-sin + shear) / scale
    theta[:, 1, 0] = sin / (scale * stretch)
    theta[:, 1, 1] = cos / scale
    theta[:, 0, 2] = tx
    theta[:, 1, 2] = ty
    grid = F.affine_grid(theta, list(x.shape), align_corners=False)
    x = F.grid_sample(x, grid, mode="bilinear", padding_mode="zeros", align_corners=False)

    # Grosor del trazo: engrosar / adelgazar.
    r = torch.rand(n)
    thick = r < 0.30
    thin = r > 0.85
    if thick.any():
        x[thick] = F.max_pool2d(x[thick], 3, stride=1, padding=1)
    if thin.any():
        x[thin] = -F.max_pool2d(-x[thin], 2, stride=1, padding=1)[..., :28, :28]

    # Contraste: en pantalla el trazo es casi binario; en MNIST, gris.
    gamma = 0.6 + torch.rand(n, 1, 1, 1) * 0.9
    x = x.clamp(0, 1) ** gamma
    hard = torch.rand(n) < 0.25
    if hard.any():
        x[hard] = (x[hard] > 0.35).float()
    return x.clamp(0, 1)


def evaluate(model: DigitNet, x: torch.Tensor, y: torch.Tensor) -> float:
    model.eval()
    correct = 0
    with torch.no_grad():
        for i in range(0, len(x), 2000):
            correct += (model.logits(x[i:i + 2000]).argmax(1) == y[i:i + 2000]).sum().item()
    return correct / len(x)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=int, default=14)
    parser.add_argument("--batch", type=int, default=256)
    args = parser.parse_args()

    torch.manual_seed(0)
    x_tr = torch.from_numpy(read_idx("train-images-idx3-ubyte").astype(np.float32) / 255)
    y_tr = torch.from_numpy(read_idx("train-labels-idx1-ubyte").astype(np.int64))
    x_te = torch.from_numpy(read_idx("t10k-images-idx3-ubyte").astype(np.float32) / 255)
    y_te = torch.from_numpy(read_idx("t10k-labels-idx1-ubyte").astype(np.int64))

    model = DigitNet()
    n_params = sum(p.numel() for p in model.parameters())
    steps = args.epochs * math.ceil(len(x_tr) / args.batch)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=6e-3, total_steps=steps)
    loss_fn = nn.CrossEntropyLoss(label_smoothing=0.05)

    t0 = time.time()
    for epoch in range(args.epochs):
        model.train()
        perm = torch.randperm(len(x_tr))
        running = 0.0
        for i in range(0, len(x_tr), args.batch):
            idx = perm[i:i + args.batch]
            opt.zero_grad()
            loss = loss_fn(model.logits(augment(x_tr[idx])), y_tr[idx])
            loss.backward()
            opt.step()
            sched.step()
            running += loss.item() * len(idx)
        acc = evaluate(model, x_te, y_te)
        print(f"época {epoch + 1:2d}/{args.epochs}  loss {running / len(x_tr):.4f}  test {acc * 100:.2f}%  "
              f"({time.time() - t0:.0f}s)", flush=True)

    model.eval()
    clean_acc = evaluate(model, x_te, y_te)
    torch.manual_seed(1)
    aug_acc = evaluate(model, augment(x_te.clone()), y_te)
    binary_acc = evaluate(model, (x_te > 0.3).float(), y_te)

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    out = MODELS_DIR / "digits_cnn.onnx"
    torch.onnx.export(
        model,
        (torch.zeros(1, 1, 28, 28),),
        str(out),
        input_names=["ink"],
        output_names=["probabilities"],
        dynamic_axes={"ink": {0: "n"}, "probabilities": {0: "n"}},
        opset_version=17,
        dynamo=False,
    )

    sess = ort.InferenceSession(str(out), providers=["CPUExecutionProvider"])
    probs = sess.run(["probabilities"], {"ink": x_te[:2000].numpy()})[0]
    with torch.no_grad():
        ref = model(x_te[:2000]).numpy()
    assert np.abs(probs - ref).max() < 1e-4, "ONNX y PyTorch difieren"

    one = x_te[:1].numpy()
    t1 = time.perf_counter()
    for _ in range(300):
        sess.run(["probabilities"], {"ink": one})
    latency = (time.perf_counter() - t1) / 300 * 1000

    report = {
        "parametros": n_params,
        "onnx_kb": round(out.stat().st_size / 1024, 1),
        "epocas": args.epochs,
        "exactitud_mnist_test_pct": round(clean_acc * 100, 2),
        "exactitud_test_aumentado_pct": round(aug_acc * 100, 2),
        "exactitud_test_binarizado_pct": round(binary_acc * 100, 2),
        "latencia_ms_escritorio": round(latency, 3),
        "nota": "Medido en MNIST. La exactitud con trazos reales de niños hay que medirla con la telemetría de la app.",
    }
    (ARTIFACTS / "digits_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False))

    # Muestras de test (20 por dígito) para probar el preprocesado de la app.
    samples = []
    raw = read_idx("t10k-images-idx3-ubyte")
    labels = read_idx("t10k-labels-idx1-ubyte")
    for digit in range(10):
        for i in np.where(labels == digit)[0][:20]:
            samples.append({"label": int(digit), "pixels": raw[i, 0].flatten().tolist()})
    (ARTIFACTS / "digits_samples.json").write_text(json.dumps(samples))
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
