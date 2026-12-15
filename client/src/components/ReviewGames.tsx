import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
type Square = string;
type CustomSquareStyles = Record<string, Record<string, string | number>>;
import { ANALYSIS_DEPTHS, type AnalysisResult, type AppSettings, type ChessComPlayer, type EvalSnapshot, type GameAnalysis, type GameWithMeta } from '../types/chess';
import { fetchAllGamesWithMeta, fetchPlayer, sanitizeUsername, ChessComNotFoundError, ChessComApiError } from '../services/chessComApi';
import { reviewEngine } from '../services/stockfish';
import { parsePGN, getPlayerColor, getPlayerResult, formatDate, formatTimeControl } from '../utils/pgnParser';
import { formatEvaluation } from '../utils/evalMath';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { PlaybackControls } from './PlaybackControls';
import { BoardIcon } from './Icons';
import type { BoardSize } from '../hooks/useBoardWidth';
import { getOpeningInfo, getConfidenceLabel } from '../utils/openingBook';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function resultBadge(game: GameWithMeta, username: string): { label: string; className: string } {
  const result = getPlayerResult(game, username);
  if (result === 'win') return { label: 'Won', className: 'pill-win' };
  if (result === 'loss') return { label: 'Lost', className: 'pill-loss' };
  if (result === 'draw') return { label: 'Draw', className: 'pill-draw' };
  return { label: '-', className: 'pill-muted' };
}

function classificationSymbol(c: AnalysisResult['classification']): string {
  switch (c) {
    case 'brilliant': return '!!';
    case 'best': return '★';
    case 'excellent': return '✓';
    case 'good': return '✓';
    case 'inaccuracy': return '?!';
    case 'mistake': return '?';
    case 'blunder': return '??';
  }
}

function classificationClass(c: AnalysisResult['classification']): string {
  return `class-${c}`;
}

/** Progressive opening badge shown above the move list. */
function OpeningBadge({ eco, ecoUrl, movesPlayed }: { eco?: string; ecoUrl?: string; movesPlayed: number }) {
  const opening = getOpeningInfo(eco, movesPlayed, ecoUrl);
  const label = getConfidenceLabel(opening.confidence);

  return (
    <div className="opening-panel" data-confidence={opening.confidence}>
      <div className="opening-head">
        <span className="opening-kicker">Opening</span>
        <span className="opening-meta">
          <span className="opening-confidence">{label}</span>
          {opening.eco && <span className="opening-eco">{opening.eco}</span>}
        </span>
      </div>
      <div className="opening-name" title={opening.name}>{opening.name}</div>
    </div>
  );
}

