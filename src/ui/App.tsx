import { useEffect, useRef, useState } from 'preact/hooks';
import { fx } from '../app/feedback';
import { activeProfile, useAppState, type RoundSummary } from '../data/store';
import { Icon, type IconName } from './components/Icon';
import { Home } from './screens/Home';
import { Play, type Celebration } from './screens/Play';
import { NewProfile, Profiles } from './screens/Profiles';
import { Progress } from './screens/Progress';
import { Settings } from './screens/Settings';
import { Summary } from './screens/Summary';

type Screen = 'home' | 'progress' | 'settings' | 'profiles' | 'play' | 'summary';

const TABS: { id: Screen; name: string; icon: IconName }[] = [
  { id: 'home', name: 'Inicio', icon: 'home' },
  { id: 'progress', name: 'Progreso', icon: 'chart' },
  { id: 'settings', name: 'Ajustes', icon: 'sliders' },
];

export function App() {
  const state = useAppState();
  const profile = activeProfile(state);
  const [screen, setScreen] = useState<Screen>('home');
  const [summary, setSummary] = useState<RoundSummary | null>(null);
  const [celebrations, setCelebrations] = useState<Celebration[]>([]);
  const [round, setRound] = useState(0);
  const [exitRequests, setExitRequests] = useState(0);
  const [profilesFrom, setProfilesFrom] = useState<Screen>('home');
  // El historial del navegador tiene como mucho dos entradas: [inicio] o
  // [inicio, otra pantalla]. Así el botón "atrás" de Android siempre vuelve al
  // inicio, y en el inicio deja la app en segundo plano.
  const nav = useRef({ deep: false, leaving: false, screen: 'home' as Screen }).current;
  nav.screen = screen;

  function go(next: Screen): void {
    if (next === 'home') {
      if (nav.deep) {
        nav.leaving = true;
        history.back();
      } else {
        setScreen('home');
      }
      return;
    }
    if (nav.deep) history.replaceState({ screen: next }, '');
    else history.pushState({ screen: next }, '');
    nav.deep = true;
    setScreen(next);
  }

  useEffect(() => {
    history.replaceState({ screen: 'home' }, '');
    const onPop = () => {
      if (!nav.leaving && nav.screen === 'play') {
        // En mitad de una ronda, "atrás" abre la pausa en lugar de salir.
        history.pushState({ screen: 'play' }, '');
        setExitRequests((n) => n + 1);
        return;
      }
      nav.leaving = false;
      nav.deep = false;
      setScreen('home');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openProfiles = () => {
    setProfilesFrom(screen);
    go('profiles');
  };

  if (!profile) {
    return (
      <div class="shell">
        <NewProfile first={state.profiles.length === 0} onDone={() => go('home')} />
      </div>
    );
  }

  const tabbed = screen === 'home' || screen === 'progress' || screen === 'settings';

  return (
    <div class={`shell ${tabbed ? 'tabbed' : ''}`}>
      {screen === 'home' && (
        <Home
          profile={profile}
          mode={state.settings.mode}
          onProfiles={openProfiles}
          onPlay={() => {
            fx.unlock();
            setRound((n) => n + 1);
            setExitRequests(0);
            go('play');
          }}
        />
      )}
      {screen === 'progress' && <Progress profile={profile} profiles={state.profiles} />}
      {screen === 'settings' && <Settings settings={state.settings} profile={profile} onProfiles={openProfiles} />}
      {screen === 'profiles' && <Profiles profiles={state.profiles} activeId={profile.id} onDone={() => go(profilesFrom)} />}
      {screen === 'play' && (
        <Play
          key={round}
          profile={profile}
          mode={state.settings.mode}
          adapter={state.settings.adapter}
          exitRequests={exitRequests}
          onExit={() => go('home')}
          onFinish={(s, extras) => {
            setSummary(s);
            setCelebrations(extras);
            go('summary');
          }}
        />
      )}
      {screen === 'summary' && summary && (
        <Summary
          key={summary.ts}
          summary={summary}
          celebrations={celebrations}
          onHome={() => go('home')}
          onAgain={() => {
            setRound((n) => n + 1);
            setExitRequests(0);
            go('play');
          }}
        />
      )}

      {tabbed && (
        <nav class="tabs" aria-label="Secciones">
          <div class="nav-brand">
            <img src="./icon.svg" alt="" />
            <strong>MathTouch AI</strong>
          </div>
          {TABS.map((t) => (
            <button key={t.id} class="tab" aria-current={screen === t.id ? 'page' : undefined} onClick={() => screen !== t.id && go(t.id)}>
              <Icon name={t.icon} />
              {t.name}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
