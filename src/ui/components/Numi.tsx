// Numi, la mascota de MathTouch: acompaña al niño y reacciona a lo que pasa.
// Dibujo propio en SVG; las animaciones están en app.css (.numi).
export type NumiMood = 'idle' | 'happy' | 'sad' | 'cheer';

const INK = '#1f2440';
const EDGE = '#e59a00';

/** `size` va en píxeles de teléfono; en pantallas grandes crece con el resto de la interfaz. */
export function Numi({ mood = 'idle', size = 96, onTap }: { mood?: NumiMood; size?: number; onTap?: () => void }) {
  const glad = mood === 'happy' || mood === 'cheer';
  const armsUp = mood === 'cheer' || mood === 'happy';
  return (
    <svg
      class={`numi ${mood}`}
      style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }}
      viewBox="0 0 120 124"
      role={onTap ? 'button' : 'img'}
      aria-label="Numi, la mascota"
      onClick={onTap}
    >
      <ellipse class="numi-shadow" cx="60" cy="117" rx="28" ry="5" fill="rgb(0 0 0 / 0.13)" />
      <g class="numi-body">
        {/* brazos */}
        <path d={armsUp ? 'M27 68 q-13 -8 -15 -24' : 'M27 76 q-11 5 -13 16'} stroke={EDGE} stroke-width="8" stroke-linecap="round" fill="none" />
        <path d={armsUp ? 'M93 68 q13 -8 15 -24' : 'M93 76 q11 5 13 16'} stroke={EDGE} stroke-width="8" stroke-linecap="round" fill="none" />
        {/* antena */}
        <path d="M60 28 V14" stroke={EDGE} stroke-width="5" stroke-linecap="round" />
        <circle class="numi-bulb" cx="60" cy="11" r="7" fill="#5b5bf0" />
        {/* cuerpo */}
        <rect x="22" y="26" width="76" height="82" rx="37" fill="#ffb800" />
        <ellipse cx="60" cy="84" rx="25" ry="19" fill="#ffd65c" />
        <path d="M53 90 h14 M60 83 v14" stroke={EDGE} stroke-width="4.5" stroke-linecap="round" />
        {/* mejillas */}
        <circle cx="35" cy="70" r="6.5" fill="#ff8fa3" opacity="0.75" />
        <circle cx="85" cy="70" r="6.5" fill="#ff8fa3" opacity="0.75" />
        {/* ojos */}
        {glad ? (
          <g stroke={INK} stroke-width="4.5" stroke-linecap="round" fill="none">
            <path d="M37 58 q9 -11 18 0" />
            <path d="M65 58 q9 -11 18 0" />
          </g>
        ) : (
          <g class="numi-eyes">
            <circle cx="46" cy="55" r="11" fill="#fff" />
            <circle cx="74" cy="55" r="11" fill="#fff" />
            <circle cx={mood === 'sad' ? 46 : 48} cy={mood === 'sad' ? 59 : 56} r="5.5" fill={INK} />
            <circle cx={mood === 'sad' ? 74 : 76} cy={mood === 'sad' ? 59 : 56} r="5.5" fill={INK} />
            {mood === 'sad' && (
              <g stroke={INK} stroke-width="3.5" stroke-linecap="round">
                <path d="M36 43 l14 -4" />
                <path d="M84 43 l-14 -4" />
              </g>
            )}
          </g>
        )}
        {/* boca */}
        {glad ? (
          <>
            <path d="M47 68 q13 18 26 0 z" fill={INK} />
            <ellipse cx="60" cy="76" rx="6" ry="3.5" fill="#ff6b81" />
          </>
        ) : mood === 'sad' ? (
          <path d="M52 75 q8 -6 16 0" stroke={INK} stroke-width="4" stroke-linecap="round" fill="none" />
        ) : (
          <path d="M51 69 q9 8 18 0" stroke={INK} stroke-width="4" stroke-linecap="round" fill="none" />
        )}
      </g>
    </svg>
  );
}
