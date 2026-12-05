import { useEffect, useRef } from 'preact/hooks';
import { isCorrect } from '../../core/exercises';
import { fx } from '../../app/feedback';
import type { InputProps } from './types';

export function ButtonsInput({ exercise, disabled, onAnswer, result }: InputProps) {
  // En laptop se puede responder con el teclado: 1, 2, 3 y 4.
  const live = useRef({ exercise, disabled, onAnswer });
  live.current = { exercise, disabled, onAnswer };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const now = live.current;
      if (now.disabled || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = now.exercise.options[Number(e.key) - 1];
      if (option === undefined) return;
      e.preventDefault();
      fx.tap();
      now.onAnswer(option);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div class={`options ${exercise.options.length === 3 ? 'three' : ''}`}>
      {exercise.options.map((option, i) => {
        let state = '';
        if (result) {
          if (isCorrect(exercise, option)) state = 'right';
          else if (String(option) === String(result.given)) state = 'wrong';
        }
        return (
          <button
            key={`${exercise.id}-${option}`}
            class={`option ${state}`}
            disabled={disabled}
            onClick={() => {
              fx.tap();
              onAnswer(option);
            }}
          >
            <kbd>{i + 1}</kbd>
            {option}
          </button>
        );
      })}
    </div>
  );
}
