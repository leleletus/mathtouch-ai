// Cuenta dedos levantados a partir de los 21 puntos de la mano de MediaPipe.
// Usa ángulos entre articulaciones (no posiciones en pantalla), así funciona
// con la mano girada, de lado o boca abajo. No depende del DOM.

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

const sub = (a: Point3, b: Point3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const norm = (v: Point3) => Math.hypot(v.x, v.y, v.z);
const dist = (a: Point3, b: Point3) => norm(sub(a, b));

/** Ángulo en grados en el punto `b` formado por a–b–c. 180 = recto. */
export function jointAngle(a: Point3, b: Point3, c: Point3): number {
  const u = sub(a, b);
  const v = sub(c, b);
  const denom = norm(u) * norm(v);
  if (!denom) return 180;
  const cos = Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y + u.z * v.z) / denom));
  return (Math.acos(cos) * 180) / Math.PI;
}

// Índices de MediaPipe: [base, nudillo medio, punta] de cada dedo largo.
const LONG_FINGERS: readonly (readonly [number, number, number])[] = [
  [5, 6, 8],
  [9, 10, 12],
  [13, 14, 16],
  [17, 18, 20],
];

const STRAIGHT_FINGER_DEG = 135;
const STRAIGHT_THUMB_DEG = 140;
const THUMB_SPREAD = 1.25;

/** [pulgar, índice, medio, anular, meñique] — true si está levantado. */
export function fingerStates(lm: readonly Point3[]): boolean[] {
  const wrist = lm[0];
  const long = LONG_FINGERS.map(
    ([mcp, pip, tip]) =>
      jointAngle(lm[mcp], lm[pip], lm[tip]) > STRAIGHT_FINGER_DEG && dist(lm[tip], wrist) > dist(lm[pip], wrist),
  );
  // Pulgar: recto y separado de la palma (lejos de la base del meñique).
  const palmWidth = dist(lm[5], lm[17]) || 1e-6;
  const thumb =
    jointAngle(lm[2], lm[3], lm[4]) > STRAIGHT_THUMB_DEG && dist(lm[4], lm[17]) / palmWidth > THUMB_SPREAD;
  return [thumb, ...long];
}

export function countFingers(lm: readonly Point3[]): number {
  return fingerStates(lm).filter(Boolean).length;
}

/**
 * Suaviza la lectura cuadro a cuadro: el valor "estable" es el más repetido en
 * una ventana corta de tiempo, y `heldMs` dice cuánto lleva sin cambiar.
 * La ventana es de tiempo (no de cuadros) para que responda igual de rápido en
 * un teléfono lento que procesa 10 cuadros por segundo que en uno de 30.
 */
export class StableReading {
  private recent: { value: number | null; at: number }[] = [];
  private current: number | null = null;
  private since = 0;

  constructor(private windowMs = 180) {}

  push(value: number | null, nowMs: number): { value: number | null; heldMs: number } {
    this.recent.push({ value, at: nowMs });
    while (this.recent.length > 2 && nowMs - this.recent[0].at > this.windowMs) this.recent.shift();

    const votes = new Map<number | null, number>();
    for (const r of this.recent) votes.set(r.value, (votes.get(r.value) ?? 0) + 1);
    let mode: number | null = this.current;
    let best = 0;
    for (const [v, n] of votes) {
      if (n > best) {
        best = n;
        mode = v;
      }
    }
    // Hace falta mayoría clara (y al menos dos lecturas) para aceptar un valor nuevo.
    if (best < 2 || best * 2 <= this.recent.length) mode = this.current;

    if (mode !== this.current) {
      this.current = mode;
      // El valor nuevo empezó cuando se vio por primera vez dentro de la ventana.
      this.since = this.recent.find((r) => r.value === mode)?.at ?? nowMs;
    }
    return { value: this.current, heldMs: nowMs - this.since };
  }

  reset(nowMs: number): void {
    this.recent = [];
    this.current = null;
    this.since = nowMs;
  }
}

export interface Point2 {
  x: number;
  y: number;
}

const TIPS = [4, 8, 12, 16, 20];

/**
 * Velocidad con la que se mueven las puntas de los dedos respecto a la muñeca,
 * en "tamaños de mano" por segundo. Mover la mano entera no cuenta; abrir o
 * cerrar un dedo sí. Sirve para no confirmar una respuesta a medio gesto.
 */
