import { BADGES } from '../../core/badges';
import { activeStreak } from '../../core/scoring';
import { KIND_NAMES, LEVEL_NAMES, MODE_NAMES, type ExerciseKind, type InputMode } from '../../core/types';
import type { Profile, SkillStat } from '../../data/store';
import { LevelTrack } from '../components/common';
import { Icon } from '../components/Icon';

const pct = (s: SkillStat) => Math.round((s.correct / s.n) * 100);

function Bars<K extends string>({ stats, names }: { stats: Partial<Record<K, SkillStat>>; names: Record<K, string> }) {
  const rows = (Object.entries(stats) as [K, SkillStat][]).filter(([, s]) => s.n > 0).sort((a, b) => b[1].n - a[1].n);
  if (!rows.length) return <p class="muted small">Juega una ronda para ver tus resultados aquí.</p>;
  return (
    <div class="stack" style="gap:0.875rem">
      {rows.map(([key, s]) => (
        <div class="bar-row" key={key}>
          <strong>{names[key]}</strong>
          <span class="muted small">
            {pct(s)} % · {s.n}
          </span>
          <div class="bar">
            <i style={{ width: `${pct(s)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Progress({ profile, profiles }: { profile: Profile; profiles: Profile[] }) {
  const accuracy = profile.answers ? Math.round((profile.correct / profile.answers) * 100) : 0;
  const ranking = profiles.slice().sort((a, b) => b.points - a.points);

  return (
    <div class="screen board">
      <h1>Tu progreso</h1>

      <div class="tiles">
        <div class="tile">
          <span class="label">Ejercicios</span>
          <b>{profile.answers}</b>
        </div>
        <div class="tile">
          <span class="label">Aciertos</span>
          <b>{accuracy} %</b>
        </div>
        <div class="tile">
          <span class="label">Mejor racha</span>
          <b>{profile.bestCombo}</b>
        </div>
        <div class="tile">
          <span class="label">Días seguidos</span>
          <b>{activeStreak(profile.dailyStreak, profile.lastPlayed)}</b>
        </div>
      </div>

      <div class="card">
        <div class="row between">
          <h2>
            Nivel {profile.level} · {LEVEL_NAMES[profile.level]}
          </h2>
          <span class="chip sun">
            <Icon name="star" /> {profile.stars}
          </span>
        </div>
        <LevelTrack level={profile.level} plain />
      </div>

      <div class="card stack wide-card">
        <div class="row between">
          <h2>Tus insignias</h2>
          <span class="chip brand">
            {profile.badges.length} de {BADGES.length}
          </span>
        </div>
        <div class="stickers">
          {BADGES.map((b) => {
            const have = profile.badges.includes(b.id);
            return (
              <div key={b.id} class={`sticker-cell ${have ? 'have' : ''}`} title={b.how}>
                <div class="sticker">{have ? b.icon : '?'}</div>
                <strong>{b.name}</strong>
                <span>{b.how}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div class="card stack">
        <h2>Últimas rondas</h2>
        {profile.rounds.length ? (
          <>
            <div class="rounds" role="img" aria-label="Aciertos en las últimas rondas">
              {profile.rounds.slice(-20).map((r) => (
                <i key={r.ts} class={`s${r.stars}`} style={{ height: `${Math.max(6, (r.correct / r.total) * 100)}%` }} title={`${r.correct}/${r.total}`} />
              ))}
            </div>
            <p class="muted small">Cada barra es una ronda: cuanto más alta, más aciertos.</p>
          </>
        ) : (
          <p class="muted small">Todavía no terminaste ninguna ronda.</p>
        )}
      </div>

      <div class="card stack">
        <h2>Por tipo de ejercicio</h2>
        <Bars<ExerciseKind> stats={profile.byKind} names={KIND_NAMES} />
      </div>

      <div class="card stack">
        <h2>Por forma de responder</h2>
        <Bars<InputMode> stats={profile.byMode} names={MODE_NAMES} />
      </div>

      {ranking.length > 1 && (
        <div class="card stack">
          <h2>Jugadores en este dispositivo</h2>
          <div class="list">
            {ranking.map((p, i) => (
              <div key={p.id}>
                <span class="rank">{i + 1}</span>
                <span class="avatar">{p.avatar}</span>
                <strong class="grow">{p.name}</strong>
                <span class="chip sun">{p.points} pts</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