export function ReviewGames({ settings, boardWidth }: { settings: AppSettings; boardWidth: BoardSize }) {
  const [usernameInput, setUsernameInput] = useState('');
  const [player, setPlayer] = useState<ChessComPlayer | null>(null);
  const [games, setGames] = useState<GameWithMeta[]>([]);
  const [selectedGame, setSelectedGame] = useState<GameWithMeta | null>(null);
  const [loadingPlayer, setLoadingPlayer] = useState(false);
  const [loadingGames, setLoadingGames] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [plyIndex, setPlyIndex] = useState(0); // 0 = start position
  const [analysis, setAnalysis] = useState<GameAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<{ done: number; total: number } | null>(null);
  const [liveEval, setLiveEval] = useState<EvalSnapshot | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1000);

  const moveListRef = useRef<HTMLDivElement | null>(null);

  // Initialize review engine once
  useEffect(() => {
    let mounted = true;
    reviewEngine
      .init()
      .then(() => mounted && setEngineReady(true))
      .catch((e) => console.error('Stockfish init failed', e));
    return () => {
      mounted = false;
    };
  }, []);

  const parsed = useMemo(() => {
    if (!selectedGame) return null;
    return parsePGN(selectedGame.pgn);
  }, [selectedGame]);

  const playerColor = useMemo(() => {
    if (!selectedGame || !player) return 'white' as const;
    return getPlayerColor(selectedGame, player.username);
  }, [selectedGame, player]);

  const positions = useMemo(() => {
    if (!parsed) return [START_FEN];
    const chess = new Chess();
    const fens = [chess.fen()];
    const history = parsed.chess.history({ verbose: true });
    for (const move of history) {
      chess.move({ from: move.from, to: move.to, promotion: move.promotion });
      fens.push(chess.fen());
    }
    return fens;
  }, [parsed]);

  const movesVerbose = useMemo(() => parsed?.chess.history({ verbose: true }) ?? [], [parsed]);

  // Pair plies into move rows (White / Black) for the move list.
  const moveRows = useMemo(() => {
    const rows: { number: number; whiteIndex: number; blackIndex: number | null }[] = [];
    for (let i = 0; i < movesVerbose.length; i += 2) {
      rows.push({
        number: i / 2 + 1,
        whiteIndex: i,
        blackIndex: i + 1 < movesVerbose.length ? i + 1 : null,
      });
    }
    return rows;
  }, [movesVerbose]);

  // Resolve opening source: prefer PGN headers (ECO + ECOUrl), fall back to game.eco.
  const openingSource = useMemo(() => {
    if (!selectedGame) return null;
    const headerEco = parsed?.headers.ECO?.trim();
    const headerUrl = parsed?.headers.ECOUrl?.trim();
    const rawGameEco = selectedGame.eco?.trim();
    const validGameEco = rawGameEco && /^[A-E]\d{2}$/i.test(rawGameEco) ? rawGameEco : undefined;
    const rawGameUrl = rawGameEco && /openings\//i.test(rawGameEco) ? rawGameEco : undefined;
    return {
      eco: headerEco || validGameEco,
      url: headerUrl || rawGameUrl,
    };
  }, [selectedGame, parsed]);

  const currentFen = positions[Math.min(plyIndex, positions.length - 1)] ?? START_FEN;
  const totalPlies = positions.length - 1;

  const currentLastMove = useMemo<[Square, Square] | null>(() => {
    if (plyIndex <= 0 || !movesVerbose[plyIndex - 1]) return null;
    const m = movesVerbose[plyIndex - 1];
    return [m.from as Square, m.to as Square];
  }, [plyIndex, movesVerbose]);

  const squareStyles = useMemo<CustomSquareStyles>(() => {
    const styles: CustomSquareStyles = {};
    if (!analysis || plyIndex <= 0) return styles;
    const result = analysis.results[plyIndex - 1];
    if (!result) return styles;
    const move = movesVerbose[plyIndex - 1];
    if (!move) return styles;
    const colorMap: Record<string, string> = {
      brilliant: 'rgba(26, 145, 64, 0.55)',
      best: 'rgba(129, 182, 76, 0.45)',
      excellent: 'rgba(129, 182, 76, 0.35)',
      good: 'rgba(129, 182, 76, 0.25)',
      inaccuracy: 'rgba(247, 193, 49, 0.55)',
      mistake: 'rgba(255, 164, 89, 0.6)',
      blunder: 'rgba(250, 65, 45, 0.55)',
    };
    const color = colorMap[result.classification];
    if (color) {
      styles[move.to as Square] = { backgroundColor: color };
    }
    return styles;
  }, [analysis, plyIndex, movesVerbose]);

  // Evaluation for the bar: prefer stored analysis snapshot, else live eval
  const displayEval: EvalSnapshot | null = useMemo(() => {
    if (analysis?.snapshots?.[plyIndex]) return analysis.snapshots[plyIndex];
    return liveEval;
  }, [analysis, plyIndex, liveEval]);

  // Live eval when browsing (if no analysis yet)
  useEffect(() => {
    if (!engineReady || analysis || !selectedGame) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const r = await reviewEngine.search(currentFen, { depth: 10, timeoutMs: 10000 });
        if (!stale) setLiveEval(r);
      } catch {
        /* ignore */
      }
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [currentFen, engineReady, analysis, selectedGame]);

  // Keep the active move visible inside the move list without scrolling the page.
  useEffect(() => {
    const container = moveListRef.current;
    if (!container) return;
    const el = container.querySelector<HTMLElement>('[data-active="true"]');
    if (!el) return;
    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    const pad = 14;
    if (eRect.top < cRect.top + pad) {
      container.scrollTop -= cRect.top + pad - eRect.top;
    } else if (eRect.bottom > cRect.bottom - pad) {
      container.scrollTop += eRect.bottom - cRect.bottom + pad;
    }
  }, [plyIndex, selectedGame]);

  const loadPlayer = useCallback(async () => {
    const name = sanitizeUsername(usernameInput);
    if (!name) {
      setError('Enter a chess.com username (or paste a profile URL).');
      return;
    }

    setError(null);
    setInfo(null);
    setLoadingPlayer(true);
    setLoadingGames(true);
    setPlayer(null);
    setGames([]);
    setSelectedGame(null);
    setAnalysis(null);
    setPlyIndex(0);
    setLiveEval(null);

    try {
      const profile = await fetchPlayer(name);
      setPlayer(profile);
      setInfo(`Loading recent games for ${profile.username}...`);

      const allGames = await fetchAllGamesWithMeta(profile.username, 12, (partial) => {
        setGames(partial);
        if (partial.length > 0) setInfo(`Loaded ${partial.length} games so far...`);
      });
      setGames(allGames);
      setInfo(allGames.length === 0 ? 'No standard chess games found in the last 12 months.' : `Loaded ${allGames.length} games.`);
    } catch (err) {
      if (err instanceof ChessComNotFoundError) {
        setError(`No chess.com account found for "${name}". Check the spelling and try again.`);
      } else if (err instanceof ChessComApiError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Something went wrong while loading games.');
      }
      setGames([]);
    } finally {
      setLoadingPlayer(false);
      setLoadingGames(false);
    }
  }, [usernameInput]);

  const selectGame = useCallback((game: GameWithMeta) => {
    setSelectedGame(game);
    setPlyIndex(0);
    setAnalysis(null);
    setLiveEval(null);
    setAnalysisProgress(null);
    setIsPlaying(false);
  }, []);

  const runAnalysis = useCallback(async () => {
    if (!parsed || !engineReady || analyzing) return;
    const depth = ANALYSIS_DEPTHS[settings.analysisDepth].depth;
    setAnalyzing(true);
    setAnalysisProgress({ done: 0, total: movesVerbose.length + 1 });
    setAnalysis(null);
    try {
      const history = parsed.chess.history({ verbose: true });
      const uciMoves = history.map((m) => m.from + m.to + (m.promotion || ''));
      const result = await reviewEngine.analyzeGame(uciMoves, {
        depth,
        onProgress: (done, total) => setAnalysisProgress({ done, total }),
      });
      setAnalysis(result);
    } catch (err) {
      console.error('Analysis failed', err);
      setError('Analysis failed. The engine may still be loading - try again in a moment.');
    } finally {
      setAnalyzing(false);
      setAnalysisProgress(null);
    }
  }, [parsed, engineReady, analyzing, settings.analysisDepth, movesVerbose.length]);

  // Seeking always pauses autoplay.
  const handleSeek = useCallback(
    (ply: number) => {
      setIsPlaying(false);
      setPlyIndex(Math.max(0, Math.min(ply, totalPlies)));
    },
    [totalPlies],
  );

  // Autoplay through moves
  useEffect(() => {
    if (!isPlaying) return;
    if (plyIndex >= totalPlies) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setPlyIndex((p) => Math.min(p + 1, totalPlies));
    }, playbackSpeed);
    return () => window.clearTimeout(timer);
  }, [isPlaying, plyIndex, totalPlies, playbackSpeed]);

  const togglePlay = useCallback(() => {
    if (totalPlies <= 0) return;
    if (plyIndex >= totalPlies) {
      setPlyIndex(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((v) => !v);
  }, [plyIndex, totalPlies]);

  // "Now playing" label for the playback bar, e.g. "12. Nf3" or "12... Nf6".
  const currentMoveLabel = useMemo(() => {
    if (plyIndex <= 0 || plyIndex > movesVerbose.length) return 'Starting position';
    const move = movesVerbose[plyIndex - 1];
    const moveNumber = Math.ceil(plyIndex / 2);
    const prefix = plyIndex % 2 === 1 ? `${moveNumber}.` : `${moveNumber}...`;
    return `${prefix} ${move.san}`;
  }, [plyIndex, movesVerbose]);

  const currentAnalysis = analysis?.results?.[plyIndex - 1] ?? null;

  const renderMoveCell = (index: number | null) => {
    if (index === null) return <span className="review-move-empty" aria-hidden="true" />;
    const move = movesVerbose[index];
    const ply = index + 1;
    const r = analysis?.results?.[index];
    const active = plyIndex === ply;
    const badge = r && (r.classification === 'blunder' || r.classification === 'mistake' || r.classification === 'inaccuracy' || r.classification === 'brilliant')
      ? classificationSymbol(r.classification)
      : null;
    const moveNumber = Math.ceil(ply / 2);
    const movePrefix = ply % 2 === 1 ? `${moveNumber}.` : `${moveNumber}...`;
    return (
      <button
        type="button"
        data-active={active}
        className={`review-move ${active ? 'active' : ''} ${r ? classificationClass(r.classification) : ''}`}
        onClick={() => handleSeek(ply)}
        title={r ? `${r.classification} (${formatEvaluation(r.evalAfter)})` : move.san}
        aria-label={`${movePrefix} ${move.san}${r ? `, ${r.classification}` : ''}`}
        aria-current={active ? 'true' : undefined}
      >
        <span className="review-move-san">{move.san}</span>
        {badge && <span className="review-move-badge">{badge}</span>}
      </button>
    );
  };

  const progressPercent = analysisProgress && analysisProgress.total > 0
    ? Math.min(100, (analysisProgress.done / analysisProgress.total) * 100)
    : 0;

  return (
    <div className="review-layout">
      <aside className="review-left">
        <div className="side-card">
          <h3>Find player</h3>
          <div className="search-row">
            <input
              type="text"
              className="input"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadPlayer()}
              placeholder="Chess.com username or profile URL"
              spellCheck={false}
              aria-label="Chess.com username or profile URL"
            />
            <button type="button" className="btn btn-green" onClick={loadPlayer} disabled={loadingPlayer}>
              {loadingPlayer ? 'Loading...' : 'Load games'}
            </button>
          </div>
          {error && <p className="msg msg-error">{error}</p>}
          {info && !error && <p className="msg msg-info">{info}</p>}
        </div>

        {player && (
          <div className="side-card player-card">
            <div className="player-card-top">
              {player.avatar ? <img src={player.avatar} alt={player.username} className="player-avatar" /> : <div className="player-avatar placeholder"></div>}
              <div className="player-card-info">
                <div className="player-name-row">
                  {player.title && <span className="title-badge">{player.title}</span>}
                  <strong>{player.username}</strong>
                </div>
                <div className="muted small">{player.name || 'Chess.com player'}</div>
              </div>
            </div>
            <div className="player-stats">
              {player.chess_rapid?.last?.rating && <span>Rapid <b>{player.chess_rapid.last.rating}</b></span>}
              {player.chess_blitz?.last?.rating && <span>Blitz <b>{player.chess_blitz.last.rating}</b></span>}
              {player.chess_bullet?.last?.rating && <span>Bullet <b>{player.chess_bullet.last.rating}</b></span>}
            </div>
          </div>
        )}

        <div className="side-card games-card">
          <div className="side-card-header">
            <h3>Games</h3>
            {games.length > 0 && <span className="count-badge">{games.length}</span>}
          </div>
          <div className="games-list">
            {loadingGames && games.length === 0 && <p className="muted games-empty">Fetching games...</p>}
            {!loadingGames && games.length === 0 && <p className="muted games-empty">Load a player to see their games.</p>}
            {games.map((game) => {
              const badge = resultBadge(game, player?.username || '');
              const isWhite = game.white.username.toLowerCase() === (player?.username || '').toLowerCase();
              const opponent = isWhite ? game.black : game.white;
              const myRating = isWhite ? game.white.rating : game.black.rating;
              const oppRating = isWhite ? game.black.rating : game.white.rating;
              const selected = selectedGame?.url === game.url;
              return (
                <button
                  type="button"
                  key={game.url}
                  className={`game-row ${selected ? 'selected' : ''}`}
                  onClick={() => selectGame(game)}
                  aria-pressed={selected}
                >
                  <span className={`result-pill ${badge.className}`}>{badge.label}</span>
                  <span className="game-row-main">
                    <span className="game-opponent">{opponent.username} <span className="muted">({oppRating})</span></span>
                    <span className="game-meta muted small">{game.time_class} • {formatTimeControl(game.time_control)} • {formatDate(game.end_time)}</span>
                  </span>
                  <span className="game-rating mono">{myRating}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      <section className="review-center" aria-label="Game review">
        {selectedGame && parsed ? (
          <>
            <div className="review-game-header">
              <div className="review-players">
                <div className={`review-player ${playerColor === 'white' ? 'is-me' : ''}`} title={selectedGame.white.username}>
                  <span className="player-swatch white" aria-hidden="true" />
                  <span className="review-player-name">{selectedGame.white.username}</span>
                  <span className="review-player-rating">{selectedGame.white.rating}</span>
                </div>
                <span className="review-vs">vs</span>
                <div className={`review-player ${playerColor === 'black' ? 'is-me' : ''}`} title={selectedGame.black.username}>
                  <span className="player-swatch black" aria-hidden="true" />
                  <span className="review-player-name">{selectedGame.black.username}</span>
                  <span className="review-player-rating">{selectedGame.black.rating}</span>
                </div>
              </div>
              <div className="review-game-meta muted small">
                {selectedGame.time_class} • {formatTimeControl(selectedGame.time_control)} • {formatDate(selectedGame.end_time)}
              </div>
            </div>

            <div className="board-row" ref={boardWidth.ref}>
              <EvalBar evaluation={displayEval} height={boardWidth.width} orientation={playerColor} thinking={analyzing && !analysis} />
              <ChessBoard
                fen={currentFen}
                boardWidth={boardWidth.width}
                orientation={playerColor}
                settings={settings}
                lastMove={currentLastMove}
                squareStyles={squareStyles}
                draggable={false}
              />
            </div>

            <PlaybackControls
              ply={plyIndex}
              totalPlies={totalPlies}
              isPlaying={isPlaying}
              speed={playbackSpeed}
              currentMoveLabel={currentMoveLabel}
              onSeek={handleSeek}
              onTogglePlay={togglePlay}
              onSpeedChange={setPlaybackSpeed}
            />

            <div className="analyze-panel">
              <div className="analyze-row">
                <button type="button" className="btn btn-green" onClick={runAnalysis} disabled={analyzing || !engineReady}>
                  {analyzing ? `Analyzing... ${analysisProgress ? `${analysisProgress.done}/${analysisProgress.total}` : ''}` : analysis ? 'Re-analyze game' : 'Analyze game'}
                </button>
                <div className="analyze-engine">
                  <span className="engine-pill"><span className="status-dot" /> Stockfish 19</span>
                  <span className="muted small">
                    {engineReady
                      ? `${ANALYSIS_DEPTHS[settings.analysisDepth].label} · depth ${ANALYSIS_DEPTHS[settings.analysisDepth].depth}`
                      : 'Loading engine...'}
                  </span>
                </div>
              </div>

              {analyzing && analysisProgress && (
                <div
                  className="analyze-progress"
                  role="progressbar"
                  aria-label="Analysis progress"
                  aria-valuemin={0}
                  aria-valuemax={analysisProgress.total}
                  aria-valuenow={analysisProgress.done}
                >
                  <div className="analyze-progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
              )}

              {currentAnalysis && (
                <div className={`move-verdict ${classificationClass(currentAnalysis.classification)}`}>
                  <span className="verdict-symbol">{classificationSymbol(currentAnalysis.classification)}</span>
                  <span className="verdict-text">
                    <strong>{currentAnalysis.san}</strong> is {currentAnalysis.classification}
                  </span>
                  <span className="verdict-eval mono">{formatEvaluation(currentAnalysis.evalAfter)}</span>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="empty-state">
            <div className="empty-icon"><BoardIcon /></div>
            <h2>Review your games</h2>
            <p>Enter a chess.com username on the left to load games, then pick one to analyze with Stockfish 19.</p>
            <p className="muted small">Tip: you can also paste a full chess.com profile URL.</p>
          </div>
        )}
      </section>

      <aside className="review-right">
        <div className="side-card moves-card">
          <div className="move-list-header">
            <h3>Move List</h3>
            {parsed && movesVerbose.length > 0 && (
              <span className="moves-count">{Math.ceil(movesVerbose.length / 2)} moves</span>
            )}
          </div>

          {openingSource && (
            <OpeningBadge eco={openingSource.eco} ecoUrl={openingSource.url} movesPlayed={plyIndex} />
          )}

          <div className="review-move-list" ref={moveListRef} aria-label="Moves">
            {!parsed && <p className="muted">No game selected.</p>}
            {parsed && movesVerbose.length === 0 && <p className="muted">This game has no moves.</p>}
            {parsed && moveRows.map((row) => (
              <div className="move-row" key={row.number}>
                <span className="move-num">{row.number}.</span>
                {renderMoveCell(row.whiteIndex)}
                {renderMoveCell(row.blackIndex)}
              </div>
            ))}
          </div>
        </div>

        <div className="side-card">
          <h3>Analysis</h3>
          {analysis ? (
            <>
              <div className="accuracy-row">
                <div className="accuracy-box">
                  <span className="accuracy-label">White</span>
                  <span className="accuracy-value">{Math.round(analysis.whiteAccuracy)}%</span>
                </div>
                <div className="accuracy-box">
                  <span className="accuracy-label">Black</span>
                  <span className="accuracy-value">{Math.round(analysis.blackAccuracy)}%</span>
                </div>
              </div>
              <div className="analysis-summary">
                {(['brilliant', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'] as const).map((c) => {
                  const count = analysis.results.filter((r) => r.classification === c).length;
                  if (count === 0) return null;
                  return <span key={c} className={`summary-pill ${classificationClass(c)}`}>{classificationSymbol(c)} {count} {c}</span>;
                })}
              </div>
            </>
          ) : (
            <p className="muted">{selectedGame ? 'Run analysis to see accuracy and move classifications.' : 'Select a game to get started.'}</p>
          )}
        </div>

        {currentAnalysis && (
          <div className="side-card">
            <h3>Position Details</h3>
            <div className="kv-row"><span>Evaluation</span><strong className="mono">{formatEvaluation(currentAnalysis.evalAfter)}</strong></div>
            <div className="kv-row"><span>Best move</span><strong className="mono">{currentAnalysis.evalBefore.bestMove || '-'}</strong></div>
            <div className="kv-row"><span>Move quality</span><strong>{currentAnalysis.classification}</strong></div>
            <div className="kv-row"><span>Accuracy</span><strong>{Math.round(currentAnalysis.accuracy)}%</strong></div>
          </div>
        )}
      </aside>
    </div>
  );
}

export default ReviewGames;
