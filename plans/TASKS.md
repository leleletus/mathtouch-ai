# MathTouch AI — Historial de Tasks

Registro cronológico de **todas las tareas** realizadas en cada consulta.  
Este archivo se actualiza acumulativamente — nunca se borra, solo se agrega.

---

## Consulta #001 — 2026-08-12 — Bugfix críticos + Android setup

### ✅ Completadas

- [x] **Bug 1 — api.js:** Corregir mismatch de campos `session_stats` (`streak`→`correct_streak`, `accuracy`→`recent_accuracy`). Puntuación/racha/precisión ahora se actualizan correctamente.
- [x] **Bug 2 — voice_input.js:** Threshold VAD heurístico bajado de `70` → `20`. Estado visual reseteado al iniciar nuevo ejercicio. Loop `requestAnimationFrame` termina limpiamente. Indicador visual de nivel de audio.
- [x] **Bug 3 — touch_input.js:** Nombre de salida ONNX dinámico (no hardcoded). Retry automático si CNN no está lista. Mensajes de error claros con instrucción de fix.
- [x] **Bug 3b — mnist_cnn.onnx:** Consolidado de external data → single-file inline (1.7 MB). Compatible con ONNX Runtime Web.
- [x] **Bug 3c — mlp_model.onnx + kws_model.onnx:** También consolidados como single-file.
- [x] **Bug 4 — index.html:** Eliminado Tesseract.js (código muerto, ~3 MB innecesarios).
- [x] **Limpieza — tests/:** `test_api.js`, `test_comparison.js`, `test_db.js` movidos de root → `tests/`.
- [x] **fix_cnn_model.py:** Creado script para regenerar `mnist_cnn.onnx` si hace falta en el futuro.
- [x] **Android — Capacitor:** `package.json`, `capacitor.config.json`, `android/` generados. `npx cap sync` funcional.
- [x] **README.md:** Actualizado con estado actual, bugs corregidos, instrucciones APK Android.
- [x] **plans/:** Directorio de historial creado con `README.md` y `consulta_001_bugfix_android.md`.

### ⚠️ Pendiente (usuario)
- [ ] Ejecutar `bash run.sh` y verificar bugs corregidos en navegador
- [ ] Instalar Java 21 (`sudo pacman -S jdk21-openjdk`) para build APK Android

---

## Consulta #002 — 2026-08-12 — Makefile + sistema plans/tasks + fix Java 26

### ✅ Completadas

- [x] **plans/README.md:** Actualizado con sistema de nomenclatura y descripción completa
- [x] **plans/TASKS.md:** Creado — historial acumulativo de tasks (este archivo)
- [x] **consulta_002_makefile_java_plans.md:** Log detallado de esta consulta
- [x] **Makefile:** Creado con targets para setup, run, sync, android build, ios build, help
- [x] **android/gradle.properties:** Configurado `org.gradle.java.home` para Java 21 automáticamente
- [x] **android/build.gradle:** Actualizado AGP compatible con Java 21

### ⚠️ Pendiente (usuario)
- [ ] `sudo pacman -S jdk21-openjdk` en tu terminal
- [ ] `make android-debug` para construir APK

---

## Consulta #003 — 2026-08-13 — Gamificación + bugs Android

Ver [consulta_003_gamificacion_android_bugs.md](./consulta_003_gamificacion_android_bugs.md) (esta sección no se llegó a registrar aquí en su momento).

---

## Consulta #004 — 2026-11-13 — Reescritura completa (v2.0)

### ✅ Completadas

- [x] **Diagnóstico:** causas de que Android, la voz y los modelos no funcionaran (ver consulta_004).
- [x] **Respaldo** del código original en `backups/` antes de tocar nada.
- [x] **App reescrita** en TypeScript + Preact + Vite; interfaz nueva con tema claro y oscuro.
- [x] **Ejercicios:** 5 niveles, 8 tipos, distractores creíbles, gramática corregida.
- [x] **Dibujo:** CNN nueva (99.63 % MNIST, 142 KB), varias cifras, lectura en vivo.
- [x] **Manos:** MediaPipe Tasks empaquetado, conteo por ángulos, confirmación por tiempo.
- [x] **Voz:** reconocedor del sistema + números en español (ya no responde al azar).
- [x] **Adaptación:** simulador de alumnos, RF y MLP reentrenados, estimador bayesiano, evaluación en lazo cerrado.
- [x] **Telemetría** para el estudio con exportación JSON/CSV y medición de latencias.
- [x] **Android:** permisos de cámara y micrófono, todo offline, icono, arranque, botón atrás.
- [x] **Pruebas:** 38 unitarias/paridad + 17 en navegador real.
- [x] **Documentación:** README, ml/README, Makefile.

### ⚠️ Pendiente

- [ ] Probar en teléfonos reales (gama baja incluida).
- [ ] Validación con niños y reentrenamiento con datos reales.
- [ ] Modelo propio de voz; APK firmado; iOS.
- [ ] Poner el proyecto en git.

---

## Consulta #005 — 2026-11-13 — Web para laptop + juego para niños

### ✅ Completadas

- [x] **Diseño de laptop/tableta horizontal:** menú lateral, dos columnas, juego lado a lado.
- [x] **Teclado:** 1–4, Enter y Esc. `make web`.
- [x] **Mascota Numi** que reacciona a aciertos y fallos.
- [x] **Celebraciones:** destellos y puntos al acertar, cartel de combo, subida de nivel a pantalla completa.
- [x] **Racha diaria** con calendario semanal, **meta de hoy** y **15 insignias**.
- [x] **Pruebas:** 43 unitarias y 22 en navegador; ronda completa en el emulador de Android.

### ⚠️ Pendiente

- [ ] Web instalable y sin conexión (PWA).
- [ ] Probar con niños.

---

<!-- NUEVA CONSULTA AQUÍ — el agente agrega una sección por cada sesión -->
