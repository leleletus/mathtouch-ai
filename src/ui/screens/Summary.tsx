import { useEffect, useState } from 'preact/hooks';
import { fx } from '../../app/feedback';
import { DAILY_GOAL, dayIndex, weekDays } from '../../core/scoring';
import { LEVEL_NAMES } from '../../core/types';
import type { RoundSummary } from '../../data/store';
import { Confetti } from '../components/common';
import { Icon } from '../components/Icon';
import { Numi } from '../components/Numi';
import type { Celebration } from './Play';

const TITLES = ['¡A seguir practicando!', '¡Buen intento!', '¡Muy bien!', '¡Ronda perfecta!'];
const DAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** Cuenta de 0 al valor final, para que los puntos "suban" a la vista. */
function useCountUp(target: number, ms = 900): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      setValue(Math.round(target * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return value;
}

export function WeekDots({ playedDays }: { playedDays: number[] }) {
  const today = dayIndex(new Date());
  return (
    <div class="week" aria-label="Días jugados esta semana">
      {weekDays().map((day, i) => (
        <div key={day} class={`day ${playedDays.includes(day) ? 'done' : ''} ${day === today ? 'today' : ''}`}>
          <span>{DAY_LETTERS[i]}</span>
          <i>{playedDays.includes(day) && <Icon name="check" />}</i>
        </div>
      ))}
    </div>
  );
}

function Result({ summary }: { summary: RoundSummary }) {
  const points = useCountUp(summary.points);
  // Las estrellas aparecen una a una, cada una con su sonido.
  useEffect(() => {
    const timers = Array.from({ length: summary.stars }, (_, i) => setTimeout(() => fx.star(i), 250 + i * 320));
    if (summary.stars >= 2) timers.push(setTimeout(() => fx.finish(), 250 + summary.stars * 320));
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <>
      {summary.stars >= 2 && <Confetti />}
      <div class="center">
        <Numi mood={summary.stars >= 2 ? 'cheer' : summary.stars === 1 ? 'happy' : 'idle'} size={120} />
      </div>
      <div class="stars" aria-label={`${summary.stars} de 3 estrellas`}>
        {[1, 2, 3].map((n) => (
          <Icon key={n} name="star" class={n <= summary.stars ? 'on' : ''} />
        ))}
      </div>
      <h1>{TITLES[summary.stars]}</h1>

      <div class="tiles" style="text-align:left">
        <div class="tile">
          <span class="label">Aciertos</span>
          <b>
            {summary.correct}/{summary.total}
          </b>
        </div>
        <div class="tile">
          <span class="label">Puntos</span>
          <b>{points}</b>
        </div>
        <div class="tile">
          <span class="label">Mejor racha</span>
          <b>{summary.bestCombo}</b>
        </div>
        <div class="tile">
          <span class="label">Tiempo medio</span>
          <b>{summary.avgSeconds} s</b>
        </div>
      </div>

      <p class="muted">
        Tu nivel: {summary.level} · {LEVEL_NAMES[summary.level]}
      </p>
    </>
  );
}

function Streak({ days, playedDays }: { days: number; playedDays: number[] }) {
  const shown = useCountUp(days, 700);
  useEffect(() => fx.streak(), []);
  return (
    <>
      <Confetti />
      <div class="flame-big">
        <Icon name="flame" />
        <b>{shown}</b>
      </div>
      <h1>{days === 1 ? '¡Empezaste una racha!' : `¡${days} días seguidos!`}</h1>
      <p class="muted">{days === 1 ? 'Vuelve mañana para hacerla crecer.' : 'Juega mañana para que tu racha siga creciendo.'}</p>
      <div class="card">
        <WeekDots playedDays={playedDays} />
      </div>
    </>
  );
}

function Goal() {
  useEffect(() => fx.badge(), []);
  return (
    <>
      <Confetti />
      <div class="center">
        <Numi mood="cheer" size={140} />
      </div>
      <h1>¡Meta de hoy cumplida!</h1>
      <p class="muted">Terminaste {DAILY_GOAL} rondas hoy. ¡Numi está muy orgulloso de ti!</p>
    </>
  );
}

function NewBadge({ icon, name, how }: { icon: string; name: string; how: string }) {
  useEffect(() => fx.badge(), []);
  return (
    <>
      <Confetti />
      <span class="label">Insignia nueva</span>
      <div class="sticker reveal">{icon}</div>
      <h1>{name}</h1>
      <p class="muted">Reto cumplido: {how.charAt(0).toLowerCase() + how.slice(1)}.</p>
    </>
  );
}

interface Props {
  summary: RoundSummary;
  celebrations: Celebration[];
  onAgain: () => void;
  onHome: () => void;
}

export function Summary({ summary, celebrations, onAgain, onHome }: Props) {
  // Paso 0 = resultado; después, una pantalla por cada cosa que celebrar.
  const [step, setStep] = useState(0);
  const current = step > 0 ? celebrations[step - 1] : null;
  const last = step >= celebrations.length;

  return (
    <div class="screen narrow celebrate-screen" key={step}>
      <div class="grow" />
      {!current && <Result summary={summary} />}
      {current?.type === 'streak' && <Streak days={current.days} playedDays={current.playedDays} />}
      {current?.type === 'goal' && <Goal />}
      {current?.type === 'badge' && <NewBadge {...current.badge} />}
      <div class="grow" />

      {last ? (
        <div class="stack">
          <button class="btn good big" onClick={onAgain}>
            <Icon name="refresh" /> Jugar otra vez
          </button>
          <button class="btn plain wide" onClick={onHome}>
            Volver al inicio
          </button>
        </div>
      ) : (
        <button class="btn good big" onClick={() => setStep(step + 1)}>
          Continuar
        </button>
      )}
    </div>
  );
}
