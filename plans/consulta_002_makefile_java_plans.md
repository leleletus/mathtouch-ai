# Consulta #002 — 2026-08-12
## Makefile + Sistema plans/tasks + Fix Java 26 vs Gradle

**Iniciada:** 2026-08-12 ~19:43 CST  
**Completada:** 2026-08-12 ~20:xx CST

---

## 🐛 Problemas Reportados

1. **BUILD FAILED:** `Unsupported class file major version 70` al correr `./gradlew assembleDebug`
2. **Planes efímeros:** Los planes se guardaban en un directorio temporal fuera del proyecto
3. **Sin Makefile:** Pasos de build/sync/run dispersos sin automatización

---

## 🔍 Diagnóstico Técnico

### Error Gradle — Java 26 incompatible

- **Java instalado:** OpenJDK 26.0.2 (class file major version = 70)
- **AGP requerido:** Android Gradle Plugin 8.13.0 → requiere Java ≤ 21 (class version ≤ 65)
- **Causa:** La ecuación `major_version = java_version + 44`. Java 26 = version 70, AGP 8.x soporta máximo version 65 (Java 21).
- **Solución:** Instalar `jdk21-openjdk` y configurar `JAVA_HOME` para Gradle.

### Planes efímeros
- Los planes internos se guardaban fuera del proyecto, en un directorio temporal
- **Solución:** Sistema de `plans/` en el proyecto con `README.md`, `TASKS.md` y archivos `consulta_NNN_*.md`

---

## ✅ Cambios Realizados

| Archivo | Tipo | Descripción |
|---------|------|-------------|
| `plans/README.md` | MODIFY | Sistema de nomenclatura y descripción completa |
| `plans/TASKS.md` | NEW | Historial acumulativo de tasks por consulta |
| `plans/consulta_002_*.md` | NEW | Este archivo |
| `Makefile` | NEW | Targets: setup, run, sync, android-debug, android-release, ios, help |
| `android/gradle.properties` | MODIFY | `org.gradle.java.home` → Java 21 path |
| `android/build.gradle` | MODIFY | AGP actualizado para compatibilidad Java 21 |

---

## 🔧 Instrucciones para el Usuario

### Fix Java (una sola vez):
```bash
sudo pacman -S jdk21-openjdk
```

### Comandos disponibles con el Makefile:
```bash
make help          # Ver todos los targets
make setup         # Setup Python venv + modelos
make run           # Servidor local en localhost:8000
make sync          # Sincronizar frontend → Android
make android-debug # Construir APK debug
make android-open  # Abrir proyecto en Android Studio
make clean         # Limpiar builds
```

---

## ⚠️ Notas Técnicas

- iOS build requiere macOS — en Linux solo se puede preparar el proyecto (`npx cap add ios`) pero no compilar.
- El Makefile detecta automáticamente el path de Java 21 si está instalado en `/usr/lib/jvm/java-21-openjdk`.
- Gradle cachea el wrapper descargado — el segundo build es mucho más rápido.
- `make android-debug` hace automáticamente el `cap sync` antes de compilar.
