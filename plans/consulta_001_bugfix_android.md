# Consulta #001 — 2026-08-12
## Bugfix críticos + Setup Android Export

**Iniciada:** 2026-08-12 ~19:00 CST  
**Completada:** 2026-08-12 ~20:20 CST

---

## 🐛 Bugs Reportados por el Usuario

1. Puntuación, precisión y racha no se actualizan (siempre muestra 0)
2. Voz/micrófono no detecta nada — texto "Micrófono apagado"
3. Dibujo (CNN) falla con error — no reconoce ningún número
4. Solicitud de exportación como APK Android

---

## 🔍 Diagnóstico Técnico

### Bug 1 — Puntuación/Racha/Precisión (CRÍTICO)
- **Archivo:** `frontend/js/api.js`
- **Causa:** `submitAnswer()` devolvía `{ streak, accuracy }` pero `ui.js → updateGameStats()` espera `{ correct_streak, recent_accuracy }`. Mismatch de nombres: los datos existían pero con keys incorrectos → siempre `undefined` → siempre `0`.
- **Fix:** Renombrar los campos en el objeto `stats` retornado.

### Bug 2 — Micrófono
- **Archivo:** `frontend/js/voice_input.js`
- **Causas múltiples:**
  1. Threshold heurístico era `volume > 70` (casi imposible de alcanzar) → bajado a `> 20`
  2. Estado visual "Micrófono apagado" no se reseteaba al iniciar nuevo ejercicio
  3. Loop `requestAnimationFrame` async podía no terminar limpiamente
  4. Sin indicador visual de nivel de audio para el usuario
- **Fix:** Corregir thresholds, resetear estado, loop con flag `isListening`, indicador visual de decibeles.

### Bug 3 — CNN Dibujo (CRÍTICO)
- **Archivo:** `frontend/models/mnist_cnn.onnx` + `frontend/js/touch_input.js`
- **Causa 1 (ONNX):** El modelo fue exportado con `external_data=True`, generando `mnist_cnn.onnx.data`. ONNX Runtime Web **no soporta** archivos de datos externos en el navegador.
- **Causa 2 (JS):** `results.output` hardcoded — si el nombre de salida era diferente, lanzaba error.
- **Fix 1:** Crear `fix_cnn_model.py` → ejecutado → modelo consolidado como archivo único (1.6 MB).
- **Fix 2:** Usar `cnnSession.outputNames[0]` y `cnnSession.inputNames[0]` dinámicamente.

### Tesseract.js (Código Muerto)
- **Archivo:** `frontend/index.html`
- Tesseract.js estaba cargado (~3MB) pero no se usa desde Fase 1. **Eliminado.**

---

## ✅ Cambios Realizados

| Archivo | Tipo | Descripción |
|---------|------|-------------|
| `frontend/js/api.js` | MODIFY | Fix campos session_stats: streak→correct_streak, accuracy→recent_accuracy |
| `frontend/js/voice_input.js` | MODIFY | VAD threshold 70→20, reset estado, loop limpio, indicador visual |
| `frontend/js/touch_input.js` | MODIFY | Output name dinámico, retry CNN, mejor UX en errores |
| `frontend/index.html` | MODIFY | Eliminar Tesseract.js (código muerto, 3MB) |
| `fix_cnn_model.py` | NEW | Script para regenerar mnist_cnn.onnx como archivo único |
| `frontend/models/mnist_cnn.onnx` | REGENERATED | Consolidado: external data → inline (1.6 MB) |
| `tests/` | NEW | Carpeta para test_api.js, test_comparison.js, test_db.js |
| `test_*.js` | MOVED → `tests/` | Limpieza del root del proyecto |
| `package.json` | NEW | Base para Capacitor/Android |
| `capacitor.config.json` | NEW | Config Capacitor apuntando a frontend/ |
| `android/` | NEW | Proyecto Android generado por Capacitor |
| `plans/` | NEW | Directorio de log de consultas |
| `README.md` | UPDATE | Documentación actualizada |

---

## 📱 Android Export

**Herramienta:** Capacitor 7.x  
**App ID:** `ai.mathtouch.app`  
**Web Dir:** `frontend/`  
**Android SDK:** `~/Android/Sdk` (build-tools 36.0.0)

**Comandos para construir APK (el usuario los corre manualmente):**
```bash
# Sincronizar web → android
npx cap sync

# Construir APK debug
cd android && ./gradlew assembleDebug

# El APK estará en:
# android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 🔧 Acciones Pendientes para el Usuario

1. `bash run.sh` → probar que los bugs están corregidos en el navegador
2. Verificar puntuación/racha/precisión con preguntas correctas
3. Probar modo voz — debería mostrar indicador visual de audio
4. Probar modo dibujo — CNN ya debería funcionar sin error
5. Para el APK: `npx cap sync && cd android && ./gradlew assembleDebug`

---

## ⚠️ Notas Técnicas

- El modelo KWS de voz (`kws_model.onnx`) sigue siendo un **placeholder** — la detección de voz funciona en "Modo Prueba" (heurístico). Para voz real habría que entrenar un modelo de reconocimiento de palabras.
- El APK usará WebView con la app offline. El servidor Python **no es necesario** para el APK — todo corre localmente en el browser/WebView.
- El `capacitor.config.json` apunta al directorio `frontend/` que es donde está la SPA. Para Android, Capacitor empaqueta esos archivos dentro del APK.
