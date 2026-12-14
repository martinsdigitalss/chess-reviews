import { useState } from 'react';
import './App.css';
import { useBoardWidth } from './hooks/useBoardWidth';
import { useSettings } from './hooks/useSettings';
import { ReviewGames } from './components/ReviewGames';
import { PlayBot } from './components/PlayBot';
import { BotVsBot } from './components/BotVsBot';
import { SettingsModal } from './components/SettingsModal';

type Mode = 'review' | 'play' | 'bots';

const MODES: { id: Mode; label: string; icon: string }[] = [
  { id: 'review', label: 'Review games', icon: '📋' },
  { id: 'play', label: 'Play vs bot', icon: '🤖' },
  { id: 'bots', label: 'Bot vs bot', icon: '⚔️' },
];

export default function App() {
  const [mode, setMode] = useState<Mode>('review');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { settings, update, reset } = useSettings();

  // Board width: leave room for eval bar + padding on small screens.
  const boardWidth = useBoardWidth(520, 280, 96);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand" onClick={() => setMode('review')} role="button" tabIndex={0}>
            <span className="brand-icon">♟</span>
            <span className="brand-name">chess<span className="brand-accent">review</span></span>
          </div>

          <nav className="mode-nav" aria-label="Mode">
            {MODES.map((m) => (
              <button
                key={m.id}
                className={`mode-tab ${mode === m.id ? 'active' : ''}`}
                onClick={() => setMode(m.id)}
              >
                <span className="mode-tab-icon">{m.icon}</span>
                <span className="mode-tab-label">{m.label}</span>
              </button>
            ))}
          </nav>

          <div className="topbar-actions">
            <button className="btn btn-ghost settings-btn" onClick={() => setSettingsOpen(true)} title="Settings">
              <span className="gear">⚙</span>
              <span className="settings-btn-text">Settings</span>
            </button>
          </div>
        </div>
      </header>

      <main className="main">
        {mode === 'review' && <ReviewGames settings={settings} boardWidth={boardWidth} />}
        {mode === 'play' && <PlayBot settings={settings} boardWidth={boardWidth} />}
        {mode === 'bots' && <BotVsBot settings={settings} boardWidth={boardWidth} />}
      </main>

      <footer className="footer">
        <span>Powered by <strong>Stockfish 19</strong> (runs in your browser)</span>
        <span className="footer-dot">·</span>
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
