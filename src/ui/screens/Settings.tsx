import { useEffect, useState } from 'preact/hooks';
import { engine, getDigitRecognizer } from '../../app/services';
import { ADAPTER_INFO } from '../../core/adapt/engine';
import { extractFeatures } from '../../core/adapt/contract';
import { guessRate, type AdapterId, type Decision } from '../../core/types';
import { HAND_HOLD_MS, resetAll, updateSettings, type HandSpeed, type Profile, type Settings as SettingsData } from '../../data/store';
import {
  APP_VERSION,
  allAnswers,
  clearAnswers,
  countAnswers,
  deviceInfo,
  exportFile,
  toCsv,
} from '../../data/telemetry';
import { Dialog, Switch } from '../components/common';
import { Icon } from '../components/Icon';

const HAND_SPEEDS: { id: HandSpeed; name: string }[] = [
  { id: 'calm', name: 'Tranquila' },
  { id: 'normal', name: 'Normal' },
  { id: 'fast', name: 'Rápida' },
];

const ADAPTERS: AdapterId[] = ['bayes', 'mlp', 'rf', 'rules', 'fixed'];
const ACTION_TEXT: Record<number, string> = { [-1]: 'Bajar', 0: 'Mantener', 1: 'Subir' };

interface Bench {
  name: string;
  ms: number;
}

const now = () => performance.now();

/**
 * Mide en este dispositivo cuánto tarda cada modelo. Se promedian muchas
 * corridas seguidas porque el reloj del navegador solo tiene 0.1 ms de precisión.
 */
async function runBenchmark(profile: Profile): Promise<Bench[]> {
  const out: Bench[] = [];
  const guess = guessRate('buttons');
  for (const id of ['bayes', 'rules', 'rf', 'mlp'] as const) {
    await engine.decide(id, profile.history, profile.level, guess); // carga y calentamiento
    const runs = 200;
    const t0 = now();
    for (let i = 0; i < runs; i++) await engine.decide(id, profile.history, profile.level, guess);
    out.push({ name: ADAPTER_INFO[id].name, ms: (now() - t0) / runs });
  }
  const recognizer = await getDigitRecognizer();
  const image = new ImageData(280, 280);
  // Un "1" grueso en el centro para que haya algo que leer.
  for (let y = 60; y < 220; y++) for (let x = 130; x < 150; x++) image.data[(y * 280 + x) * 4 + 3] = 255;
  await recognizer.recognize(image);
  const runs = 30;
  const t0 = now();
  for (let i = 0; i < runs; i++) await recognizer.recognize(image);
  out.push({ name: 'CNN de dígitos (con preprocesado)', ms: (now() - t0) / runs });
  return out;
}

