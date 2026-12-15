import { useEffect, type CSSProperties, type MouseEvent, type ReactNode } from 'react';

export const PLAYBACK_SPEEDS = [
  { value: 2000, label: '0.5x' },
  { value: 1000, label: '1x' },
  { value: 500, label: '2x' },
  { value: 250, label: '4x' },
] as const;

interface PlaybackControlsProps {
  /** Current ply index (0 = starting position). */
  ply: number;
  /** Total number of plies (half-moves) in the game. */
  totalPlies: number;
  isPlaying: boolean;
  speed: number;
  currentMoveLabel: string;
  onSeek: (ply: number) => void;
  onTogglePlay: () => void;
  onSpeedChange: (speed: number) => void;
}

function PlayerIcon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

const iconFirst = (
  <PlayerIcon>
    <rect x="5" y="5" width="2.6" height="14" rx="0.9" />
    <path d="M19 5.9v12.2L9 12l10-6.1Z" />
  </PlayerIcon>
);

const iconPrevious = (
  <PlayerIcon>
    <path d="M17.5 5.6v12.8L7 12l10.5-6.4Z" />
  </PlayerIcon>
);

const iconNext = (
  <PlayerIcon>
    <path d="M6.5 5.6v12.8L17 12 6.5 5.6Z" />
  </PlayerIcon>
);

const iconLast = (
  <PlayerIcon>
    <rect x="16.4" y="5" width="2.6" height="14" rx="0.9" />
    <path d="M5 5.9v12.2L15 12 5 5.9Z" />
  </PlayerIcon>
);

const iconPlay = (
  <PlayerIcon>
    <path d="M8 5.2v13.6a.7.7 0 0 0 1.07.6l11-6.8a.7.7 0 0 0 0-1.2l-11-6.8A.7.7 0 0 0 8 5.2Z" />
  </PlayerIcon>
);

const iconPause = (
  <PlayerIcon>
    <rect x="6.5" y="5" width="4" height="14" rx="1" />
    <rect x="13.5" y="5" width="4" height="14" rx="1" />
  </PlayerIcon>
);

/**
 * Media-player style move navigator: now-playing line, scrubber, transport
 * buttons, playback speed, and keyboard shortcuts (arrows, Home/End, Space).
 */
export function PlaybackControls({
  ply,
  totalPlies,
  isPlaying,
  speed,
  currentMoveLabel,
  onSeek,
  onTogglePlay,
  onSpeedChange,
}: PlaybackControlsProps) {
  const hasMoves = totalPlies > 0;
  const atStart = ply <= 0;
  const atEnd = ply >= totalPlies;
  const progress = totalPlies > 0 ? Math.max(0, Math.min(100, (ply / totalPlies) * 100)) : 0;

  // Keyboard shortcuts: Left/Right step, Home/End jump, Space toggles autoplay.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      let onButton = false;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
        onButton = tag === 'BUTTON' || tag === 'A' || target.getAttribute('role') === 'button';
      }
      // Don't hijack keys while the settings dialog is open.
      if (document.querySelector('.modal-backdrop')) return;

      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          onSeek(ply - 1);
          break;
        case 'ArrowRight':
          event.preventDefault();
          onSeek(ply + 1);
          break;
        case 'Home':
          event.preventDefault();
          onSeek(0);
          break;
        case 'End':
          event.preventDefault();
          onSeek(totalPlies);
          break;
        case ' ':
        case 'Spacebar':
          // Let a keyboard-focused button/link activate itself natively with Space.
          if (onButton) return;
          if (!event.repeat) {
            event.preventDefault();
            onTogglePlay();
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSeek, onTogglePlay, ply, totalPlies]);

  const sliderStyle = { '--progress': `${progress}%` } as CSSProperties;

  // Mouse clicks shouldn't leave focus on a transport button, otherwise the next
  // Space press would re-trigger that button instead of toggling autoplay.
  // Keyboard activation (event.detail === 0) keeps focus where it is.
  const press =
    (action: () => void) =>
    (event: MouseEvent<HTMLButtonElement>) => {
      action();
      if (event.detail > 0) event.currentTarget.blur();
    };

  return (
    <div className="playback-bar" role="group" aria-label="Move playback">
      <div className="player-top">
        <div className={`player-now ${isPlaying ? 'is-playing' : ''}`}>
          <span className="player-now-dot" aria-hidden="true" />
          <span className="player-now-label">{isPlaying ? 'Playing' : 'Now'}</span>
          <span className="player-now-move" title={currentMoveLabel}>{currentMoveLabel}</span>
        </div>
        <div className="player-counter" aria-label={`Move ${ply} of ${totalPlies}`}>
          <span className="player-counter-label">Move</span>
          <strong>{ply}</strong>
          <span className="player-counter-sep">/</span>
          {totalPlies}
        </div>
      </div>

      <div className="player-scrub">
        <span className="player-edge" aria-hidden="true">Start</span>
        <input
          type="range"
          className="player-range"
          min={0}
          max={Math.max(0, totalPlies)}
          step={1}
          value={Math.min(ply, Math.max(0, totalPlies))}
          style={sliderStyle}
          onChange={(event) => onSeek(Number(event.target.value))}
          disabled={!hasMoves}
          aria-label="Move position"
          aria-valuetext={`Move ${ply} of ${totalPlies}`}
        />
        <span className="player-edge" aria-hidden="true">End</span>
      </div>

      <div className="player-transport">
        <div className="player-hints" aria-hidden="true">
          <kbd>&larr;</kbd>
          <kbd>&rarr;</kbd>
          <span className="player-hints-text">step</span>
          <kbd>Space</kbd>
          <span className="player-hints-text">play</span>
        </div>

        <div className="player-buttons">
          <button
            type="button"
            className="player-btn"
            onClick={press(() => onSeek(0))}
            disabled={!hasMoves || atStart}
            title="First move (Home)"
            aria-label="First move"
          >
            {iconFirst}
          </button>
          <button
            type="button"
            className="player-btn"
            onClick={press(() => onSeek(ply - 1))}
            disabled={!hasMoves || atStart}
            title="Previous move (Left arrow)"
            aria-label="Previous move"
          >
            {iconPrevious}
          </button>
          <button
            type="button"
            className={`player-btn player-btn-play ${isPlaying ? 'is-playing' : ''}`}
            onClick={press(onTogglePlay)}
            disabled={!hasMoves}
            title={isPlaying ? 'Pause autoplay (Space)' : atEnd ? 'Replay from the start (Space)' : 'Play moves automatically (Space)'}
            aria-label={isPlaying ? 'Pause autoplay' : 'Play moves automatically'}
          >
            {isPlaying ? iconPause : iconPlay}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            className="player-btn"
            onClick={press(() => onSeek(ply + 1))}
            disabled={!hasMoves || atEnd}
            title="Next move (Right arrow)"
            aria-label="Next move"
          >
            {iconNext}
          </button>
          <button
            type="button"
            className="player-btn"
            onClick={press(() => onSeek(totalPlies))}
            disabled={!hasMoves || atEnd}
            title="Last move (End)"
            aria-label="Last move"
          >
            {iconLast}
          </button>
        </div>

        <label className="player-speed">
          <span className="player-speed-label">Speed</span>
          <select
            value={speed}
            onChange={(event) => onSpeedChange(Number(event.target.value))}
            aria-label="Autoplay speed"
          >
            {PLAYBACK_SPEEDS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

export default PlaybackControls;
