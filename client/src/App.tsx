import { useCallback, useEffect, useState } from 'react';
import './App.css';
import { useSettings } from './hooks/useSettings';
import { ReviewGames } from './components/ReviewGames';
import { PlayBot } from './components/PlayBot';
import { BotVsBot } from './components/BotVsBot';
import { AnalysisEmptyState, AnalysisPage } from './components/AnalysisPage';
import { SettingsModal } from './components/SettingsModal';
import { BishopIcon, BotsModeIcon, GearIcon, PlayModeIcon, ReviewModeIcon } from './components/Icons';
import { ANALYSIS_DEPTHS, ANALYSIS_SESSION_KEY, type AnalysisDepth, type AnalysisSession } from './types/chess';

type Mode = 'review' | 'play' | 'bots';

const MODES: { id: Mode; label: string; path: string }[] = [
  { id: 'review', label: 'Review Games', path: '/' },
  { id: 'play', label: 'Play vs Bot', path: '/play' },
  { id: 'bots', label: 'Bot vs Bot', path: '/bots' },
];

const APP_TITLE = 'Chess Review — Free Game Analysis';
const ANALYSIS_TITLE = 'Game Analysis — Chess Review';

function ModeTabIcon({ mode }: { mode: Mode }) {
  if (mode === 'review') return <ReviewModeIcon />;
  if (mode === 'play') return <PlayModeIcon />;
  return <BotsModeIcon />;
}

function readPath(): string {
  const p = window.location.pathname.replace(/\/+$/, '');
  return p === '' ? '/' : p;
}

function routeMode(path: string): Mode {
  if (path === '/play') return 'play';
  if (path === '/bots') return 'bots';
  return 'review';
}

function loadStoredSession(): AnalysisSession | null {
  try {
    // Persist the active analysis session across refreshes and browser restarts.
    const raw = localStorage.getItem(ANALYSIS_SESSION_KEY) ?? sessionStorage.getItem(ANALYSIS_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AnalysisSession>;
    if (!parsed || typeof parsed.pgn !== 'string' || typeof parsed.gameUrl !== 'string') return null;
    if (!parsed.white?.username || !parsed.black?.username) return null;
    const storedDepth = parsed.analysisDepth;
    const analysisDepth: AnalysisDepth | undefined =
      storedDepth && storedDepth in ANALYSIS_DEPTHS ? storedDepth : undefined;
    return {
      gameUrl: parsed.gameUrl,
      pgn: parsed.pgn,
      white: { username: parsed.white.username, rating: parsed.white.rating ?? 0 },
      black: { username: parsed.black.username, rating: parsed.black.rating ?? 0 },
      playerColor: parsed.playerColor === 'black' ? 'black' : 'white',
      analysisDepth,
      timeClass: parsed.timeClass,
      timeControl: parsed.timeControl,
      endTime: parsed.endTime,
      eco: parsed.eco,
      ecoUrl: parsed.ecoUrl,
    };
  } catch {
    return null;
  }
}

export default function App() {
  const [path, setPath] = useState<string>(readPath);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [analysisSession, setAnalysisSession] = useState<AnalysisSession | null>(loadStoredSession);
  const { settings, update, reset } = useSettings();

  // Lightweight History API routing (Vite serves index.html for every route).
  useEffect(() => {
    const onPopState = () => setPath(readPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string) => {
    if (readPath() !== to) window.history.pushState({}, '', to);
    setPath(to);
    window.scrollTo({ top: 0 });
  }, []);

  const onAnalysis = path === '/analysis';
  const mode: Mode = onAnalysis ? 'review' : routeMode(path);

  useEffect(() => {
    document.title = onAnalysis ? ANALYSIS_TITLE : APP_TITLE;
  }, [onAnalysis]);

  const openAnalysis = useCallback(
    (session: AnalysisSession) => {
      try {
        localStorage.setItem(ANALYSIS_SESSION_KEY, JSON.stringify(session));
        sessionStorage.removeItem(ANALYSIS_SESSION_KEY);
      } catch {
        /* storage unavailable — state still carries the session */
      }
      setAnalysisSession(session);
      navigate('/analysis');
    },
    [navigate],
  );

  const goHome = useCallback(() => navigate('/'), [navigate]);

  /** Leave the saved analysis and return to game selection for a new game. */
  const analyzeAnotherGame = useCallback(() => {
    try {
      localStorage.removeItem(ANALYSIS_SESSION_KEY);
      sessionStorage.removeItem(ANALYSIS_SESSION_KEY);
    } catch {
      /* storage unavailable */
    }
    setAnalysisSession(null);
    navigate('/');
  }, [navigate]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <div
            className="brand"
            onClick={goHome}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                goHome();
              }
            }}
            role="button"
            tabIndex={0}
            aria-label="Chess Review home"
            title="Chess Review — home"
          >
            <span className="brand-icon" aria-hidden="true">
              <BishopIcon />
            </span>
            <span className="brand-name">Chess<span className="brand-accent">Review</span></span>
          </div>

          <nav className="mode-nav" aria-label="Mode">
            {MODES.map((m) => {
              const active = !onAnalysis && mode === m.id;
              return (
                <button
                  key={m.id}
                  className={`mode-tab ${active ? 'active' : ''}`}
                  onClick={() => navigate(m.path)}
                  aria-label={m.label}
                  title={m.label}
                  aria-current={active ? 'page' : undefined}
                >
                  <span className="mode-tab-icon" aria-hidden="true">
                    <ModeTabIcon mode={m.id} />
                  </span>
                  <span className="mode-tab-label">{m.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="topbar-actions">
            <button
              type="button"
              className="settings-btn"
              onClick={() => setSettingsOpen(true)}
              title="Settings"
              aria-label="Open settings"
            >
              <span className="settings-btn-icon" aria-hidden="true">
                <GearIcon />
              </span>
              <span className="settings-btn-text">Settings</span>
            </button>
          </div>
        </div>
      </header>

      <main className="main">
        {/* Review stays mounted while the analysis page is open so game selection is kept. */}
        {mode === 'review' && (
          <div className="review-route" hidden={onAnalysis}>
            <ReviewGames settings={settings} active={!onAnalysis} onAnalyzeGame={openAnalysis} />
          </div>
        )}
        {onAnalysis &&
          (analysisSession ? (
            <AnalysisPage
              key={`${analysisSession.gameUrl}|${analysisSession.pgn.length}`}
              session={analysisSession}
              settings={settings}
              onBack={goHome}
              onAnalyzeAnother={analyzeAnotherGame}
            />
          ) : (
            <AnalysisEmptyState onBack={goHome} />
          ))}
        {mode === 'play' && <PlayBot settings={settings} />}
        {mode === 'bots' && <BotVsBot settings={settings} />}
      </main>

      <footer className="footer">
        <span>Powered by <strong>Stockfish 19</strong> (runs in your browser)</span>
        <span className="footer-dot">|</span>
        <span>Game data from <strong>chess.com</strong> public API</span>
      </footer>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={update}
          onReset={reset}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
