import { useEffect, useRef, useState } from 'preact/hooks';
import { MAX_ANSWER } from '../../core/exercises';
import { firstNumber } from '../../core/numbers-es';
import { SpeechError, getSpeechEngine, type SpeechEngine } from '../../ml/speech';
import { Icon } from '../components/Icon';
import type { InputProps } from './types';

type Status = 'checking' | 'idle' | 'listening' | 'unsupported' | 'denied';

const LISTEN_LIMIT_MS = 10_000;

const PROBLEM_TEXT: Record<string, string> = {
  'no-match': 'No te escuché. Toca el micrófono e inténtalo otra vez.',
  network: 'En este dispositivo la voz necesita internet. Conéctate o usa otra forma de responder.',
  error: 'El micrófono falló. Inténtalo otra vez.',
};

export function VoiceInput({ exercise, disabled, paused, onAnswer, onFallback }: InputProps) {
  const engine = useRef<SpeechEngine | null>(null);
  const retries = useRef(0);
  const turn = useRef(0);
  const [status, setStatus] = useState<Status>('checking');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    getSpeechEngine().then((e) => {
      if (!alive) return;
      engine.current = e;
      setStatus(e ? 'idle' : 'unsupported');
    });
    return () => {
      alive = false;
      void engine.current?.stop();
    };
  }, []);

  // Ejercicio nuevo o pausa: se corta la escucha en curso, si la hay. (Solo
  // entonces: avisar al micrófono sin necesidad lo deja ocupado para la siguiente.)
  const listeningNow = useRef(false);
  useEffect(() => {
    turn.current += 1;
    retries.current = 0;
    setMessage('');
    if (listeningNow.current) {
      listeningNow.current = false;
      void engine.current?.stop();
    }
    setStatus((s) => (s === 'listening' ? 'idle' : s));
  }, [exercise.id, paused]);

  /** Deja de escuchar (toque en el micrófono o tiempo agotado). */
  function cancel(text: string): void {
    turn.current += 1;
    retries.current += 1;
    listeningNow.current = false;
    void engine.current?.stop();
    setStatus('idle');
    setMessage(text);
  }

  async function listen(): Promise<void> {
    const e = engine.current;
    if (!e || disabled || status === 'listening') return;
    const mine = ++turn.current;
    listeningNow.current = true;
    setStatus('listening');
    setMessage('');
    const t0 = performance.now();
    // Algunos reconocedores no avisan cuando no oyen nada: se corta a los 10 s.
    const timeout = window.setTimeout(() => {
      if (mine === turn.current) cancel(PROBLEM_TEXT['no-match']);
    }, LISTEN_LIMIT_MS);
    try {
      const heard = await e.listen();
      if (mine !== turn.current) return;
      listeningNow.current = false;
      setStatus('idle');
      const value = firstNumber(heard, MAX_ANSWER.voice);
      if (value === null) {
        retries.current += 1;
        setMessage(`Escuché «${heard[0]}». Di solo el número.`);
        return;
      }
      setMessage(`Escuché: ${value}`);
      onAnswer(value, { ms: performance.now() - t0, retries: retries.current });
    } catch (err) {
      if (mine !== turn.current) return;
      const problem = err instanceof SpeechError ? err.problem : 'error';
      listeningNow.current = false;
      if (problem === 'denied') return setStatus('denied');
      retries.current += 1;
      setStatus('idle');
      setMessage(PROBLEM_TEXT[problem] ?? PROBLEM_TEXT.error);
    } finally {
      clearTimeout(timeout);
    }
  }

  if (status === 'unsupported' || status === 'denied') {
    return (
      <div class="voice">
        <p class="muted">
          {status === 'denied'
            ? 'La app no tiene permiso para usar el micrófono. Actívalo en los ajustes del dispositivo.'
            : 'Este dispositivo no tiene reconocimiento de voz disponible.'}
        </p>
        <button class="btn" onClick={onFallback}>
          Responder tocando
        </button>
      </div>
    );
  }

  const listening = status === 'listening';
  return (
    <div class="voice">
      <button
        class={`mic ${listening ? 'listening' : ''}`}
        onClick={() => (listening ? cancel('') : void listen())}
        disabled={disabled || status === 'checking'}
        aria-label={listening ? 'Dejar de escuchar' : 'Tocar para hablar'}
      >
        <Icon name="mic" />
      </button>
      <div class="heard" aria-live="polite">
        {listening ? 'Te escucho…' : message || 'Toca el micrófono y di tu respuesta'}
      </div>
    </div>
  );
}
