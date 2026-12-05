import { useState } from 'preact/hooks';
import { fx } from '../../app/feedback';
import { DAILY_GOAL, activeStreak, dayIndex } from '../../core/scoring';
import { LEVEL_NAMES, type InputMode } from '../../core/types';
import { updateSettings, type Profile } from '../../data/store';
import { LevelTrack } from '../components/common';
import { Icon, type IconName } from '../components/Icon';
import { Numi } from '../components/Numi';
import { WeekDots } from './Summary';

const MODES: { id: InputMode; name: string; text: string; icon: IconName }[] = [
  { id: 'buttons', name: 'Tocar', text: 'Elige la respuesta', icon: 'tap' },
  { id: 'draw', name: 'Dibujar', text: 'Escribe con el dedo', icon: 'pencil' },
  { id: 'camera', name: 'Manos', text: 'Muestra tus dedos', icon: 'hand' },
  { id: 'voice', name: 'Voz', text: 'Di el número', icon: 'mic' },
];

interface Props {
  profile: Profile;
  mode: InputMode;
  onPlay: () => void;
  onProfiles: () => void;
}

const GREETINGS = ['¡Hola!', '¡Vamos a jugar!', '¡Tú puedes!', '¡Qué bueno verte!', '¿Listo para sumar?'];

export function Home({ profile, mode, onPlay, onProfiles }: Props) {
  const [wave, setWave] = useState(0);
  const now = new Date();
  const streak = activeStreak(profile.dailyStreak, profile.lastPlayed, now);
  const roundsToday = profile.today.day === dayIndex(now) ? profile.today.rounds : 0;
  const goalDone = roundsToday >= DAILY_GOAL;
  const ring = 2 * Math.PI * 20;

  return (
    <div class="screen home">
      <div class="row between home-top">
        <button class="row" onClick={onProfiles} aria-label="Cambiar de jugador">
          <span class="avatar">{profile.avatar}</span>
          <span style="text-align:left">
            <span class="label">Hola</span>
            <strong style="display:block;font-size:1.15rem;font-weight:900">{profile.name}</strong>
          </span>
        </button>
        <div class="row">
          <span class={`chip flame ${roundsToday > 0 ? '' : 'off'}`} title="Días seguidos jugando">
            <Icon name="flame" /> {streak}
          </span>
          <span class="chip sun" title="Estrellas ganadas">
            <Icon name="star" /> {profile.stars}
          </span>
        </div>
      </div>

      <div class="hero">
        <div class="hero-numi" key={wave}>
          {wave > 0 && <span class="bubble pop">{GREETINGS[wave % GREETINGS.length]}</span>}
          <Numi
            mood={wave > 0 ? 'happy' : 'idle'}
            size={104}
            onTap={() => {
              fx.hello();
              setWave(wave + 1);
            }}
          />
        </div>
        <span class="label">Tu nivel</span>
        <h1>
          {profile.level} · {LEVEL_NAMES[profile.level]}
        </h1>
        <LevelTrack level={profile.level} />
        <p class="small" style="margin-top:0.625rem;opacity:0.85">
          {profile.answers === 0
            ? 'Las preguntas se adaptan a ti mientras juegas.'
            : `${profile.answers} ejercicios resueltos · ${Math.round((profile.correct / profile.answers) * 100)} % de aciertos`}
        </p>
      </div>

      <div class="card goal home-goal">
        <div class="row">
          <svg class="goal-ring" viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="24" r="20" fill="none" stroke="var(--surface-2)" stroke-width="6" />
            <circle
              cx="24"
              cy="24"
              r="20"
              fill="none"
              stroke={goalDone ? 'var(--good)' : 'var(--sun)'}
              stroke-width="6"
              stroke-linecap="round"
              stroke-dasharray={ring}
              stroke-dashoffset={ring * (1 - Math.min(1, roundsToday / DAILY_GOAL))}
              transform="rotate(-90 24 24)"
            />
            {goalDone && <path d="M16 24.5l5.5 5.5L33 18.5" fill="none" stroke="var(--good)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />}
          </svg>
          <div class="grow">
            <strong>{goalDone ? '¡Meta de hoy cumplida!' : 'Meta de hoy'}</strong>
            <span class="muted small" style="display:block">
              {goalDone
                ? 'Vuelve mañana para seguir tu racha.'
                : `${roundsToday} de ${DAILY_GOAL} rondas${streak > 0 && roundsToday === 0 ? ' · ¡no pierdas tu racha!' : ''}`}
            </span>
          </div>
        </div>
        <WeekDots playedDays={profile.playedDays} />
      </div>

      <div class="stack home-modes">
        <span class="label">¿Cómo quieres responder?</span>
        <div class="modes">
          {MODES.map((m) => (
            <button
              key={m.id}
              class={`mode tone-${m.id}`}
              aria-pressed={mode === m.id}
              onClick={() => {
                fx.tap();
                updateSettings({ mode: m.id });
              }}
            >
              <span class="badge">
                <Icon name={m.icon} />
              </span>
              <span>
                <strong>{m.name}</strong>
                <span>{m.text}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div class="grow" />
      <button class="btn good big home-play" onClick={onPlay}>
        <Icon name="play" /> ¡Jugar!
      </button>
    </div>
  );
}
