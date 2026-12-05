// Reconocimiento de voz: en Android usa el reconocedor del sistema a través
// de un componente nativo propio; en el navegador, la Web Speech API si existe.
import { Capacitor, registerPlugin } from '@capacitor/core';

export type SpeechProblem = 'unsupported' | 'denied' | 'no-match' | 'network' | 'error';

export class SpeechError extends Error {
  constructor(public problem: SpeechProblem, message?: string) {
    super(message ?? problem);
  }
}

export interface SpeechEngine {
  readonly kind: 'android' | 'web';
  /** Escucha una frase y devuelve las alternativas, de más a menos probable. */
  listen(): Promise<string[]>;
  stop(): Promise<void>;
}

/** El español del dispositivo si lo hay (es-PE, es-MX…); si no, es-ES. */
const LANGUAGE = typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('es') ? navigator.language : 'es-ES';

/** Componente nativo propio (android/app/.../VoicePlugin.java). */
interface VoicePlugin {
  available(): Promise<{ available: boolean }>;
  /** Pide el permiso si hace falta, escucha una frase y devuelve las alternativas. */
  listen(options: { language: string; maxResults: number }): Promise<{ matches: string[] }>;
  cancel(): Promise<void>;
}

const Voice = registerPlugin<VoicePlugin>('Voice');

async function androidEngine(): Promise<SpeechEngine | null> {
  const { available } = await Voice.available().catch(() => ({ available: false }));
  if (!available) return null;
  return {
    kind: 'android',
    async listen() {
      try {
        const { matches } = await Voice.listen({ language: LANGUAGE, maxResults: 5 });
        if (!matches?.length) throw new SpeechError('no-match');
        return matches;
      } catch (err) {
        if (err instanceof SpeechError) throw err;
        const code = (err as { code?: string })?.code;
        if (code === 'denied') throw new SpeechError('denied');
        if (code === 'network') throw new SpeechError('network');
        if (code === 'no-match' || code === 'cancelled') throw new SpeechError('no-match');
        throw new SpeechError('error', String((err as Error)?.message ?? err));
      }
    },
    async stop() {
      await Voice.cancel().catch(() => undefined);
    },
  };
}

interface WebRecognition extends EventTarget {
  lang: string;
  maxAlternatives: number;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

function webEngine(): SpeechEngine | null {
  const w = window as unknown as Record<string, unknown>;
  const Ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => WebRecognition) | undefined;
  if (!Ctor) return null;
  let active: WebRecognition | null = null;
  return {
    kind: 'web',
    listen() {
      return new Promise<string[]>((resolve, reject) => {
        const rec = new Ctor();
        active = rec;
        rec.lang = LANGUAGE;
        rec.maxAlternatives = 5;
        rec.interimResults = false;
        let settled = false;
        rec.onresult = (e) => {
          settled = true;
          resolve(Array.from(e.results[0]).map((alt) => alt.transcript));
        };
        rec.onerror = (e) => {
          settled = true;
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') reject(new SpeechError('denied'));
          else if (e.error === 'no-speech' || e.error === 'aborted') reject(new SpeechError('no-match'));
          else if (e.error === 'network') reject(new SpeechError('network'));
          else reject(new SpeechError('error', e.error));
        };
        rec.onend = () => {
          active = null;
          if (!settled) reject(new SpeechError('no-match'));
        };
        rec.start();
      });
    },
    async stop() {
      active?.abort();
    },
  };
}

let cached: Promise<SpeechEngine | null> | undefined;

/** Devuelve el motor de voz disponible en este dispositivo, o null si no hay. */
export function getSpeechEngine(): Promise<SpeechEngine | null> {
  cached ??= Capacitor.isNativePlatform() ? androidEngine().catch(() => null) : Promise.resolve(webEngine());
  return cached;
}
