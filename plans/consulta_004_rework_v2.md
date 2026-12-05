# Consulta #004 — Reescritura completa (v2.0)

**Fecha:** 2026-11-13
**Pedido:** analizar el proyecto a fondo y rehacerlo conservando ideas y bases: mejor interfaz,
IA más eficiente y profesional, y que Android funcione (la cámara y el resto no funcionaban).

---

## Diagnóstico de la v1

| Problema | Causa encontrada |
|---|---|
| Cámara y micrófono no funcionan en Android | `AndroidManifest.xml` solo declaraba `INTERNET`. Sin los permisos `CAMERA` y `RECORD_AUDIO`, el WebView rechaza siempre `getUserMedia`. |
| "100 % offline" no era cierto | MediaPipe y ONNX Runtime se cargaban desde `cdn.jsdelivr.net` (los `<script>` y los `.wasm`). Sin internet no arrancaban cámara, dibujo ni modelos. |
| El modo voz no reconocía nada | `kws_model.onnx` era un marcador; al detectar ruido se enviaba `Math.random()` como respuesta. |
| El MLP predecía mal en la app | Se entrenó con datos normalizados (`mlp_model_scaler.joblib`) pero se exportó sin el normalizador, y la app le pasaba los datos crudos. |
| F1 = 100 % en RF y MLP | La etiqueta se calculaba con una regla sobre las mismas variables de entrada (`recent_accuracy`, `consecutive_errors`): los modelos solo reaprendían la regla. La comparación "reglas vs ML vs DL" era circular. |
| `confidence: 0.9` | Valor fijo escrito en el código, no la confianza del modelo. |
| CNN de dígitos | Entrenada 1 época; solo un dígito, así que el modo dibujo limitaba las respuestas a 0–9. |
| Código | Globales en `<script>`, estilos en línea, motor duplicado en Python y JS, backend FastAPI que la app ya no usaba, todo el historial en una sola clave de `localStorage`. |
| Enunciados | "Compras en la mercado", "cada bolsas de arro cuesta…" (singular hecho cortando la última letra). |

---

## Qué se hizo

### App (reescrita)
- TypeScript + Preact + Vite. Lógica pura separada de la interfaz y probada en Node.
- Interfaz nueva: sistema de diseño con tema claro y oscuro, tipografía incluida, botones grandes,
  perfiles con avatar, rondas de 10 ejercicios con resumen y estrellas, pantalla de progreso.
- Ejercicios: 5 niveles con progresión real (sumas hasta 10 → operaciones combinadas con paréntesis),
  8 tipos, opciones incorrectas basadas en errores típicos, problemas con gramática correcta.
- Dibujo: lectura en vivo ("Leo: 42"), números de hasta 3 cifras, deshacer, y pregunta de
  confirmación cuando la red no está segura (no se penaliza al niño por un error de lectura).
- Manos: MediaPipe Tasks (el nuevo; `@mediapipe/hands` está obsoleto), incluido en la app.
  Conteo por ángulos, suavizado temporal, anillo de confirmación, la cámara no se reinicia en cada ejercicio.
- Voz: reconocedor del sistema + conversor de números en español. Ya no inventa respuestas.
- Sin temporizador de 30 s: el tiempo se mide en silencio y solo da puntos extra.
- Telemetría para el paper en IndexedDB, exportable a JSON y CSV; medición de latencia por dispositivo.

### IA
- Simulador de alumnos con habilidad latente; RF y MLP reentrenados sobre un problema no trivial.
- Estimador bayesiano nuevo como línea base seria (y modelo por defecto).
- Normalización y softmax dentro del ONNX; confianza real.
- Evaluación en lazo cerrado (`ml/artifacts/policy_eval.json`): reglas 50 % del tiempo en el nivel
  óptimo; RF, MLP y bayesiano ≈ 63 %.
- CNN de dígitos nueva: 99.63 % en MNIST, 142 KB (antes 1.7 MB).
- RF: 446 KB (antes 341 KB con 100 árboles sobre un problema trivial); MLP: 8 KB.

### Android
- Permisos de cámara, micrófono y vibración; funciones de hardware marcadas como opcionales.
- Todo empaquetado; política que bloquea cualquier conexión saliente.
- Icono y pantalla de arranque propios, pantalla siempre encendida, orientación vertical,
  contenido de borde a borde, botón "atrás" integrado.
- Exportación de datos por el menú de compartir de Android.

### Pruebas
- 38 pruebas unitarias y de paridad (`npm test`), 17 comprobaciones en Chromium real (`npm run e2e`).
- APK instalado y probado en el emulador de Android 15 (no había teléfono conectado):
  arranque, permisos de cámara y micrófono, dibujo con toques reales ("Leo: 7"), conteo de
  dedos con una foto inyectada como cámara (10 dedos), modelos adaptativos y botón atrás.

### Problemas que solo aparecieron al probar en Android
- **Botón atrás cerraba la app:** Capacitor no lo gestiona sin el plugin `@capacitor/app`.
  Ahora lo maneja `MainActivity` (historial del WebView o segundo plano).
- **Barra de título encima de la app:** `EdgeToEdge.enable()` antes de `super.onCreate()` fijaba el
  tema de arranque. Se movió después.
- **El detector de manos no veía nada con la GPU del emulador** (solo errores de OpenGL, sin excepción).
  `HandTracker` vigila los primeros cuadros y cambia a CPU si la GPU da errores.
- **MediaPipe envía telemetría a `odml.pa.googleapis.com`.** Bloqueado con una política
  `connect-src 'self'` en la app compilada.
- **El reconocedor de voz puede no avisar cuando no oye nada:** límite de 10 s en la app.

### Instalado en este PC para poder probar
- `~/Android/Sdk/cmdline-tools/latest` y la imagen `system-images;android-35;google_apis;x86_64` (≈1.7 GB).
- AVD `mathtouch_test`. Arrancarlo con `-gpu host`: con `swiftshader` el emulador se cierra al encender la cámara.
- Chromium de Playwright en `~/.cache/ms-playwright`.

---

## Archivos

- **Nuevos:** `src/`, `ml/`, `tests/`, `scripts/`, `public/`, `index.html`, `vite.config.ts`, `tsconfig.json`.
- **Reescritos:** `README.md`, `Makefile`, `package.json`, `capacitor.config.json`, `.gitignore`,
  `android/app/src/main/AndroidManifest.xml`, `MainActivity.java`, recursos de icono y estilos.
- **Eliminados** (reemplazados): `frontend/`, `backend/`, `tests/*.js`, `export_onnx.py`,
  `fix_cnn_model.py`, `run.sh`, `setup.sh`, `models_saved/`, `requirements.txt` (ahora `ml/requirements.txt`).
- **Respaldo de todo lo anterior:** `backups/pre-rework-2026-11-13.tar.gz`, el APK de agosto y `mathtouch.db`.

---

## Pendiente

- [ ] Probar en teléfonos reales, sobre todo de gama baja (cámara frontal, micrófono, latencias).
- [ ] Validar con niños: lector de dígitos, conteo de dedos y utilidad de la adaptación.
- [ ] Reentrenar los modelos adaptativos con datos reales exportados.
- [ ] Modelo propio de voz (palabras clave en español).
- [ ] APK firmado; iOS.
- [ ] Poner el proyecto en git (sigue sin control de versiones).
