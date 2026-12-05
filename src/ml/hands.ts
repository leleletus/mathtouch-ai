import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { assetUrl } from './assets';
import { countFingers } from './fingers';

export interface HandsFrame {
  /** Dedos levantados sumando las manos visibles; null si no se ve ninguna mano. */
  count: number | null;
  /** Puntos de cada mano en coordenadas de imagen (0..1), para dibujarlos. */
  hands: NormalizedLandmark[][];
  ms: number;
  /** Momento en que se analizó este cuadro (cambia solo con cuadros nuevos). */
  at: number;
}

export type CameraProblem = 'denied' | 'no-camera' | 'busy' | 'unsupported' | 'error';

export class CameraError extends Error {
  constructor(public problem: CameraProblem, message?: string) {
    super(message ?? problem);
  }
}

/** Abre la cámara frontal y traduce los errores del navegador a causas claras. */
export async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported');
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    });
  } catch (err) {
    const name = (err as DOMException)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new CameraError('denied');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new CameraError('no-camera');
    if (name === 'NotReadableError' || name === 'AbortError') throw new CameraError('busy');
    throw new CameraError('error', String(err));
  }
}

export function closeCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}

type Delegate = 'GPU' | 'CPU';

const landmarkerOptions = (delegate: Delegate, canvas?: HTMLCanvasElement) => ({
  baseOptions: { modelAssetPath: assetUrl('models/hand_landmarker.task'), delegate },
  ...(canvas ? { canvas } : {}),
  runningMode: 'VIDEO' as const,
  numHands: 2,
  minHandDetectionConfidence: 0.6,
  minHandPresenceConfidence: 0.6,
  minTrackingConfidence: 0.5,
});

const wasmFileset = () => ({
  wasmLoaderPath: assetUrl('mediapipe/vision_wasm_internal.js'),
  wasmBinaryPath: assetUrl('mediapipe/vision_wasm_internal.wasm'),
});

/** Cuadros iniciales en los que se vigila que la GPU no dé errores. */
const GPU_CHECK_FRAMES = 8;

export class HandTracker {
  private lastVideoTime = -1;
  private lastFrame: HandsFrame = { count: null, hands: [], ms: 0, at: 0 };
  private checksLeft = GPU_CHECK_FRAMES;
  private switching = false;
  private closed = false;

  private constructor(
    private landmarker: HandLandmarker,
    private gl: WebGL2RenderingContext | null,
    private current: Delegate,
  ) {}

  /** 'GPU' o 'CPU': dónde se está ejecutando el modelo ahora mismo. */
  get delegate(): Delegate {
    return this.current;
  }

  static async create(): Promise<HandTracker> {
    const { HandLandmarker } = await import('@mediapipe/tasks-vision');
    // GPU si el dispositivo la tiene; si no, CPU (más lento pero siempre funciona).
    try {
      const canvas = document.createElement('canvas');
      const landmarker = await HandLandmarker.createFromOptions(wasmFileset(), landmarkerOptions('GPU', canvas));
      // Mismo contexto que usa MediaPipe: permite ver si la GPU está dando errores.
      return new HandTracker(landmarker, canvas.getContext('webgl2'), 'GPU');
    } catch {
      return new HandTracker(await HandLandmarker.createFromOptions(wasmFileset(), landmarkerOptions('CPU')), null, 'CPU');
    }
  }

  /**
   * Hay GPU (emuladores y algunos teléfonos) donde el modelo "funciona" pero
   * no detecta nada y solo deja errores de OpenGL. Si pasa, se cambia a CPU.
   */
  private async switchToCpu(): Promise<void> {
    this.switching = true;
    this.gl = null;
    try {
      const { HandLandmarker } = await import('@mediapipe/tasks-vision');
      const cpu = await HandLandmarker.createFromOptions(wasmFileset(), landmarkerOptions('CPU'));
      this.landmarker.close();
      if (this.closed) return cpu.close();
      this.landmarker = cpu;
      this.current = 'CPU';
    } finally {
      this.switching = false;
    }
  }

  /** Analiza el cuadro actual del vídeo. Si el cuadro no cambió, repite el último resultado. */
  detect(video: HTMLVideoElement, nowMs: number): HandsFrame {
    if (video.readyState < 2 || video.currentTime === this.lastVideoTime) return this.lastFrame;
    this.lastVideoTime = video.currentTime;
    this.lastFrame = this.detectImage(video, nowMs);
    return this.lastFrame;
  }

  /** Analiza una imagen cualquiera (un cuadro de vídeo o una foto de prueba). */
  detectImage(source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement, nowMs: number): HandsFrame {
    if (this.switching || this.closed) return this.lastFrame;
    const t0 = performance.now();
    const result = this.landmarker.detectForVideo(source, nowMs);
    if (this.gl && this.checksLeft > 0) {
      this.checksLeft--;
      if (this.gl.getError() !== this.gl.NO_ERROR) {
        void this.switchToCpu();
        return this.lastFrame;
      }
    }
    const hands = result.landmarks ?? [];
    let count: number | null = null;
    if (hands.length) {
      count = 0;
      hands.forEach((image, i) => {
        // Los puntos "world" están en metros y no se deforman con la perspectiva.
        count! += countFingers(result.worldLandmarks?.[i] ?? image);
      });
    }
    return { count, hands, ms: performance.now() - t0, at: nowMs };
  }

  close(): void {
    this.closed = true;
    if (!this.switching) this.landmarker.close();
  }
}

/** Conexiones entre puntos para dibujar el esqueleto de la mano. */
export const HAND_BONES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