export function fingerSpeed(prev: readonly Point2[], cur: readonly Point2[], dtMs: number): number {
  if (dtMs <= 0) return 0;
  const size = Math.hypot(cur[9].x - cur[0].x, cur[9].y - cur[0].y) || 1e-6;
  let fastest = 0;
  for (const tip of TIPS) {
    const dx = cur[tip].x - cur[0].x - (prev[tip].x - prev[0].x);
    const dy = cur[tip].y - cur[0].y - (prev[tip].y - prev[0].y);
    fastest = Math.max(fastest, Math.hypot(dx, dy) / size);
  }
  return fastest / (dtMs / 1000);
}

/** Por encima de esto se considera que los dedos se están moviendo. */
export const MOVING_SPEED = 2;

/** Recuerda el cuadro anterior y dice si los dedos se están moviendo. */
export class MotionGate {
  private prev: Point2[][] = [];
  private at = 0;

  /** Devuelve true si algún dedo se movió rápido desde el cuadro anterior. */
  update(hands: Point2[][], nowMs: number): boolean {
    const dt = nowMs - this.at;
    const prev = this.prev;
    this.prev = hands;
    this.at = nowMs;
    if (!hands.length || dt <= 0 || dt > 400) return false;
    if (prev.length !== hands.length) return true;
    return hands.some((hand) => {
      // Las manos pueden cambiar de orden entre cuadros: se empareja por cercanía.
      let nearest = prev[0];
      for (const other of prev) {
        if (Math.hypot(other[0].x - hand[0].x, other[0].y - hand[0].y) < Math.hypot(nearest[0].x - hand[0].x, nearest[0].y - hand[0].y)) {
          nearest = other;
        }
      }
      return fingerSpeed(nearest, hand, dt) > MOVING_SPEED;
    });
  }
}

/** Cuadros analizados seguidos que deben coincidir antes de confirmar. */
const MIN_AGREEING_FRAMES = 4;
/**
 * Cuando una mano acaba de entrar en la imagen, el detector tarda unos cuadros
 * en colocar bien los dedos: se espera este tiempo extra antes de contar.
 */
const APPEAR_MS = 150;

export interface HoldInput {
  /** Tiempo que lleva sin cambiar la lectura estable. */
  heldMs: number;
  /** Tiempo desde que se pueden aceptar respuestas en este ejercicio. */
  sinceArmedMs: number;
  /** Los dedos se están moviendo en este cuadro. */
  moving: boolean;
  /** Este cuadro es nuevo (no una repetición del anterior). */
  fresh: boolean;
  /** La lectura de este cuadro coincide con la lectura estable. */
  agrees: boolean;
  /** Manos visibles. */
  hands: number;
  nowMs: number;
  /** Tiempo de confirmación elegido en Ajustes. */
  holdMs: number;
}

/**
 * Decide cuándo una lectura cuenta como respuesta: el número debe mantenerse
 * `holdMs` con los dedos quietos y varios cuadros seguidos de acuerdo.
 * Devuelve el avance de 0 a 1 (1 = confirmar).
 *
 * El tiempo solo no basta: un teléfono lento analiza pocos cuadros por segundo
 * y una lectura equivocada puede durar medio segundo. Exigir además cuadros
 * que coincidan hace que el modo sea tan rápido como el dispositivo permite.
 */
export class HoldToConfirm {
  private stillSince = 0;
  private appearedAt = 0;
  private hands = 0;
  private frames = 0;

  constructor(
    /** Margen para que la lectura se asiente antes de empezar a contar. */
    private settleMs = 80,
    /**
     * Si la imagen tiembla tanto que los dedos nunca parecen quietos, se
     * confirma igual cuando el número lleva este múltiplo del tiempo normal.
     */
    private stillTimeoutFactor = 2.5,
  ) {}

  update(o: HoldInput): number {
    if (o.hands !== this.hands) {
      if (o.hands > this.hands) this.appearedAt = o.nowMs;
      this.hands = o.hands;
      this.frames = 0;
    }
    if (o.moving) this.stillSince = o.nowMs;
    if (o.fresh) this.frames = o.agrees ? this.frames + 1 : 0;

    const sinceAppeared = Math.max(0, o.nowMs - this.appearedAt - APPEAR_MS);
    const sinceValue = Math.min(o.heldMs, o.sinceArmedMs, sinceAppeared);
    const sinceStill = Math.min(sinceValue, o.nowMs - this.stillSince);
    const held = Math.max(sinceStill, sinceValue / this.stillTimeoutFactor) - this.settleMs;
    const progress = Math.max(0, Math.min(1, held / o.holdMs));
    // Con el tiempo cumplido pero pocos cuadros de acuerdo, se queda a punto.
    return this.frames >= MIN_AGREEING_FRAMES ? progress : Math.min(progress, 0.97);
  }
}
