import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { getDigitRecognizer } from '../../app/services';
import type { DigitRecognizer, DigitResult } from '../../ml/digits';
import { Icon } from '../components/Icon';
import type { InputProps } from './types';

type Stroke = { x: number; y: number }[];

/** Por debajo de esta confianza se le pregunta al niño antes de dar la respuesta por buena. */
const SURE = 0.6;

export function DrawInput({ exercise, disabled, onAnswer, onFallback, result }: InputProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const current = useRef<Stroke | null>(null);
  const recognizer = useRef<DigitRecognizer | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const retries = useRef(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [hasInk, setHasInk] = useState(false);
  const [read, setRead] = useState<DigitResult | null>(null);
  const [confirm, setConfirm] = useState<DigitResult | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    getDigitRecognizer()
      .then((r) => {
        if (!alive) return;
        recognizer.current = r;
        setStatus('ready');
        // Si el niño ya dibujó mientras cargaba, se lee ahora.
        if (strokes.current.length && !current.current) void recognize();
      })
      .catch(() => alive && setStatus('failed'));
    return () => {
      alive = false;
      clearTimeout(timer.current);
    };
  }, []);

  function context(): CanvasRenderingContext2D {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle = '#1f2440';
    ctx.lineWidth = canvas.width * 0.062;
    return ctx;
  }

  function redraw(): void {
    const canvas = canvasRef.current!;
    const ctx = context();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of strokes.current) paint(ctx, stroke);
  }

  function paint(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
    if (stroke.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke[0].x, stroke[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(stroke[0].x, stroke[0].y);
    for (let i = 1; i < stroke.length; i++) ctx.lineTo(stroke[i].x, stroke[i].y);
    ctx.stroke();
  }

  function clear(): void {
    strokes.current = [];
    current.current = null;
    clearTimeout(timer.current);
    setHasInk(false);
    setRead(null);
    setConfirm(null);
    setMessage('');
    if (canvasRef.current) redraw();
  }

  // Lienzo nítido en pantallas de alta densidad; se limpia en cada ejercicio.
  // Es un efecto de "layout" para que el lienzo esté listo antes del primer
  // toque: si se preparara después, podría borrar un trazo recién empezado.
  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const size = Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1));
    if (size && canvas.width !== size) canvas.width = canvas.height = size;
    retries.current = 0;
    clear();
  }, [exercise.id]);

  async function recognize(): Promise<DigitResult | null> {
    const canvas = canvasRef.current;
    if (!canvas || !recognizer.current) return null;
    const image = context().getImageData(0, 0, canvas.width, canvas.height);
    const result = await recognizer.current.recognize(image);
    setRead(result);
    return result;
  }

  function point(e: PointerEvent): { x: number; y: number } {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function down(e: PointerEvent): void {
    if (disabled || confirm) return;
    e.preventDefault();
    canvasRef.current!.setPointerCapture(e.pointerId);
    clearTimeout(timer.current);
    current.current = [point(e)];
    strokes.current.push(current.current);
    paint(context(), current.current);
    setHasInk(true);
    setMessage('');
  }

  function move(e: PointerEvent): void {
    const stroke = current.current;
    if (!stroke) return;
    e.preventDefault();
    const ctx = context();
    // El navegador agrupa varios puntos por cuadro: usarlos da un trazo más fiel.
    const events = e.getCoalescedEvents?.() ?? [e];
    for (const ev of events.length ? events : [e]) {
      const p = point(ev);
      const last = stroke[stroke.length - 1];
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      stroke.push(p);
    }
  }

  function up(): void {
    if (!current.current) return;
    current.current = null;
    // Lectura en vivo: el niño ve lo que entiende la IA antes de confirmar.
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void recognize(), 450);
  }

  function undo(): void {
    strokes.current.pop();
    redraw();
    setHasInk(strokes.current.length > 0);
    setConfirm(null);
    setMessage('');
    if (strokes.current.length) void recognize();
    else setRead(null);
  }

  function send(result: DigitResult): void {
    if (result.value === null) return;
    onAnswer(result.value, { ms: result.ms, confidence: result.confidence, retries: retries.current });
  }

  async function done(): Promise<void> {
    clearTimeout(timer.current);
    const result = await recognize();
    if (!result) return;
    if (result.problem === 'empty') return setMessage('Dibuja tu respuesta en el cuadro.');
    if (result.problem === 'too-many') return setMessage('Escribe solo el número, con los dígitos separados.');
    if (result.confidence < SURE) return setConfirm(result);
    send(result);
  }

  if (status === 'failed') {
    return (
      <div class="voice">
        <p>No se pudo preparar el lector de números.</p>
        <button class="btn" onClick={onFallback}>
          Responder tocando
        </button>
      </div>
    );
  }

  return (
    <div class={`draw ${result ? 'done' : ''}`}>
      <div class="pad">
        <canvas
          ref={canvasRef}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          aria-label="Cuadro para dibujar la respuesta"
        />
        {!hasInk && <div class="placeholder">Escribe aquí el número</div>}
      </div>

      <div class="read" aria-live="polite">
        {status === 'loading' ? (
          <>
            <span class="spinner dark" /> Preparando el lector…
          </>
        ) : confirm ? (
          <span>
            ¿Escribiste <b>{confirm.value}</b>?
          </span>
        ) : message ? (
          <span class="muted">{message}</span>
        ) : read?.value != null && hasInk ? (
          <span>
            Leo: <b>{read.value}</b>
          </span>
        ) : null}
      </div>

      {result ? null : confirm ? (
        <div class="tools">
          <button
            class="btn plain"
            onClick={() => {
              retries.current += 1;
              clear();
            }}
          >
            No, borrar
          </button>
          <button class="btn good" onClick={() => send(confirm)}>
            <Icon name="check" /> Sí
          </button>
        </div>
      ) : (
        <div class="tools">
          <button class="btn plain" onClick={clear} disabled={!hasInk || disabled} aria-label="Borrar todo">
            <Icon name="trash" />
          </button>
          <button class="btn plain" onClick={undo} disabled={!hasInk || disabled} aria-label="Deshacer el último trazo">
            <Icon name="undo" />
          </button>
          <button class="btn good" style="flex:2" onClick={() => void done()} disabled={!hasInk || disabled || status !== 'ready'}>
            <Icon name="check" /> Listo
          </button>
        </div>
      )}
    </div>
  );
}
