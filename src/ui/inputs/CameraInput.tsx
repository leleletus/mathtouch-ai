import { useEffect, useRef, useState } from 'preact/hooks';
import { fx } from '../../app/feedback';
import { HAND_HOLD_MS, getState } from '../../data/store';
import { HoldToConfirm, MotionGate, StableReading } from '../../ml/fingers';
import { CameraError, HAND_BONES, HandTracker, closeCamera, openCamera, type CameraProblem } from '../../ml/hands';
import { Icon } from '../components/Icon';
import type { InputProps } from './types';

/** Si el niño sigue mostrando la respuesta anterior, se espera esto antes de aceptarla. */
const REARM_MS = 1200;

type Status = 'starting' | 'running' | CameraProblem;

const PROBLEM_TEXT: Record<CameraProblem, string> = {
  denied: 'La app no tiene permiso para usar la cámara. Actívalo en los ajustes del dispositivo.',
  'no-camera': 'Este dispositivo no tiene cámara disponible.',
  busy: 'Otra aplicación está usando la cámara. Ciérrala y vuelve a intentar.',
  unsupported: 'Este navegador no permite usar la cámara.',
  error: 'No se pudo iniciar la cámara.',
};

export function CameraInput({ exercise, disabled, paused, onAnswer, onFallback }: InputProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<Status>('starting');
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<{ count: number | null; progress: number }>({ count: null, progress: 0 });
  const [delegate, setDelegate] = useState('');

  // Valores que el bucle de vídeo lee en cada cuadro sin reiniciarse.
  const live = useRef({ disabled, onAnswer, exerciseAt: 0, armed: false, armedAt: 0, lastSent: null as number | null, frameMs: 0 });
  live.current.disabled = disabled;
  live.current.onAnswer = onAnswer;

  useEffect(() => {
    const now = performance.now();
    live.current.exerciseAt = now;
    live.current.armed = false;
    setView((v) => ({ ...v, progress: 0 }));
  }, [exercise.id]);

  useEffect(() => {
    if (paused) return;
    let alive = true;
    let stream: MediaStream | null = null;
    let tracker: HandTracker | null = null;
    let raf = 0;
    const stable = new StableReading();
    const motion = new MotionGate();
    const hold = new HoldToConfirm();
    let lastFrameAt = 0;
    setStatus('starting');

    (async () => {
      try {
        // Cámara y modelo se preparan a la vez para acortar la espera.
        const [s, t] = await Promise.all([openCamera(), HandTracker.create()]);
        stream = s;
        tracker = t;
        if (!alive) return;
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play();
        if (!alive) return;
        setStatus('running');
        loop();
      } catch (err) {
        if (alive) setStatus(err instanceof CameraError ? err.problem : 'error');
      }
    })();

    function loop(): void {
      if (!alive || !tracker) return;
      raf = requestAnimationFrame(loop);
      const video = videoRef.current;
      const overlay = overlayRef.current;
      if (!video || !overlay) return;

      const now = performance.now();
      const frame = tracker.detect(video, now);
      const state = live.current;
      state.frameMs = state.frameMs ? state.frameMs * 0.9 + frame.ms * 0.1 : frame.ms;
      drawHands(overlay, video, frame.hands);
      setDelegate(tracker.delegate);

      const { value, heldMs } = stable.push(frame.count, now);

      // No aceptar la respuesta anterior si el niño aún no movió la mano.
      if (!state.armed && (value === null || value !== state.lastSent || now - state.exerciseAt > REARM_MS)) {
        state.armed = true;
        state.armedAt = now;
      }

      // El tiempo de confirmación solo corre con los dedos quietos: así no se
      // envía un número a medio gesto (por ejemplo, al ir levantando dedos).
      // El movimiento se mide entre cuadros de vídeo distintos, con su tiempo real.
      const fresh = frame.at !== lastFrameAt;
      lastFrameAt = frame.at;
      const moving = fresh && motion.update(frame.hands, frame.at);
      const holdMs = HAND_HOLD_MS[getState().settings.handSpeed];
      const ready = state.armed && !state.disabled && value !== null;
      const progress = hold.update({
        heldMs: ready ? heldMs : 0,
        sinceArmedMs: now - state.armedAt,
        moving,
        fresh,
        agrees: frame.count === value,
        hands: frame.hands.length,
        nowMs: now,
        holdMs,
      });
      if (ready && progress >= 1) {
        state.armed = false;
        state.lastSent = value;
        state.exerciseAt = Number.POSITIVE_INFINITY; // se rearma con el siguiente ejercicio
        fx.tap();
        state.onAnswer(value, { ms: state.frameMs, holdMs });
      }
      setView((prev) => {
        const sameProgress =
          prev.progress === progress || (Math.abs(prev.progress - progress) < 0.04 && progress > 0 && progress < 1);
        return prev.count === value && sameProgress ? prev : { count: value, progress };
      });
    }

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      closeCamera(stream);
      tracker?.close();
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [paused, attempt]);

  const problem = status !== 'starting' && status !== 'running' ? status : null;
  const ring = 2 * Math.PI * 36;

  return (
    <div class="cam" data-delegate={delegate}>
      <video ref={videoRef} playsInline muted />
      <canvas ref={overlayRef} />

      {status === 'running' && (
        <>
          <div class="tip">
            {view.count === null ? 'Muestra tu mano a la cámara' : 'Mantén los dedos quietos para responder'}
          </div>
          {view.count !== null && (
            <div class="count">
              <svg viewBox="0 0 84 84">
                <circle cx="42" cy="42" r="36" fill="rgb(16 19 39 / 0.7)" stroke="rgb(255 255 255 / 0.25)" stroke-width="6" />
                <circle
                  cx="42"
                  cy="42"
                  r="36"
                  fill="none"
                  stroke="#18b26b"
                  stroke-width="6"
                  stroke-linecap="round"
                  stroke-dasharray={ring}
                  stroke-dashoffset={ring * (1 - view.progress)}
                />
              </svg>
              <b key={view.count}>{view.count}</b>
            </div>
          )}
        </>
      )}

      {status === 'starting' && !paused && (
        <div class="state">
          <span class="spinner" />
          <span>Encendiendo la cámara…</span>
        </div>
      )}

      {problem && (
        <div class="state">
          <Icon name="cameraOff" />
          <span class="small">{PROBLEM_TEXT[problem]}</span>
          <div class="row">
            {problem !== 'no-camera' && problem !== 'unsupported' && (
              <button class="btn plain" onClick={() => setAttempt((n) => n + 1)}>
                <Icon name="refresh" /> Reintentar
              </button>
            )}
            <button class="btn" onClick={onFallback}>
              Responder tocando
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function drawHands(canvas: HTMLCanvasElement, video: HTMLVideoElement, hands: { x: number; y: number }[][]): void {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) return;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = 'round';
  for (const hand of hands) {
    ctx.strokeStyle = 'rgb(255 255 255 / 0.9)';
    ctx.lineWidth = Math.max(3, w / 160);
    ctx.beginPath();
    for (const [a, b] of HAND_BONES) {
      ctx.moveTo(hand[a].x * w, hand[a].y * h);
      ctx.lineTo(hand[b].x * w, hand[b].y * h);
    }
    ctx.stroke();
    ctx.fillStyle = '#ffb800';
    for (const tip of [4, 8, 12, 16, 20]) {
      ctx.beginPath();
      ctx.arc(hand[tip].x * w, hand[tip].y * h, Math.max(5, w / 90), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
