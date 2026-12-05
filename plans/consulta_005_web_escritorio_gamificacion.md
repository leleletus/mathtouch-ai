# Consulta #005 — Versión web para laptop y más juego para niños

**Fecha:** 2026-11-13 (misma sesión que la #004)
**Pedido:** (1) que la versión web se vea bien en laptop, en horizontal, y se adapte a cada
dispositivo además de la app nativa; (2) recordar que es para niños pequeños: celebraciones,
sonidos, que capte su atención y den ganas de continuar, mostrar la racha celebrando.

---

## Web y laptop

La app ya era una sola base web (navegador + APK), pero el diseño estaba limitado a una
columna de 620 px: en laptop se veía como un teléfono centrado.

- Diseño nuevo desde 900 px de ancho: menú lateral, inicio en dos columnas, juego con la
  pregunta a la izquierda y la respuesta a la derecha, progreso y ajustes en dos columnas.
- Teclado: 1–4 eligen respuesta, Enter continúa, Esc pausa. Indicador de tecla en cada opción
  (solo con ratón).
- `make web` (alias de `make dev`).
- Android: los teléfonos siguen en vertical; las tabletas ya pueden girar.

### Ajuste posterior: "en PC se ve pequeño"

- Todas las medidas de `app.css` pasaron de px a rem y el tamaño base (`html { font-size }`)
  es fluido: `clamp(16px, min(1.39vw, 2.7vh), 30px)` desde 900 px de ancho, y hasta 20 px en
  tableta vertical. En teléfono no cambia nada.
- Comprobado en 7 tamaños (360×640 a 1920×1080) que el juego y el modo dibujo caben sin
  solaparse. Esto destapó que en modo dibujo los botones tapaban el mensaje de resultado
  (también en teléfono): ahora, al mostrar el resultado, el dibujo se encoge y los botones se ocultan.

### Ajuste posterior: "el modo Manos tarda mucho en reconocer"

Antes había que mantener los dedos 1,35 s (0,25 s de margen + 1,1 s) y el suavizado añadía más.

- Confirmación por defecto en 0,45 s (+0,08 s de margen); en Ajustes: Tranquila 0,9 s / Normal 0,45 s / Rápida 0,25 s.
- Para que ir más rápido no envíe números equivocados: el tiempo solo corre con los dedos quietos,
  se exigen 4 cuadros seguidos de acuerdo y 150 ms extra cuando la mano acaba de aparecer.
- Suavizado por ventana de tiempo (180 ms) en vez de 7 cuadros: responde igual en teléfonos lentos.
- Si el niño sigue mostrando la respuesta anterior, la espera baja de 2,5 s a 1,2 s.
- Medido en el emulador de Android (detector en CPU): Normal ≈ 0,54 s, Rápida ≈ 0,46 s, Tranquila ≈ 0,95 s.
  La primera versión de "Rápida" envió un 6 mientras el detector aún buscaba la segunda mano;
  de ahí salieron las dos protecciones de arriba.
- No se hizo: aceptar al instante cuando el número coincide con la respuesta correcta (como hacen
  algunos juegos). Sería lo más rápido, pero en ese modo sería imposible fallar y los datos de
  aciertos dejarían de servir para adaptar la dificultad y para el estudio.
- Encontrado de paso: en modo dibujo, el primer trazo podía borrarse si se empezaba a dibujar en
  el mismo instante en que aparecía el ejercicio (`useLayoutEffect` en vez de `useEffect`), y la
  lectura en vivo no aparecía si se dibujaba antes de que cargara el lector.
- La telemetría guarda ahora `recogHoldMs` (el tiempo de confirmación configurado).

### Fallo reportado en un teléfono real: la voz falla desde la segunda pregunta

Síntoma: tras responder una pregunta por voz, al tocar el micrófono en la siguiente salía
"El micrófono falló. Inténtalo otra vez".

- **Causa:** el plugin `@capacitor-community/speech-recognition` destruye el `SpeechRecognizer`
  y crea otro en cada escucha. La primera funciona; en las siguientes Android responde "ocupado"
  o "error de cliente" porque el anterior no se ha liberado. Además su `stop()` nunca responde.
  Reproducido en el emulador: la segunda escucha fallaba a los 0,2 s sin oír nada.
- **Arreglo:** componente nativo propio `VoicePlugin.java` (se quitó el plugin):
  un solo reconocedor reutilizado, número de sesión para ignorar avisos tardíos, reintento
  automático (hasta 2) si falla antes de 1,2 s sin haber oído voz, y pide el permiso él mismo.
- La app ya no avisa al micrófono en cada cambio de pregunta, solo si de verdad estaba escuchando.
- Mensaje propio cuando el teléfono necesita internet para la voz.
- Comprobado en el emulador: escuchas seguidas, cancelar y reescuchar a 60 ms, cuatro
  cancelaciones seguidas y tras una pausa; todas arrancan. **Sin probar con voz real** (el
  emulador no tiene micrófono): falta confirmarlo en el teléfono.
- Registro para depurar: `adb logcat | grep Voice` muestra el código de error de Android.

## Juego para niños

- Mascota **Numi** (dibujo propio en SVG) con cuatro estados: tranquila, contenta, celebrando y animando.
- Aciertos: destellos, puntos que suben, cartel de "¡3 seguidas!" con confeti y sonido.
- Subida de nivel a pantalla completa.
- Fin de ronda por pasos: estrellas una a una con sonido → racha diaria con calendario semanal →
  meta del día → insignias nuevas.
- Racha diaria: ahora avanza al **terminar una ronda** (antes, con la primera respuesta) y se
  muestra en 0 si se pasó un día sin jugar.
- Meta diaria (2 rondas) con anillo de avance en el inicio.
- 15 insignias en `src/core/badges.ts`; colección visible en Progreso.

## Pruebas

- 64 pruebas unitarias (insignias, racha, semana, conteo de dedos y tiempos de confirmación).
- 22 comprobaciones en navegador (5 nuevas: diseño de laptop, ronda con teclado, dibujo con ratón, celebraciones).
- APK recompilado y ronda completa con toques reales en el emulador de Android 15.

## Fallos encontrados por el camino

- La clase `.brand` del menú lateral chocaba con `.chip.brand` y deformaba la etiqueta de nivel.
- El atajo de teclado se perdía a veces justo al cambiar de ejercicio: ahora hay un único
  detector de teclas que lee siempre el ejercicio actual.

## Pendiente

- [ ] Web instalable y sin conexión en laptop (PWA).
- [ ] Probar con niños qué celebraciones gustan y cuáles distraen.
- [ ] Todo lo pendiente de la consulta #004 (teléfono real, voz, git).
