# Entrenamiento de los modelos

Todo lo que hay aquí produce los archivos de `public/models/` que la app carga.
La app no necesita Python: esto solo se ejecuta para reentrenar.

```bash
make models        # los tres pasos de abajo
python -m ml.adaptive.train      # Random Forest + MLP → adapt_rf.onnx, adapt_mlp.onnx
python -m ml.adaptive.evaluate   # compara las políticas en lazo cerrado
python -m ml.digits.train        # CNN de dígitos → digits_cnn.onnx
```

| Archivo | Qué es |
|---|---|
| `adaptive/contract.py` | Variables de entrada, guardas y políticas sin entrenamiento. Tiene un gemelo en `src/core/adapt/contract.ts`. |
| `adaptive/simulator.py` | Alumnos simulados con habilidad latente (tipo IRT), tiempos de respuesta y respuestas al azar. |
| `adaptive/train.py` | Genera datos, entrena, exporta a ONNX y escribe los casos de paridad. |
| `adaptive/evaluate.py` | Cada política dirige a 3 000 alumnos simulados; mide tiempo en el nivel óptimo. |
| `digits/train.py` | CNN de 35 k parámetros sobre MNIST con aumentación para trazos táctiles. |
| `artifacts/` | Informes (`*_report.json`, `policy_eval.json`) y casos de prueba que leen los tests de la app. |

Si cambias las variables de entrada o una política en `contract.py`, cambia también
`contract.ts`, ejecuta `make models` y luego `npm test`: el test de paridad falla si
Python y TypeScript no calculan lo mismo.

`hand_landmarker.task` es el modelo de manos de MediaPipe (Google, Apache 2.0); no se entrena aquí.
Se descarga de
`https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task`.
