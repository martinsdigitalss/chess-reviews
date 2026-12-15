import { useEffect } from 'react';
import { ANALYSIS_DEPTHS, type AnalysisDepth, type AppSettings } from '../types/chess';
import { BOARD_THEMES, PIECE_SETS, pieceImageUrl } from '../constants/pieces';
import { CloseIcon } from './Icons';

interface SettingsModalProps {
  settings: AppSettings;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onReset: () => void;
  onClose: () => void;
}

function PiecePreview({ settings }: { settings: AppSettings }) {
  if (settings.pieceSet === 'default') {
    return <span className="piece-set-default">N Q</span>;
  }
  return (
    <span className="piece-set-preview">
      <img src={pieceImageUrl(settings, 'wN')} alt="white knight" />
      <img src={pieceImageUrl(settings, 'bQ')} alt="black queen" />
    </span>
  );
}

export function SettingsModal({ settings, onChange, onReset, onClose }: SettingsModalProps) {
  // Close on Escape, like any native dialog.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Settings">
        <div className="modal-header">
          <h2>Settings</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close settings" title="Close (Esc)">
            <CloseIcon />
          </button>
        </div>

        <div className="modal-body">
          <section className="settings-section">
            <h3>Board theme</h3>
            <div className="theme-grid">
              {(Object.keys(BOARD_THEMES) as AppSettings['boardTheme'][]).map((themeKey) => {
                const theme = BOARD_THEMES[themeKey];
                const active = settings.boardTheme === themeKey;
                return (
                  <button
                    key={themeKey}
                    className={`theme-swatch ${active ? 'active' : ''}`}
                    onClick={() => onChange('boardTheme', themeKey)}
                  >
                    <span className="theme-swatch-board">
                      <span style={{ background: theme.light }} />
                      <span style={{ background: theme.dark }} />
                      <span style={{ background: theme.dark }} />
                      <span style={{ background: theme.light }} />
                    </span>
                    <span>{theme.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="settings-section">
            <h3>Chess pieces</h3>
            <p className="settings-hint">Pick a piece style. Your choice is saved on this device.</p>
            <div className="piece-grid">
              {PIECE_SETS.map((set) => {
                const active = settings.pieceSet === set.id;
                return (
                  <button
                    key={set.id}
                    className={`piece-set ${active ? 'active' : ''}`}
                    onClick={() => onChange('pieceSet', set.id)}
                  >
                    <PiecePreview settings={{ ...settings, pieceSet: set.id }} />
                    <span>{set.label}</span>
                  </button>
                );
              })}
              <button
                className={`piece-set ${settings.pieceSet === 'custom' ? 'active' : ''}`}
                onClick={() => onChange('pieceSet', 'custom')}
              >
                <PiecePreview settings={{ ...settings, pieceSet: 'custom' }} />
                <span>Custom URL</span>
              </button>
            </div>

            <label className="settings-field">
              <span>Custom piece URL template</span>
              <input
                type="text"
                value={settings.customPieceUrl}
                onChange={(event) => onChange('customPieceUrl', event.target.value)}
                placeholder="https://example.com/pieces/{piece}.png"
                spellCheck={false}
              />
              <small>
                Use <code>{'{piece}'}</code> where the piece code goes: <code>wK</code>, <code>wQ</code>,{' '}
                <code>wR</code>, <code>wB</code>, <code>wN</code>, <code>wP</code>, <code>bK</code> ...{' '}
                <code>bP</code>. Select "Custom URL" above to use it.
              </small>
            </label>
          </section>

          <section className="settings-section">
            <h3>Analysis strength</h3>
            <p className="settings-hint">
              Higher depth is more accurate but takes longer. "Standard" is a good balance.
            </p>
            <div className="depth-options">
              {(Object.keys(ANALYSIS_DEPTHS) as AnalysisDepth[]).map((depthKey) => {
                const option = ANALYSIS_DEPTHS[depthKey];
                return (
                  <label key={depthKey} className={`depth-option ${settings.analysisDepth === depthKey ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="analysis-depth"
                      checked={settings.analysisDepth === depthKey}
                      onChange={() => onChange('analysisDepth', depthKey)}
                    />
                    <span className="depth-option-label">{option.label}</span>
                    <span className="depth-option-hint">
                      depth {option.depth}  |  {option.hint}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>
        </div>

        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onReset}>
            Reset to defaults
          </button>
          <button className="btn btn-green" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export default SettingsModal;

