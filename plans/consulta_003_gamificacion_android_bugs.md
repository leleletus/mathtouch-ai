# Consulta #003 — Bugs masivos + Gamificación

**Fecha:** 2026-08-13  
**Duración:** ~45 min  
**Archivos modificados:** 8 archivos

---

## Bugs Corregidos

### Bug 1 — Dashboard: Tiempo Prom = 0.0s, Ej/Minuto = 0
- **Causa:** `getDashboard()` en `api.js` no devolvía objeto `metrics`; `renderDashboard()` en `ui.js` buscaba `data.metrics.*`
- **Fix:** `api.js` ahora calcula `avg_response_time` y `exercises_per_minute` y los devuelve en `metrics: {}`
- **Fix:** `ui.js → renderDashboard()` actualizado para usar el objeto `metrics`

### Bug 2 — Siempre "Modo Fijo" aunque selecciones Adaptativo
- **Causa:** El HTML tenía `data-mode="adaptive"` como primer card pero `State.mode = "adaptive"` era correcto... sin embargo `State.activeModel = "fixed"` cuando no se tocaba nada era el bug real
- **Fix:** Inicializar `State.activeModel = "rule_based"` como default en `app.js`; cuando mode=fixed se pone "fixed"

### Bug 3 — Android: Pantalla negra (CRÍTICO)
- **Causa:** Rutas absolutas `/static/js/`, `/static/css/`, `/static/models/` no funcionan en WebView Android (file:// scheme)
- **Fix:** Todas las rutas cambiadas a relativas `./js/`, `./css/`, `./models/` en:
  - `frontend/index.html`
  - `frontend/js/touch_input.js`  
  - `frontend/js/voice_input.js`
  - `frontend/js/engine/adapter.js`

### Bug 4 — Pausa no congela el juego
- **Causa:** Solo `clearInterval(timerInterval)` sin bloquear input
- **Fix:** `togglePause()` con flag `State.paused`, deshabilita `.option-btn`, cambia botón a "▶ Continuar" / "⏸ Pausa"

### Bug 5 — Auto-avance (tedioso presionar Siguiente)
- **Fix:** Auto-avance 1.8s en modo botones y cámara; modos dibujo y voz mantienen flujo manual

### Bug 6 — `compareModels()` respuesta incorrecta
- **Fix:** Ahora devuelve `{ model_predictions: {} }` que es lo que espera `renderModelComparison()`

---

## Nuevas Features

### Gamificación para niños
- **Sistema Combo:** Contador de respuestas correctas consecutivas con multiplicador (×1.5/×2/×3)
- **Combo Banner:** Banner flotante animado "🔥 COMBO ×N!" aparece en 3+ correctas
- **Easter Eggs:** Mensajes especiales en combos 7, 10, 13, 15
- **Confetti CSS:** Lluvia de confetti al combo 5+ y level-up
- **Sonidos (Web Audio API):** `sounds.js` nuevo archivo — correcto, incorrecto, combo, level-up, tick. Sin archivos mp3
- **Mensajes motivacionales:** Aleatorios en respuestas correctas ("¡Genial! 🌟", "¡Eres una estrella! ⭐", etc)
- **Animaciones CSS:** shake en error, bounce en correcto, pulse en combo multiplier

### Login con avatar
- Picker de 12 avatares emoji para niños
- "Recuérdame" con `localStorage` persistente
- Al abrir app, carga usuario guardado automáticamente
- Saludo personalizado al iniciar sesión: "¡Hola, 🦁 Nombre!"

### Racha diaria
- Badge animado en nav con días consecutivos de práctica
- Guarda fecha en `localStorage`, detecta días consecutivos, detecta si se rompió

### Auto-pausa al cambiar de pestaña
- `visibilitychange` event → pausa automática cuando el juego está activo

### Debug panel de voz
- Botón "🔍 Debug voz" en modo voz muestra: volumen actual, umbral VAD, estado (🟢/⚪)

### UI simplificada para niños
- Detalles técnicos (modelos IA, comparación) colapsados en `<details>/<summary>`
- Feature chips amigables ("🏆 Suma puntos", "🔥 Combos" en lugar de "🤖 3 modelos de IA")
- Botón cambiado a "🚀 ¡Jugar!" 
- Dashboard llamado "📊 Tu Progreso" en lugar de "Dashboard"

---

## Archivos Modificados

| Archivo | Tipo |
|---------|------|
| `frontend/index.html` | REWRITE completo |
| `frontend/js/app.js` | REWRITE completo |
| `frontend/js/api.js` | Fix getDashboard + compareModels |
| `frontend/js/ui.js` | Fix renderDashboard, updateHistoryDots, updateGameStats |
| `frontend/js/sounds.js` | NUEVO — Web Audio Engine |
| `frontend/js/voice_input.js` | Fix rutas + debug panel |
| `frontend/js/touch_input.js` | Fix ruta relativa modelo |
| `frontend/js/engine/adapter.js` | Fix rutas relativas modelos |
| `frontend/css/style.css` | Agregar animaciones gamificación |
| `capacitor.config.json` | cleartext, hostname, debug enabled |

---

## Pendiente

- [ ] Compilar APK con `make android-debug` (usuario lo hace manualmente)
- [ ] Entrenamiento modelo KWS real para voz (requiere dataset)
- [ ] iOS (requiere macOS)
