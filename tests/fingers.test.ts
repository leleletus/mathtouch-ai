import { describe, expect, it } from 'vitest';
import { HoldToConfirm, MOVING_SPEED, MotionGate, StableReading, countFingers, fingerSpeed, jointAngle, type Point3 } from '../src/ml/fingers';

/** Mano sintética: muñeca abajo, dedos hacia arriba; `up[i]` dice si el dedo i está estirado. */
function hand(up: boolean[], shiftX = 0): Point3[] {
  const lm: Point3[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  lm[0] = { x: shiftX, y: 0, z: 0 };
  // pulgar: sale hacia un lado si está estirado; si no, se dobla sobre la palma
  lm[1] = { x: shiftX - 0.25, y: -0.2, z: 0 };
  lm[2] = { x: shiftX - 0.45, y: -0.4, z: 0 };
  lm[3] = up[0] ? { x: shiftX - 0.65, y: -0.6, z: 0 } : { x: shiftX - 0.3, y: -0.6, z: 0 };
  lm[4] = up[0] ? { x: shiftX - 0.85, y: -0.8, z: 0 } : { x: shiftX - 0.05, y: -0.65, z: 0 };
  [5, 9, 13, 17].forEach((mcp, i) => {
    const x = shiftX - 0.3 + i * 0.2;
    lm[mcp] = { x, y: -1, z: 0 };
    lm[mcp + 1] = { x, y: -1.4, z: 0 };
    // dedo doblado: la punta vuelve hacia la palma
    lm[mcp + 2] = up[i + 1] ? { x, y: -1.7, z: 0 } : { x, y: -1.25, z: 0.2 };
    lm[mcp + 3] = up[i + 1] ? { x, y: -2, z: 0 } : { x, y: -1.05, z: 0.25 };
  });
  return lm;
}

describe('conteo de dedos', () => {
  it('mide el ángulo de una articulación', () => {
    expect(jointAngle({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 })).toBeCloseTo(180);
    expect(jointAngle({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 })).toBeCloseTo(90);
  });

  it('cuenta de 0 a 5 en una mano sintética', () => {
    expect(countFingers(hand([false, false, false, false, false]))).toBe(0);
    expect(countFingers(hand([false, true, false, false, false]))).toBe(1);
    expect(countFingers(hand([false, true, true, false, false]))).toBe(2);
    expect(countFingers(hand([false, true, true, true, false]))).toBe(3);
    expect(countFingers(hand([false, true, true, true, true]))).toBe(4);
    expect(countFingers(hand([true, true, true, true, true]))).toBe(5);
    expect(countFingers(hand([true, false, false, false, false]))).toBe(1);
  });
});

describe('lectura estable', () => {
  it('acepta un valor nuevo en unos 100 ms a 30 cuadros por segundo', () => {
    const s = new StableReading();
    let t = 0;
    for (; t < 300; t += 33) s.push(2, t);
    let acceptedAt = -1;
    for (const start = t; t < start + 400; t += 33) {
      if (s.push(3, t).value === 3 && acceptedAt < 0) acceptedAt = t - start;
    }
    expect(acceptedAt).toBeGreaterThanOrEqual(33);
    expect(acceptedAt).toBeLessThanOrEqual(133);
  });

  it('también responde rápido a 10 cuadros por segundo', () => {
    const s = new StableReading();
    let t = 0;
    for (; t < 500; t += 100) s.push(2, t);
    const start = t;
    s.push(4, t);
    t += 100;
    expect(s.push(4, t).value).toBe(4);
    expect(t - start).toBeLessThanOrEqual(100);
  });

  it('ignora un cuadro suelto equivocado', () => {
    const s = new StableReading();
    let t = 0;
    for (; t < 300; t += 33) s.push(5, t);
    expect(s.push(4, t).value).toBe(5);
    t += 33;
    const after = s.push(5, t);
    expect(after.value).toBe(5);
    expect(after.heldMs).toBeGreaterThan(250);
  });

  it('cuenta el tiempo desde que el valor apareció', () => {
    const s = new StableReading();
    let t = 0;
    let last = { value: null as number | null, heldMs: 0 };
    for (; t <= 660; t += 33) last = s.push(7, t);
    expect(last.value).toBe(7);
    expect(last.heldMs).toBeGreaterThan(600);
  });
});

describe('movimiento de los dedos', () => {
  const still = hand([false, true, true, false, false]);

  it('una mano quieta no se mueve, aunque se desplace entera', () => {
    expect(fingerSpeed(still, still, 33)).toBe(0);
    expect(fingerSpeed(still, hand([false, true, true, false, false], 0.3), 33)).toBeCloseTo(0, 5);
    const gate = new MotionGate();
    gate.update([still], 0);
    expect(gate.update([hand([false, true, true, false, false], 0.05)], 33)).toBe(false);
  });

  it('levantar un dedo cuenta como movimiento', () => {
    const next = hand([false, true, true, true, false]);
    expect(fingerSpeed(still, next, 100)).toBeGreaterThan(MOVING_SPEED);
    const gate = new MotionGate();
    gate.update([still], 0);
    expect(gate.update([next], 100)).toBe(true);
    expect(gate.update([next], 133)).toBe(false);
  });

  it('que aparezca otra mano cuenta como movimiento', () => {
    const gate = new MotionGate();
    gate.update([still], 0);
    expect(gate.update([still, hand([true, true, true, true, true], 2)], 33)).toBe(true);
  });

  it('dos manos quietas que cambian de orden no cuentan como movimiento', () => {
    const a = hand([false, true, false, false, false], -1);
    const b = hand([true, true, true, true, true], 1);
    const gate = new MotionGate();
    gate.update([a, b], 0);
    expect(gate.update([b, a], 33)).toBe(false);
  });
});

/**
 * Simula la cámara: `shown(t)` dice cuántos dedos se ven en cada instante.
 * Devuelve qué número se confirma y cuándo, igual que hace el modo Manos.
 */
function play(shown: (t: number) => number | null, holdMs: number, fps = 30, untilMs = 4000, fingersMove = true) {
  const stable = new StableReading();
  const hold = new HoldToConfirm();
  let before: number | null = null;
  for (let t = 0; t <= untilMs; t += 1000 / fps) {
    const count = shown(t);
    const moving = fingersMove && count !== before && count !== null && before !== null; // un dedo cambiando
    before = count;
    const { value, heldMs } = stable.push(count, t);
    const progress = hold.update({
      heldMs: value === null ? 0 : heldMs,
      sinceArmedMs: t,
      moving,
      fresh: true,
      agrees: count === value,
      hands: count === null ? 0 : 1,
      nowMs: t,
      holdMs,
    });
    if (value !== null && progress >= 1) return { value, at: Math.round(t) };
  }
  return null;
}

describe('confirmación del modo Manos', () => {
  /** La mano ya está a la vista mostrando 2 dedos y a los 1000 ms cambia a 3. */
  const change = (t: number) => (t < 1000 ? 2 : 3);
  /** Igual, pero sin enviar el 2 inicial: se mide solo el cambio. */
  const afterChange = (holdMs: number, fps = 30) => {
    const stable = new StableReading();
    const hold = new HoldToConfirm();
    let before: number | null = null;
    for (let t = 0; t <= 4000; t += 1000 / fps) {
      const count = change(t);
      const moving = before !== null && count !== before;
      before = count;
      const { value, heldMs } = stable.push(count, t);
      // "armado" a partir del cambio: el 2 era la respuesta anterior.
      const progress = hold.update({ heldMs, sinceArmedMs: t - 1000, moving, fresh: true, agrees: count === value, hands: 1, nowMs: t, holdMs });
      if (t >= 1000 && value === 3 && progress >= 1) return Math.round(t - 1000);
    }
    return -1;
  };

  it('velocidad normal: cambiar de dedos responde en ~0,55 s (antes ~1,35 s)', () => {
    const ms = afterChange(450);
    expect(ms).toBeGreaterThanOrEqual(450);
    expect(ms).toBeLessThanOrEqual(640);
  });

  it('velocidad rápida: ~0,35 s', () => {
    const ms = afterChange(250);
    expect(ms).toBeGreaterThanOrEqual(250);
    expect(ms).toBeLessThanOrEqual(440);
  });

  it('velocidad tranquila: ~1 s', () => {
    const ms = afterChange(900);
    expect(ms).toBeGreaterThanOrEqual(900);
    expect(ms).toBeLessThanOrEqual(1090);
  });

  it('una mano que acaba de aparecer espera un poco más (el detector aún se está ajustando)', () => {
    const appears = (t: number) => (t < 200 ? null : 3);
    const r = play(appears, 450)!;
    expect(r.value).toBe(3);
    expect(r.at - 200).toBeGreaterThanOrEqual(600);
    expect(r.at - 200).toBeLessThanOrEqual(800);
  });

  it('una lectura equivocada al aparecer la mano no se envía, ni en velocidad rápida', () => {
    // Como en el emulador: 6 durante 300 ms mientras encuentra la segunda mano, luego 10.
    const settling = (t: number) => (t < 200 ? null : t < 500 ? 6 : 10);
    for (const fps of [30, 10]) expect(play(settling, 250, fps)!.value).toBe(10);
  });

  it('levantar los dedos uno a uno no envía números intermedios', () => {
    // 1, 2 y 3 dedos, medio segundo cada uno; se queda en 4.
    const counting = (t: number) => (t < 500 ? 1 : t < 1000 ? 2 : t < 1500 ? 3 : 4);
    const r = play(counting, 450)!;
    expect(r.value).toBe(4);
    expect(r.at).toBeGreaterThan(1500);
    expect(r.at).toBeLessThan(2150);
  });

  it('un cuadro suelto mal leído no envía el número equivocado', () => {
    // La mano está quieta; el detector cuenta mal un solo cuadro.
    const glitch = (t: number) => (t > 490 && t < 520 ? 2 : 3);
    const r = play(glitch, 450, 30, 4000, false)!;
    expect(r.value).toBe(3);
    expect(r.at).toBeLessThan(900);
  });

  it('en un teléfono lento (5 cuadros por segundo) espera a tener varios cuadros de acuerdo', () => {
    const ms = afterChange(250, 5);
    expect(ms).toBeGreaterThanOrEqual(600); // 4 cuadros a 200 ms
    expect(ms).toBeLessThanOrEqual(1100);
  });

  it('si la imagen tiembla siempre, acaba confirmando de todos modos', () => {
    const stable = new StableReading();
    const hold = new HoldToConfirm();
    let at = -1;
    for (let t = 0; t <= 3000 && at < 0; t += 33) {
      const { heldMs } = stable.push(5, t);
      // tiembla (moving) un cuadro sí y uno no: nunca hay quietud prolongada
      const moving = Math.round(t / 33) % 6 === 0;
      if (hold.update({ heldMs, sinceArmedMs: t, moving, fresh: true, agrees: true, hands: 1, nowMs: t, holdMs: 450 }) >= 1) at = t;
    }
    expect(at).toBeGreaterThan(1200);
    expect(at).toBeLessThan(1700);
  });

  it('aunque la imagen tiemble en todos los cuadros, también acaba confirmando', () => {
    const stable = new StableReading();
    const hold = new HoldToConfirm();
    let at = -1;
    for (let t = 0; t <= 3000 && at < 0; t += 33) {
      const { heldMs } = stable.push(5, t);
      if (hold.update({ heldMs, sinceArmedMs: t, moving: true, fresh: true, agrees: true, hands: 1, nowMs: t, holdMs: 450 }) >= 1) at = t;
    }
    expect(at).toBeGreaterThan(1200);
    expect(at).toBeLessThan(1900);
  });

  it('sin mano no se confirma nada', () => {
    expect(play(() => null, 450)).toBeNull();
  });
});
