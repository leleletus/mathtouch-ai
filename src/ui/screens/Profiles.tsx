import { useState } from 'preact/hooks';
import { fx } from '../../app/feedback';
import { createProfile, deleteProfile, updateSettings, type Profile } from '../../data/store';
import { AVATARS, Dialog } from '../components/common';
import { Icon } from '../components/Icon';

/** Formulario para crear un jugador. Es lo primero que se ve al instalar la app. */
export function NewProfile({ first, onDone, onCancel }: { first: boolean; onDone: () => void; onCancel?: () => void }) {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0]);

  function submit(e: Event): void {
    e.preventDefault();
    if (!name.trim()) return;
    fx.unlock();
    createProfile(name, avatar);
    onDone();
  }

  return (
    <form class="screen narrow" onSubmit={submit} style="justify-content:center">
      <div style="text-align:center" class="stack">
        <span class="avatar xl" style="margin:0 auto">
          {avatar}
        </span>
        <h1>{first ? '¡Hola! ¿Cómo te llamas?' : 'Nuevo jugador'}</h1>
        {first && <p class="muted">Practica matemáticas tocando, dibujando, con tus manos o con tu voz.</p>}
      </div>

      <input
        class="field"
        value={name}
        onInput={(e) => setName((e.target as HTMLInputElement).value)}
        placeholder="Tu nombre"
        maxLength={16}
        autocomplete="off"
        autocapitalize="words"
        enterkeyhint="done"
        aria-label="Tu nombre"
      />

      <div class="stack">
        <span class="label">Elige tu personaje</span>
        <div class="avatar-grid">
          {AVATARS.map((a) => (
            <button type="button" key={a} class="avatar-pick" aria-pressed={a === avatar} onClick={() => setAvatar(a)} aria-label={`Personaje ${a}`}>
              {a}
            </button>
          ))}
        </div>
      </div>

      <div class="stack">
        <button class="btn good big" type="submit" disabled={!name.trim()}>
          {first ? 'Empezar' : 'Crear jugador'}
        </button>
        {onCancel && (
          <button class="btn plain wide" type="button" onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}

export function Profiles({ profiles, activeId, onDone }: { profiles: Profile[]; activeId: string | null; onDone: () => void }) {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Profile | null>(null);

  if (adding) return <NewProfile first={false} onDone={onDone} onCancel={() => setAdding(false)} />;

  return (
    <div class="screen narrow">
      <div class="row">
        <button class="icon-btn" onClick={onDone} aria-label="Volver">
          <Icon name="back" />
        </button>
        <h1>Jugadores</h1>
      </div>

      <div class="card">
        <div class="list">
          {profiles.map((p) => (
            <div key={p.id}>
              <button
                class="row grow"
                onClick={() => {
                  updateSettings({ activeProfile: p.id });
                  onDone();
                }}
              >
                <span class="avatar">{p.avatar}</span>
                <span class="grow" style="text-align:left">
                  <strong style="display:block">{p.name}</strong>
                  <span class="muted small">
                    Nivel {p.level} · {p.points} puntos
                  </span>
                </span>
                {p.id === activeId && <Icon name="check" class="up" />}
              </button>
              <button class="icon-btn" style="box-shadow:none" onClick={() => setRemoving(p)} aria-label={`Borrar a ${p.name}`}>
                <Icon name="trash" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <button class="btn wide" onClick={() => setAdding(true)}>
        <Icon name="plus" /> Añadir jugador
      </button>

      {removing && (
        <Dialog onClose={() => setRemoving(null)}>
          <span class="avatar xl" style="margin:0 auto">
            {removing.avatar}
          </span>
          <h2>¿Borrar a {removing.name}?</h2>
          <p class="muted">Se perderán su nivel, sus puntos y sus estrellas.</p>
          <button
            class="btn bad wide"
            onClick={() => {
              deleteProfile(removing.id);
              setRemoving(null);
            }}
          >
            Borrar jugador
          </button>
          <button class="btn plain wide" onClick={() => setRemoving(null)}>
            Cancelar
          </button>
        </Dialog>
      )}
    </div>
  );
}
