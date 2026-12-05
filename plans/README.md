# MathTouch AI — Log de Planes y Consultas

Este directorio es el **historial oficial** del proyecto. Cada sesión de trabajo genera:
- Un archivo `consulta_NNN_*.md` con el plan detallado de esa consulta
- El archivo `TASKS.md` con todas las tareas históricas por consulta

> 💡 Si algo falla, consulta aquí para saber cuándo se introdujo el cambio.

---

## 📋 Índice de Consultas

| # | Fecha | Archivo | Resumen |
|---|-------|---------|---------|
| 001 | 2026-08-12 | [consulta_001_bugfix_android.md](./consulta_001_bugfix_android.md) | Bugfix críticos (puntuación, voz, CNN) + setup Android Capacitor |
| 002 | 2026-08-12 | [consulta_002_makefile_java_plans.md](./consulta_002_makefile_java_plans.md) | Makefile, sistema plans/tasks en proyecto, fix Java 26 vs AGP |
| 003 | 2026-08-13 | [consulta_003_gamificacion_android_bugs.md](./consulta_003_gamificacion_android_bugs.md) | Android negro (rutas relativas), stats dashboard, modo fijo bug, pausa real, gamificación niños |
| 004 | 2026-11-13 | [consulta_004_rework_v2.md](./consulta_004_rework_v2.md) | Reescritura completa v2.0: app, modelos de IA, Android con cámara y micrófono, pruebas |
| 005 | 2026-11-13 | [consulta_005_web_escritorio_gamificacion.md](./consulta_005_web_escritorio_gamificacion.md) | Diseño para laptop y teclado; mascota, racha diaria, insignias y celebraciones para niños |

---

## 🗂 Estructura de cada Consulta

```
plans/
├── README.md                        ← Este archivo (índice)
├── TASKS.md                         ← Tasks históricas de TODAS las consultas
├── consulta_001_nombre.md           ← Plan + diagnóstico + cambios consulta 1
├── consulta_002_nombre.md           ← Consulta 2
└── consulta_NNN_nombre.md           ← Consulta N
```

---

## 🔖 Convención de nombres

```
consulta_NNN_descripcion_corta.md
```
- `NNN` = número de 3 dígitos (001, 002, 003...)
- `descripcion_corta` = snake_case, máximo 5 palabras

---

## 📌 Notas de implementación

- Cada consulta documenta: bugs reportados, diagnóstico, archivos cambiados, y acciones para el usuario.
- Los planes del agente (internos/temporales) se guardan adicionalmente en `plans/`.
- El `TASKS.md` es un documento vivo que se actualiza con cada consulta.
