// Sonidos sintetizados (sin archivos de audio) y vibración.
import { getState } from '../data/store';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (!getState().settings.sound) return null;
  try {
    ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, duration: number, type: OscillatorType = 'sine', gain = 0.16): void {
  const ac = audio();
  if (!ac) return;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  const t = ac.currentTime + start;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(amp).connect(ac.destination);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

function vibrate(pattern: number | number[]): void {
  if (getState().settings.haptics) navigator.vibrate?.(pattern);
}

export const fx = {
  tap() {
    tone(520, 0, 0.06, 'triangle', 0.07);
  },
  correct(combo: number) {
    const lift = Math.min(combo, 8) * 18;
    tone(660 + lift, 0, 0.12, 'triangle');
    tone(880 + lift, 0.09, 0.18, 'triangle');
    vibrate(18);
  },
  wrong() {
    tone(220, 0, 0.16, 'sine', 0.14);
    tone(185, 0.12, 0.22, 'sine', 0.14);
    vibrate([30, 60, 30]);
  },
  levelUp() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.22, 'triangle'));
    vibrate([20, 40, 20, 40, 60]);
  },
  finish() {
    [523, 659, 784, 659, 1047].forEach((f, i) => tone(f, i * 0.12, 0.26, 'triangle'));
  },
  /** Una estrella del resumen: cada una suena más aguda. */
  star(index: number) {
    tone(784 + index * 196, 0, 0.16, 'triangle');
    tone(1568 + index * 196, 0.05, 0.22, 'sine', 0.08);
    vibrate(15);
  },
  /** Celebración de la racha diaria. */
  streak() {
    [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.08, 0.3, 'triangle'));
    vibrate([20, 30, 20, 30, 20, 30, 80]);
  },
  /** Insignia nueva. */
  badge() {
    [659, 880, 1109, 1319].forEach((f, i) => tone(f, i * 0.09, 0.28, 'sine', 0.14));
    tone(1760, 0.4, 0.5, 'triangle', 0.1);
    vibrate([15, 40, 60]);
  },
  /** Racha de aciertos (3, 5, 7, 10 seguidas). */
  combo(n: number) {
    const base = 523 + Math.min(n, 10) * 30;
    [1, 1.26, 1.5, 2].forEach((m, i) => tone(base * m, i * 0.06, 0.2, 'square', 0.06));
  },
  /** Saludo de la mascota al tocarla. */
  hello() {
    tone(740, 0, 0.1, 'sine', 0.12);
    tone(988, 0.09, 0.16, 'sine', 0.12);
    vibrate(12);
  },
  /** Desbloquea el audio en el primer toque (lo exigen los navegadores). */
  unlock() {
    audio();
  },
};
