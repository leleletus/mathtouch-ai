# MathTouch AI

Práctica de matemáticas para primaria que **se adapta a cada niño** y deja responder de
cuatro formas: tocando, dibujando el número, mostrando dedos a la cámara o hablando.
Toda la inteligencia artificial se ejecuta **en el dispositivo**: funciona sin internet
y no envía datos a ningún servidor.

Es también una plataforma de investigación: registra cada respuesta, la decisión del
modelo y el tiempo de inferencia, para estudiar si modelos ligeros pueden adaptar la
dificultad en hardware de gama baja.

Versión 2.0 (noviembre de 2026): reescritura completa de la v1 de agosto.
Qué cambió y por qué está en [`plans/consulta_004_rework_v2.md`](plans/consulta_004_rework_v2.md).

---

## Empezar

```bash
make setup          # dependencias (una vez)
make web            # versión web en http://localhost:5173 (laptop, tableta o teléfono)
make android-debug  # compila el APK → android/app/build/outputs/apk/debug/app-debug.apk
make android-run    # compila, instala y abre en el teléfono conectado por USB
```

Es **una sola app**: el mismo código corre en el navegador y dentro del APK de Android.
`make build` deja en `dist/` una web estática que se puede subir a cualquier hosting.

`make` sin argumentos lista todas las tareas. Requisitos: Node 20+, y para Android,
Java 21 y el SDK de Android en `~/Android/Sdk`. Python solo hace falta para reentrenar modelos.

---

## Cómo está hecho

```
src/
  core/            Lógica pura, sin navegador (probada en Node)
    exercises.ts     Generador de ejercicios por nivel y modo de entrada
    scoring.ts       Puntos, combos, estrellas, tiempo esperado por ejercicio
    numbers-es.ts    "veintitrés" → 23 (para el modo voz)
    adapt/           Variables de entrada, políticas y motor de adaptación
  ml/              Reconocedores que corren en el dispositivo
    digits.ts        CNN de dígitos (ONNX) + separación de varias cifras
    hands.ts         MediaPipe Hand Landmarker + conteo de dedos por ángulos
    speech.ts        Reconocedor de voz del sistema (Android) o del navegador
  data/            Perfiles (localStorage) y telemetría del estudio (IndexedDB)
  ui/              Pantallas y componentes (Preact)
ml/                Entrenamiento en Python → public/models/*.onnx  (ver ml/README.md)
android/           Proyecto Android (Capacitor 8)
tests/, scripts/e2e.mjs   Pruebas
plans/             Bitácora de sesiones de trabajo
```

Pila: TypeScript + Preact + Vite, ONNX Runtime Web (WASM), MediaPipe Tasks, Capacitor.
Todo va empaquetado en la app; no se usa ningún CDN.

### Una app, tres tamaños

| Pantalla | Diseño |
|---|---|
| Teléfono (vertical) | Una columna, barra de navegación abajo |
| Tableta en vertical | La misma columna, centrada |
| Laptop, escritorio o tableta en horizontal (≥ 900 px) | Menú lateral; pregunta a la izquierda y respuesta a la derecha; tarjetas en dos columnas |

Todo está medido en `rem` y el tamaño base crece con la ventana (limitado por ancho y alto),
así que en una pantalla más grande la interfaz entera se ve más grande, no solo más separada:
en 1366×768 es un 19 % mayor que en teléfono y en 1920×1080 un 67 %.

En laptop se puede jugar con el teclado: **1–4** eligen la respuesta, **Enter** continúa y
**Esc** pausa. Dibujar funciona con el ratón, y Manos con la webcam.

### Pensado para niños pequeños

- **Numi**, la mascota: hace la pregunta, salta cuando aciertas, anima cuando fallas y saluda si la tocas.
- **Cada acierto se celebra**: destellos, puntos que suben, sonido; a las 3, 5, 7 y 10 seguidas aparece un cartel y confeti.
- **Subir de nivel** se celebra a pantalla completa.
- **Racha diaria**: al terminar la primera ronda del día se muestra la racha con el calendario de la semana. Si pasa un día sin jugar, se pierde.
- **Meta de hoy**: 2 rondas, con un anillo de avance en el inicio.
- **15 insignias** coleccionables (primera ronda, ronda perfecta, 7 días seguidos, probar las 4 formas de responder…).
- Sin castigos: fallar no quita puntos y no hay cuenta atrás.

### Modos de entrada