export function Settings({ settings, profile, onProfiles }: { settings: SettingsData; profile: Profile; onProfiles: () => void }) {
  const [logged, setLogged] = useState(0);
  const [compare, setCompare] = useState<Decision[] | null>(null);
  const [bench, setBench] = useState<Bench[] | 'running' | null>(null);
  const [confirm, setConfirm] = useState<'telemetry' | 'all' | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    void countAnswers().then(setLogged);
  }, [confirm]);

  async function exportData(format: 'json' | 'csv'): Promise<void> {
    const answers = await allAnswers();
    if (!answers.length) return setNote('Todavía no hay respuestas registradas.');
    const stamp = new Date().toISOString().slice(0, 10);
    try {
      if (format === 'csv') {
        await exportFile(`mathtouch-respuestas-${stamp}.csv`, toCsv(answers), 'text/csv');
      } else {
        const payload = {
          exportedAt: new Date().toISOString(),
          appVersion: APP_VERSION,
          device: deviceInfo(),
          benchmark: Array.isArray(bench) ? bench : undefined,
          answers,
        };
        await exportFile(`mathtouch-telemetria-${stamp}.json`, JSON.stringify(payload, null, 2), 'application/json');
      }
      setNote(`Exportadas ${answers.length} respuestas.`);
    } catch {
      setNote('No se pudo exportar el archivo.');
    }
  }

  return (
    <div class="screen board">
      <h1>Ajustes</h1>

      <div class="card">
        <div class="list">
          <div>
            <Icon name="volume" />
            <strong class="grow">Sonidos</strong>
            <Switch on={settings.sound} onChange={(sound) => updateSettings({ sound })} label="Sonidos" />
          </div>
          <div>
            <Icon name="phone" />
            <strong class="grow">Vibración</strong>
            <Switch on={settings.haptics} onChange={(haptics) => updateSettings({ haptics })} label="Vibración" />
          </div>
          <div class="wrap">
            <Icon name="hand" />
            <span class="grow">
              <strong style="display:block">Velocidad del modo Manos</strong>
              <span class="muted small">
                Mantén los dedos quietos {(HAND_HOLD_MS[settings.handSpeed] / 1000).toLocaleString('es')} s para responder
              </span>
            </span>
            <div class="segmented" role="radiogroup" aria-label="Velocidad del modo Manos">
              {HAND_SPEEDS.map((s) => (
                <button key={s.id} role="radio" aria-checked={settings.handSpeed === s.id} onClick={() => updateSettings({ handSpeed: s.id })}>
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          <button onClick={onProfiles}>
            <Icon name="users" />
            <strong class="grow">Jugadores</strong>
            <Icon name="right" />
          </button>
          <div>
            <Icon name="flask" />
            <span class="grow">
              <strong style="display:block">Modo investigador</strong>
              <span class="muted small">Modelos de IA, mediciones y exportación de datos</span>
            </span>
            <Switch on={settings.researcher} onChange={(researcher) => updateSettings({ researcher })} label="Modo investigador" />
          </div>
        </div>
      </div>

      {settings.researcher && (
        <>
          <div class="card stack">
            <h2>Modelo de adaptación</h2>
            <p class="muted small">Decide cuándo subir o bajar la dificultad. Todos se ejecutan en el dispositivo.</p>
            <div class="stack" role="radiogroup">
              {ADAPTERS.map((id) => (
                <button key={id} class="radio" role="radio" aria-checked={settings.adapter === id} onClick={() => updateSettings({ adapter: id })}>
                  <strong>{ADAPTER_INFO[id].name}</strong>
                  <span class="muted small">{ADAPTER_INFO[id].description}</span>
                </button>
              ))}
            </div>
          </div>

          <div class="card stack">
            <h2>Comparar modelos</h2>
            <p class="muted small">
              Qué haría cada modelo ahora mismo con las últimas {profile.history.length} respuestas de {profile.name}.
            </p>
            <button
              class="btn plain"
              onClick={async () => {
                const args = [profile.history, profile.level, guessRate(settings.mode)] as const;
                await engine.compareAll(...args); // la primera llamada carga los modelos
                setCompare(await engine.compareAll(...args));
              }}
            >
              Comparar
            </button>
            {compare && (
              <>
                <table class="table">
                  <thead>
                    <tr>
                      <th>Modelo</th>
                      <th>Decisión</th>
                      <th class="num">Confianza</th>
                      <th class="num">ms</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compare.map((d) => (
                      <tr key={d.model}>
                        <td>{ADAPTER_INFO[d.model].name}</td>
                        <td class={d.action > 0 ? 'up' : d.action < 0 ? 'down' : ''}>
                          {ACTION_TEXT[d.action]}
                          {d.guarded ? ' (en espera)' : ''}
                          {d.fallback ? ' (no cargó)' : ''}
                        </td>
                        <td class="num">{d.probs ? `${Math.round(d.confidence * 100)} %` : '—'}</td>
                        <td class="num">{d.latencyMs.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p class="muted small">
                  Variables de entrada:{' '}
                  {Array.from(extractFeatures(profile.history, profile.level, guessRate(settings.mode)))
                    .map((v) => Number(v.toFixed(2)))
                    .join(' · ')}
                </p>
              </>
            )}
          </div>

          <div class="card stack">
            <h2>Rendimiento en este dispositivo</h2>
            <p class="muted small">Tiempo medio de inferencia de cada modelo. Se incluye en la exportación JSON.</p>
            <button
              class="btn plain"
              disabled={bench === 'running'}
              onClick={() => {
                setBench('running');
                runBenchmark(profile).then(setBench, () => setBench(null));
              }}
            >
              {bench === 'running' ? 'Midiendo…' : 'Medir'}
            </button>
            {Array.isArray(bench) && (
              <table class="table">
                <thead>
                  <tr>
                    <th>Modelo</th>
                    <th class="num">ms</th>
                  </tr>
                </thead>
                <tbody>
                  {bench.map((b) => (
                    <tr key={b.name}>
                      <td>{b.name}</td>
                      <td class="num">{b.ms.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div class="card stack">
            <h2>Datos del estudio</h2>
            <p class="muted small">
              {logged} respuestas registradas en este dispositivo, con tiempos, modo de entrada y la decisión del modelo. No salen del
              dispositivo si no las exportas.
            </p>
            <div class="row">
              <button class="btn plain grow" onClick={() => void exportData('json')}>
                <Icon name="share" /> JSON
              </button>
              <button class="btn plain grow" onClick={() => void exportData('csv')}>
                <Icon name="share" /> CSV
              </button>
            </div>
            {note && <p class="small">{note}</p>}
            <button class="btn plain" onClick={() => setConfirm('telemetry')}>
              Borrar respuestas registradas
            </button>
          </div>
        </>
      )}

      <div class="card stack">
        <h2>Acerca de</h2>
        <p class="muted small">
          MathTouch AI {APP_VERSION}. Toda la inteligencia artificial se ejecuta en este dispositivo: funciona sin internet y no envía
          datos a ningún servidor.
        </p>
        <button class="btn plain" onClick={() => setConfirm('all')}>
          Borrar todos los datos
        </button>
      </div>

      {confirm && (
        <Dialog onClose={() => setConfirm(null)}>
          <h2>{confirm === 'all' ? '¿Borrar todos los datos?' : '¿Borrar las respuestas registradas?'}</h2>
          <p class="muted">
            {confirm === 'all'
              ? 'Se borrarán todos los jugadores, su progreso y las respuestas registradas. No se puede deshacer.'
              : 'Se borrará el registro detallado para el estudio. El progreso de los jugadores se conserva.'}
          </p>
          <button
            class="btn bad wide"
            onClick={async () => {
              await clearAnswers();
              if (confirm === 'all') resetAll();
              setConfirm(null);
              setNote('');
            }}
          >
            Borrar
          </button>
          <button class="btn plain wide" onClick={() => setConfirm(null)}>
            Cancelar
          </button>
        </Dialog>
      )}
    </div>
  );
}
