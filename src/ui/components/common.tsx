import type { ComponentChildren } from 'preact';
import { useEffect, useMemo } from 'preact/hooks';
import type { Level } from '../../core/types';

export function Dialog({ children, onClose }: { children: ComponentChildren; onClose?: () => void }) {
  return (
    <div class="overlay" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div class="dialog" role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button class="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function LevelTrack({ level, plain = false }: { level: Level; plain?: boolean }) {
  return (
    <div class={`level-track ${plain ? 'plain' : ''}`} aria-label={`Nivel ${level} de 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <div key={n} class={`level-step ${n <= level ? 'on' : ''}`} />
      ))}
    </div>
  );
}

const COLORS = ['#5b5bf0', '#ffb800', '#18b26b', '#f0506e', '#18a8e0', '#ea5fae'];

/** Lluvia de confeti hecha con CSS; se retira sola. */
export function Confetti({ onDone }: { onDone?: () => void }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: `${Math.random() * 100}%`,
        background: COLORS[i % COLORS.length],
        animationDuration: `${1.1 + Math.random() * 1.2}s`,
        animationDelay: `${Math.random() * 0.35}s`,
      })),
    [],
  );
  useEffect(() => {
    const t = setTimeout(() => onDone?.(), 2800);
    return () => clearTimeout(t);
  }, []);
  return (
    <div class="confetti" aria-hidden="true">
      {pieces.map((style, i) => (
        <i key={i} style={style} />
      ))}
    </div>
  );
}

export const AVATARS = ['🦊', '🐼', '🦁', '🐸', '🐧', '🦄', '🐯', '🐨', '🐙', '🦉', '🐢', '🚀'];