| Modo | Cómo funciona | Respuestas |
|---|---|---|
| Tocar | Cuatro opciones; las incorrectas son errores típicos (pasarse por uno, confundir la operación) | cualquier número, y `<` `=` `>` |
| Dibujar | El niño escribe en un cuadro; se separan las cifras y una CNN lee cada una. Ve "Leo: 42" antes de confirmar | 0–999 |
| Manos | MediaPipe localiza 21 puntos por mano; se cuentan los dedos estirados y se confirma al mantenerlos quietos ~0,5 s | 0–10 |
| Voz | Reconocedor de voz del sistema + conversor de números en español | 0–999 |

Si un modo no se puede usar (sin permiso, sin cámara), la app lo dice y ofrece seguir tocando.

---

## Los modelos

### Adaptación de la dificultad

Cinco niveles. Tras cada respuesta, un modelo decide **bajar, mantener o subir**. Hay cinco
intercambiables (Ajustes → Modo investigador):

| Modelo | Qué es | Tamaño |
|---|---|---|
| **Bayesiano (IRT)** — por defecto | Estima la habilidad del alumno con cada respuesta; sin entrenamiento | 0 |
| Red neuronal (MLP) | 12 → 48 → 24 → 3, 1 875 parámetros | 8 KB |
| Random Forest | 40 árboles, profundidad 7 | 446 KB |
| Reglas | Umbrales fijos (la línea base de la v1) | 0 |
| Fijo | Sin adaptación (grupo de control) | 0 |

El MLP y el Random Forest se entrenan con **alumnos simulados** que tienen una habilidad
oculta (modelo tipo IRT, con tiempos de respuesta y respuestas al azar). El objetivo es el
nivel donde ese alumno acertaría cerca del 80 %. Como la etiqueta depende de algo que el
modelo no ve, el problema no es trivial.

Comparación en lazo cerrado: cada política dirige a 3 000 alumnos simulados nuevos durante
40 ejercicios, empezando en el nivel 1 (`ml/artifacts/policy_eval.json`):

| Política | Tiempo en el nivel óptimo | Error medio (niveles) | Cambios de nivel por sesión |
|---|---|---|---|
| Fijo en nivel 1 | 38 % | 1.36 | 0 |
| Reglas | 50 % | 0.68 | 6.0 |
| Random Forest | 62 % | 0.50 | 6.1 |
| MLP | 63 % | 0.49 | 6.5 |
| Bayesiano | 63 % | 0.48 | 7.3 |
| Oráculo (conoce la habilidad real) | 98 % | 0.03 | 0.8 |

Lectura honesta de estos números:

- Los tres modelos nuevos empatan entre sí y superan a las reglas. En esta simulación,
  **la red neuronal no aporta nada sobre el estimador bayesiano**, que no necesita
  entrenamiento. Por eso el bayesiano es el modelo por defecto.
- El bayesiano juega con ventaja: usa la misma curva con la que se simulan los alumnos.
  Con niños reales esa ventaja puede desaparecer.
- **Es una simulación.** No dice nada todavía sobre aprendizaje real; para eso hace falta
  recoger datos con la app (ver "Datos para el estudio").

### Lector de dígitos

CNN de 35 674 parámetros (142 KB) entrenada 14 épocas sobre MNIST con aumentación para
trazos táctiles (rotación, inclinación, grosor, contraste). 99.63 % en el test de MNIST.
La normalización y el softmax van dentro del ONNX. La exactitud con letra real de niños
no está medida: la telemetría guarda la confianza y los reintentos para poder estimarla.

### Manos

Modelo `hand_landmarker` de MediaPipe (Google), sin modificar. Lo propio es el conteo
(ángulos entre articulaciones en coordenadas 3D) y la confirmación, pensada para ser rápida
sin enviar números a medio gesto:

- la lectura se suaviza en una ventana de 180 ms (de tiempo, no de cuadros);
- el tiempo de confirmación solo corre con los dedos quietos (se mide su velocidad respecto a la muñeca);
- hacen falta 4 cuadros analizados seguidos que coincidan, así un teléfono lento tarda lo que necesita;
- si la mano acaba de aparecer se esperan 150 ms más, porque el detector aún se está ajustando.

En Ajustes se elige la velocidad: Tranquila (0,9 s), Normal (0,45 s, por defecto) o Rápida (0,25 s).
En la v2.0 inicial eran 1,35 s fijos. Usa GPU si existe y CPU si no.

### Voz

No hay modelo propio: se usa el reconocedor de voz del sistema, a través de un componente
nativo propio (`android/app/src/main/java/ai/mathtouch/app/VoicePlugin.java`) que reutiliza un
solo reconocedor, ignora avisos de escuchas anteriores y reintenta si Android falla al arrancar. En Android funciona sin
internet solo si el teléfono tiene descargado el paquete de voz en español; si no, el
reconocedor de Google usa la red. Entrenar un modelo propio de palabras clave sigue pendiente.

