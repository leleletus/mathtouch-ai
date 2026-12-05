import type { FunctionComponent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { fx } from '../../app/feedback';
import { engine } from '../../app/services';
import { generateExercise, isCorrect } from '../../core/exercises';
import { newBadges, type Badge } from '../../core/badges';
import { DAILY_GOAL, ROUND_LENGTH, dayIndex, nextDailyStreak, pointsFor, rtRatio, starsFor } from '../../core/scoring';
import {
  LEVEL_NAMES,
  guessRate,
  type AdaptAnswer,
  type AdapterId,
  type AnswerValue,
  type Decision,
  type Exercise,
  type InputMode,
  type Level,
} from '../../core/types';
import { HISTORY_LIMIT, ROUNDS_LIMIT, bump, getState, updateProfile, type Profile, type RoundSummary } from '../../data/store';
import { APP_VERSION, logAnswer } from '../../data/telemetry';
import { Confetti, Dialog } from '../components/common';
import { Icon } from '../components/Icon';
import { Numi, type NumiMood } from '../components/Numi';
import { ButtonsInput } from '../inputs/ButtonsInput';
import { CameraInput } from '../inputs/CameraInput';
import { DrawInput } from '../inputs/DrawInput';
import { VoiceInput } from '../inputs/VoiceInput';
import type { InputProps, RecogMeta } from '../inputs/types';

const INPUTS: Record<InputMode, FunctionComponent<InputProps>> = {
  buttons: ButtonsInput,
  draw: DrawInput,
  camera: CameraInput,
  voice: VoiceInput,
};

const PRAISE = ['¡Muy bien!', '¡Correcto!', '¡Genial!', '¡Excelente!', '¡Así se hace!', '¡Lo lograste!', '¡Eres un crack!', '¡Súper!'];
const CHEER_UP = ['¡Casi!', '¡Uy, por poquito!', '¡Tú puedes!', '¡Sigue intentando!'];
const COMBO_PRAISE: Record<number, string> = { 3: '¡3 seguidas!', 5: '¡5 seguidas!', 7: '¡Imparable!', 10: '¡10 seguidas!' };

/** Lo que se celebra al terminar una ronda, además de las estrellas. */
export type Celebration =
  | { type: 'streak'; days: number; playedDays: number[] }
  | { type: 'goal' }
  | { type: 'badge'; badge: Badge };

/** Tiempo máximo que cuenta una respuesta (por si el niño se distrae). */
const MAX_SECONDS = 120;

interface Feedback {
  correct: boolean;
  given: AnswerValue | null;
  points: number;
  title: string;
  decision: Decision | null;
}

interface Props {
  profile: Profile;
  mode: InputMode;
  adapter: AdapterId;
  onFinish: (summary: RoundSummary, celebrations: Celebration[]) => void;
  onExit: () => void;
  /** Sube cuando el sistema pide salir (botón atrás de Android). */
  exitRequests: number;
}

export function Play({ profile, mode: chosenMode, adapter, onFinish, onExit, exitRequests }: Props) {
  const [mode, setMode] = useState<InputMode>(chosenMode);
  const [level, setLevel] = useState<Level>(profile.level);
  const [index, setIndex] = useState(0);
  const [exercise, setExercise] = useState<Exercise>(() => generateExercise({ level: profile.level, mode: chosenMode }));
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [hint, setHint] = useState(false);
  const [paused, setPaused] = useState(false);
  const [combo, setCombo] = useState(0);
  const [points, setPoints] = useState(0);
  const [confetti, setConfetti] = useState(0);
  const [burst, setBurst] = useState(0);
  const [banner, setBanner] = useState<{ id: number; text: string } | null>(null);
  const [levelUp, setLevelUp] = useState<Level | null>(null);

  const run = useRef({
    sessionId: `s-${Date.now().toString(36)}`,
    startedAt: performance.now(),
    pausedAt: 0,
    pausedTotal: 0,
    history: profile.history.slice(),
    recent: [exercise.prompt],
    correct: 0,
    points: 0,
    autoNext: false,
    bestCombo: 0,
    seconds: 0,
    hintUsed: false,
    answering: true,
    pending: Promise.resolve() as Promise<void>,
    nextLevel: profile.level as Level,
    timer: 0,
    finished: false,
    celebratedLevel: profile.level as Level,
  }).current;

  useEffect(() => {
    engine.preload(adapter);
    return () => clearTimeout(run.timer);
  }, []);

  // Pausa: detiene el reloj y suelta cámara y micrófono.
  function pause(on: boolean): void {
    if (on === paused) return;
    if (on) {
      run.pausedAt = performance.now();
      clearTimeout(run.timer);
    } else {
      run.pausedTotal += performance.now() - run.pausedAt;
      // Si la pausa cortó el avance automático tras un acierto, se retoma.
      if (run.autoNext) run.timer = window.setTimeout(() => void next(), 400);
    }
    setPaused(on);
  }

  useEffect(() => {
    const onHide = () => document.hidden && run.answering && pause(true);
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  });

  useEffect(() => {
    if (exitRequests > 0) pause(true);
  }, [exitRequests]);

  // En pantallas muy bajas el resultado puede quedar fuera de la vista: se acerca.
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (feedback) sheetRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [feedback !== null]);

  // Teclado (laptop): Enter continúa tras un fallo, Escape pausa o reanuda.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && levelUp) {
        setLevelUp(null);
        void next();
      } else if (e.key === 'Escape') pause(!paused);
      else if (e.key === 'Enter' && feedback && !feedback.correct && !paused) {
        e.preventDefault();
        void next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function answer(given: AnswerValue | null, meta: RecogMeta = {}): void {
    if (!run.answering || paused) return;
    run.answering = false;
    clearTimeout(run.timer);

    const seconds = Math.max(0.2, Math.min(MAX_SECONDS, (performance.now() - run.startedAt - run.pausedTotal) / 1000));
    const correct = isCorrect(exercise, given);
    const ratio = rtRatio(seconds, exercise.level, exercise.kind, mode);
    const newCombo = correct ? combo + 1 : 0;
    const earned = correct ? pointsFor(exercise.level, ratio, newCombo, run.hintUsed) : 0;
    const entry: AdaptAnswer = { correct, rtRatio: ratio, level: exercise.level };
    run.history = [...run.history, entry].slice(-HISTORY_LIMIT);
    run.correct += correct ? 1 : 0;
    run.bestCombo = Math.max(run.bestCombo, newCombo);
    run.seconds += seconds;
    run.points += earned;
    run.autoNext = correct;

    setCombo(newCombo);
    setPoints((p) => p + earned);
    setFeedback({
      correct,
      given,
      points: earned,
      title: (correct ? PRAISE : CHEER_UP)[Math.floor(Math.random() * (correct ? PRAISE : CHEER_UP).length)],
      decision: null,
    });
    if (correct) fx.correct(newCombo);
    else fx.wrong();
    if (correct) setBurst((n) => n + 1);
    if (correct && COMBO_PRAISE[newCombo]) {
      setBanner({ id: Date.now(), text: COMBO_PRAISE[newCombo] });
      fx.combo(newCombo);
      if (newCombo >= 5) setConfetti((n) => n + 1);
    }

    const history = run.history;
    const usedHint = run.hintUsed;
    const position = index;
    run.pending = engine
      .decide(adapter, history, exercise.level, guessRate(mode))
      .then((decision) => {
        run.nextLevel = decision.newLevel;
        setFeedback((f) => (f ? { ...f, decision } : f));

        const now = Date.now();
        updateProfile(profile.id, (p) => ({
          ...p,
          level: decision.newLevel,
          points: p.points + earned,
          answers: p.answers + 1,
          correct: p.correct + (correct ? 1 : 0),
          bestCombo: Math.max(p.bestCombo, newCombo),
          byKind: { ...p.byKind, [exercise.kind]: bump(p.byKind[exercise.kind], correct) },
          byMode: { ...p.byMode, [mode]: bump(p.byMode[mode], correct) },
          history,
        }));
        void logAnswer({
          ts: now,
          profileId: profile.id,
          sessionId: run.sessionId,
          index: position,
          exerciseId: exercise.id,
          kind: exercise.kind,
          level: exercise.level,
          prompt: exercise.prompt,
          expected: exercise.answer,
          given,
          correct,
          rtMs: Math.round(seconds * 1000),
          rtRatio: Number(ratio.toFixed(3)),
          inputMode: mode,
          hintUsed: usedHint,
          recogMs: meta.ms === undefined ? undefined : Number(meta.ms.toFixed(1)),
          recogConfidence: meta.confidence === undefined ? undefined : Number(meta.confidence.toFixed(3)),
          recogRetries: meta.retries,
          recogHoldMs: meta.holdMs,
          adapter,
          adapterAction: decision.action,
          adapterProbs: decision.probs?.map((v) => Number(v.toFixed(4))),
          adapterMs: Number(decision.latencyMs.toFixed(2)),
          adapterGuarded: decision.guarded,
          adapterFallback: Boolean(decision.fallback),
          newLevel: decision.newLevel,
          appVersion: APP_VERSION,
        });
      })
      .catch(() => undefined);

    // Tras un acierto se avanza solo; tras un fallo el niño lee la respuesta y toca Continuar.
    if (correct) run.timer = window.setTimeout(() => void next(), COMBO_PRAISE[newCombo] ? 1700 : 1300);
  }

  async function next(): Promise<void> {
    if (run.answering || run.finished) return;
    clearTimeout(run.timer);
    await run.pending;
    if (run.answering || run.finished) return;

    // Subir de nivel se celebra a pantalla completa antes de seguir.
    if (run.nextLevel > run.celebratedLevel) {
      run.celebratedLevel = run.nextLevel;
      fx.levelUp();
      setLevelUp(run.nextLevel);
      return;
    }
    run.celebratedLevel = run.nextLevel;

    if (index + 1 >= ROUND_LENGTH) {
      run.finished = true;
      const now = new Date();
      const day = dayIndex(now);
      const stars = starsFor(run.correct, ROUND_LENGTH);
      const summary: RoundSummary = {
        ts: now.getTime(),
        mode,
        total: ROUND_LENGTH,
        correct: run.correct,
        points: run.points,
        stars,
        level: run.nextLevel,
        bestCombo: run.bestCombo,
        avgSeconds: Number((run.seconds / ROUND_LENGTH).toFixed(1)),
      };
      const before = getState().profiles.find((p) => p.id === profile.id) ?? profile;
      const roundsToday = before.today.day === day ? before.today.rounds : 0;
      updateProfile(profile.id, (p) => ({
        ...p,
        stars: p.stars + stars,
        rounds: [...p.rounds, summary].slice(-ROUNDS_LIMIT),
        roundsPlayed: p.roundsPlayed + 1,
        today: { day, rounds: roundsToday + 1 },
        playedDays: [...p.playedDays.filter((d) => d !== day), day].slice(-60),
        // La racha diaria avanza al terminar una ronda, no al abrir la app.
        dailyStreak: nextDailyStreak(p.dailyStreak, p.lastPlayed, now),
        lastPlayed: now.getTime(),
      }));

      const after = getState().profiles.find((p) => p.id === profile.id)!;
      const earned = newBadges({ ...after, lastRound: summary }, after.badges);
      if (earned.length) updateProfile(profile.id, (p) => ({ ...p, badges: [...p.badges, ...earned.map((b) => b.id)] }));

      const celebrations: Celebration[] = [];
      if (roundsToday === 0) celebrations.push({ type: 'streak', days: after.dailyStreak, playedDays: after.playedDays });
      if (roundsToday + 1 === DAILY_GOAL) celebrations.push({ type: 'goal' });
      earned.forEach((badge) => celebrations.push({ type: 'badge', badge }));
      onFinish(summary, celebrations);
      return;
    }

    const upcoming = generateExercise({ level: run.nextLevel, mode, avoid: run.recent.slice(-8) });
    run.recent.push(upcoming.prompt);
    run.hintUsed = false;
    run.startedAt = performance.now();
    run.pausedTotal = 0;
    run.answering = true;
    run.autoNext = false;
    setLevel(run.nextLevel);
    setExercise(upcoming);
    setIndex(index + 1);
    setFeedback(null);
    setHint(false);
  }

  /** El modo elegido no se puede usar: el resto de la ronda se responde tocando. */
  function fallback(): void {
    if (mode === 'buttons') return;
    setMode('buttons');
    if (run.answering) {
      const replacement = generateExercise({ level, mode: 'buttons', avoid: run.recent.slice(-8) });
      run.recent.push(replacement.prompt);
      run.startedAt = performance.now();
      run.pausedTotal = 0;
      setExercise(replacement);
    }
  }

  const mood: NumiMood = !feedback ? 'idle' : feedback.correct ? (combo >= 3 ? 'cheer' : 'happy') : 'sad';
  const Input = INPUTS[mode];
  const done = index + (feedback ? 1 : 0);
  const change = feedback?.decision ? feedback.decision.newLevel - exercise.level : 0;
  const promptClass = exercise.layout === 'text' ? 'text' : exercise.prompt.length > 11 ? 'long' : '';

  return (
    <div class="play">
      <div class="row">
        <button class="icon-btn" onClick={() => pause(true)} aria-label="Pausa">
          <Icon name="close" />
        </button>
        <div class="progress" role="progressbar" aria-valuemin={0} aria-valuemax={ROUND_LENGTH} aria-valuenow={done}>
          <i style={{ width: `${(done / ROUND_LENGTH) * 100}%` }} />
        </div>
        <span class="chip sun points">
          <Icon name="star" /> {points}
          {feedback?.correct && (
            <b class="fly" key={index}>
              +{feedback.points}
            </b>
          )}
        </span>
      </div>

      <div class="row between">
        <span class="chip brand">
          Nivel {level} · {LEVEL_NAMES[level]}
        </span>
        {combo >= 2 && (
          <span class="chip flame pulse" key={combo}>
            <Icon name="flame" /> {combo} seguidas
          </span>
        )}
      </div>

      <div class="question">
        {burst > 0 && feedback?.correct && (
          <div class="sparkles" key={burst} aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <i key={i} style={{ '--a': `${i * 36}deg` }} />
            ))}
          </div>
        )}
        <div class="row between">
          <span class="asks">
            <Numi mood={mood} size={58} />
            <span class="bubble">{exercise.title}</span>
          </span>
          <button
            class="icon-btn"
            style="box-shadow:none;background:var(--sun-soft);color:var(--sun-dark)"
            onClick={() => {
              run.hintUsed = true;
              setHint((h) => !h);
            }}
            aria-label="Ver una pista"
            aria-expanded={hint}
          >
            <Icon name="bulb" />
          </button>
        </div>
        <div class={`prompt ${promptClass}`}>{exercise.prompt}</div>
        {hint && (
          <div class="hint">
            <Icon name="bulb" />
            <span>{exercise.hint}</span>
          </div>
        )}
      </div>

      <div class="answer-zone">
        <Input
          exercise={exercise}
          disabled={feedback !== null || paused}
          paused={paused}
          onAnswer={answer}
          onFallback={fallback}
          result={feedback}
        />
      </div>

      {feedback && (
        <div ref={sheetRef} class={`sheet ${feedback.correct ? 'good' : 'bad'}`} aria-live="assertive">
          <div class="row between">
            <h2>{feedback.title}</h2>
            {feedback.correct && <span class="chip sun">+{feedback.points}</span>}
          </div>
          {!feedback.correct && (
            <p class="detail">
              La respuesta es <strong>{exercise.answer}</strong>. {exercise.hint}
            </p>
          )}
          {change !== 0 && (
            <span class="level-note">
              <Icon name={change > 0 ? 'up' : 'down'} class={change > 0 ? 'up' : 'down'} />
              {change > 0
                ? `¡Subes al nivel ${feedback.decision!.newLevel}!`
                : 'Vamos con unos más fáciles para practicar'}
            </span>
          )}
          {!feedback.correct && (
            <button class="btn bad wide" onClick={() => void next()}>
              Continuar
            </button>
          )}
        </div>
      )}

      {confetti > 0 && <Confetti key={confetti} onDone={() => setConfetti(0)} />}

      {banner && (
        <div class="banner" key={banner.id} onAnimationEnd={() => setBanner(null)} aria-hidden="true">
          <Icon name="flame" /> {banner.text}
        </div>
      )}

      {levelUp && (
        <div
          class="overlay celebrate"
          onClick={() => {
            setLevelUp(null);
            void next();
          }}
        >
          <Confetti />
          <div class="dialog">
            <Numi mood="cheer" size={132} />
            <span class="label">¡Subiste de nivel!</span>
            <h1 class="big-number">Nivel {levelUp}</h1>
            <h2>{LEVEL_NAMES[levelUp]}</h2>
            <button class="btn good big">¡Vamos!</button>
          </div>
        </div>
      )}

      {paused && (
        <Dialog>
          <h2>Juego en pausa</h2>
          <p class="muted">Tu avance de esta ronda está guardado.</p>
          <button class="btn good wide" onClick={() => pause(false)}>
            <Icon name="play" /> Seguir jugando
          </button>
          <button class="btn plain wide" onClick={onExit}>
            Salir al inicio
          </button>
        </Dialog>
      )}
    </div>
  );
}