---

## Pruebas

```bash
make test    # 64 pruebas: ejercicios, puntuación, insignias, dedos y tiempos de confirmación, paridad Python↔app, CNN
make e2e     # 22 comprobaciones en Chromium real, en tamaño teléfono y laptop
```

- **Paridad**: la app extrae las mismas variables y toma las mismas decisiones que el código
  de entrenamiento, y los ONNX dan las mismas probabilidades en el runtime web que en Python.
- **Dígitos**: 200 muestras de MNIST "dibujadas" en un lienzo grande, en distintos tamaños y
  posiciones, más 52 números de dos y tres cifras, pasan por el preprocesado real de la app.
- **Navegador**: ronda completa con celebraciones, lectura de un número dibujado, los cuatro
  modelos adaptativos, diseño de laptop con una ronda jugada solo con el teclado, y que la
  app compilada no hace **ninguna** petición a internet.
- **Manos** (opcional): con `HANDS_DIR=carpeta` se cuentan dedos en fotos de prueba de
  MediaPipe (`fist.jpg`, `pointing_up.jpg`, `thumb_up.jpg`, `victory.jpg`, `left_hands.jpg`,
  `right_hands.jpg`, de `https://storage.googleapis.com/mediapipe-assets/`) y se prueba el
  modo completo con una cámara simulada. Necesita `ffmpeg`.

---

## Android

El APK es la misma app web dentro de un WebView (Capacitor), con todo incluido (≈20 MB).

- Permisos: cámara (modo Manos), micrófono (modo Voz) y vibración. El sistema los pide la
  primera vez que se usa cada modo.
- Los teléfonos quedan en vertical; las tabletas giran y usan el diseño horizontal.
- La pantalla no se apaga mientras la app está abierta (en el modo Manos no se toca la pantalla).
- El botón "atrás" vuelve al inicio; durante una ronda abre la pausa; en el inicio deja la
  app en segundo plano sin perder la sesión.
- Si la GPU del dispositivo da errores con el detector de manos, la app cambia sola a CPU.
- La app compilada lleva una política que impide cualquier conexión saliente. MediaPipe
  intenta enviar estadísticas de uso a Google y queda bloqueado.

**Qué está comprobado y qué no.** Probado en el emulador de Android 15 (WebView 124): arranque,
diálogos de permiso de cámara y micrófono, lectura de un número dibujado con toques reales,
conteo de dedos sobre una foto inyectada como cámara, los cuatro modelos adaptativos y el
botón atrás. **No está probado en un teléfono físico**: falta ver la cámara frontal real, el
reconocimiento de voz con audio real y el rendimiento en gama baja.

```bash
make emulator       # arranca el emulador de pruebas (AVD "mathtouch_test")
make android-run    # compila, instala y abre la app en el emulador o teléfono conectado
```

APK firmado para publicar: crear un keystore y configurar `signingConfigs` en
`android/app/build.gradle` (no está hecho).

---

## Datos para el estudio

Ajustes → Modo investigador:

- **Modelo de adaptación**: elegir cuál decide la dificultad (para comparar grupos).
- **Comparar modelos**: qué haría cada uno ahora mismo con el historial del jugador.
- **Rendimiento en este dispositivo**: latencia media de cada modelo.
- **Exportar** JSON o CSV con cada respuesta: ejercicio, respuesta, acierto, tiempo, modo de
  entrada, confianza y tiempo del reconocedor, modelo usado, su decisión y su latencia.

Los datos solo salen del dispositivo cuando alguien pulsa Exportar.

### Preguntas de investigación

1. ¿Bastan datos simples de interacción para estimar el nivel del alumno sin red?
2. ¿Un modelo entrenado mejora frente a reglas o a un estimador bayesiano? *(En simulación: mejora frente a reglas, no frente al bayesiano.)*
3. ¿Cómo afecta la forma de responder (tocar, dibujar, manos, voz) al tiempo y a los aciertos?
4. ¿Es viable todo esto en Android de gama baja?

---

## Pendiente

- Probar en teléfonos reales de gama baja y medir latencias (pregunta 4).
- Validar con niños: exactitud del lector de dígitos y del conteo de dedos, y utilidad real de la adaptación.
- Reentrenar los modelos adaptativos con datos reales exportados desde la app.
- Modelo propio de voz (palabras clave en español) para no depender del reconocedor del sistema.
- APK firmado de publicación; iOS.
- Web instalable y sin conexión en laptop (PWA): hoy la web necesita el servidor para cargar; el APK no.
