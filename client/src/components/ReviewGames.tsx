import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { getOpeningInfo, getConfidenceLabel, getConfidenceColor } from '../utils/openingBook';

interface BoardSize {
  width: number;
  ref: React.RefObject<HTMLDivElement>;
}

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
    case 'best': return '*';
    case 'excellent': return 'OK';
    case 'good': return '*';
    case 'inaccuracy': return '?!';
    case 'mistake': return '?';
    case 'blunder': return '??';
  }
}

function classificationClass(c: AnalysisResult['classification']): string {
  return `class-${c}`;
}

// Opening badge component - shows progressive opening identification
function OpeningBadge({ eco, movesPlayed }: { eco?: string; movesPlayed: number }) {
  const opening = getOpeningInfo(eco, movesPlayed);
  const label = getConfidenceLabel(opening.confidence);
  const color = getConfidenceColor(opening.confidence);

  if (!eco) return null;

  return (
    <div className="opening-badge" style={{ borderColor: color }}>
      <span className="opening-badge-label" style={{ color }}>
        {label}
      </span>
      <span className="opening-badge-name">{opening.name}</span>
      {opening.eco && (
        <span className="opening-badge-eco">ECO {opening.eco}</span>
      )}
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

  const currentFen = positions[Math.min(plyIndex, positions.length - 1)] ?? START_FEN;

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

  // Scroll move list to active move
  useEffect(() => {
    const el = moveListRef.current?.querySelector('[data-active="true"]');
    if (el && 'scrollIntoView' in el) {
      (el as HTMLElement).scrollIntoView({ block: 'nearest' });
    }
  }, [plyIndex]);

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

  const goToPly = (ply: number) => {
    setPlyIndex(Math.max(0, Math.min(ply, positions.length - 1)));
  };

  // Autoplay through moves
  useEffect(() => {
    if (!isPlaying) return;
    if (plyIndex >= positions.length - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setPlyIndex((p) => Math.min(p + 1, positions.length - 1));
    }, playbackSpeed);
    return () => window.clearTimeout(timer);
  }, [isPlaying, plyIndex, positions.length, playbackSpeed]);

  const togglePlay = () => {
    if (plyIndex >= positions.length - 1) {
      setPlyIndex(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((v) => !v);
  };

  const currentAnalysis = analysis?.results?.[plyIndex - 1] ?? null;

  return (
    <div className="review-layout">
      <div className="review-left">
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
            />
            <button className="btn btn-green" onClick={loadPlayer} disabled={loadingPlayer}>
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
              <div>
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
            <span className="muted small">{games.length ? `${games.length}` : ''}</span>
          </div>
          <div className="games-list">
            {loadingGames && games.length === 0 && <p className="muted">Fetching games...</p>}
            {!loadingGames && games.length === 0 && <p className="muted">Load a player to see their games.</p>}
            {games.map((game) => {
              const badge = resultBadge(game, player?.username || '');
              const isWhite = game.white.username.toLowerCase() === (player?.username || '').toLowerCase();
              const opponent = isWhite ? game.black : game.white;
              const myRating = isWhite ? game.white.rating : game.black.rating;
              const oppRating = isWhite ? game.black.rating : game.white.rating;
              const selected = selectedGame?.url === game.url;
              return (
                <button
                  key={game.url}
                  className={`game-row ${selected ? 'selected' : ''}`}
                  onClick={() => selectGame(game)}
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
      </div>

      <div className="review-center">
        {selectedGame && parsed ? (
          <>
            <div className="review-game-header">
              <div className="review-players">
                <span className={playerColor === 'white' ? 'me' : ''}>{selectedGame.white.username} <span className="muted">({selectedGame.white.rating})</span></span>
                <span className="muted">vs</span>
                <span className={playerColor === 'black' ? 'me' : ''}>{selectedGame.black.username} <span className="muted">({selectedGame.black.rating})</span></span>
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

            <div className="playback-bar">
              <div className="playback-buttons">
                <button className="player-btn" onClick={() => { setIsPlaying(false); goToPly(0); }} disabled={plyIndex === 0} title="Go to first move" aria-label="Go to first move"><span className="player-icon icon-first" /></button>
                <button className="player-btn" onClick={() => { setIsPlaying(false); goToPly(plyIndex - 1); }} disabled={plyIndex === 0} title="Previous move" aria-label="Previous move"><span className="player-icon icon-previous" /></button>
                <button className="player-btn player-btn-play" onClick={togglePlay} title={isPlaying ? 'Pause autoplay' : 'Play moves automatically'} aria-label={isPlaying ? 'Pause autoplay' : 'Play moves automatically'}>
                  <span className="player-icon" style={{maskImage: isPlaying ? "var(--svg-icon-pause)" : "var(--svg-icon-play)", WebkitMaskImage: isPlaying ? "var(--svg-icon-pause)" : "var(--svg-icon-play)"}} />
                  <span>{isPlaying ? 'Pause' : 'Play'}</span>
                </button>
                <button className="player-btn" onClick={() => { setIsPlaying(false); goToPly(plyIndex + 1); }} disabled={plyIndex >= positions.length - 1} title="Next move" aria-label="Next move"><span className="player-icon icon-next" /></button>
                <button className="player-btn" onClick={() => { setIsPlaying(false); goToPly(positions.length - 1); }} disabled={plyIndex >= positions.length - 1} title="Go to last move" aria-label="Go to last move"><span className="player-icon icon-last" /></button>
              </div>
              <div className="playback-scrub">
                <span className="playback-time">Move {plyIndex} of {positions.length - 1}</span>
                <input
                  type="range"
                  className="playback-slider"
                  min={0}
                  max={Math.max(0, positions.length - 1)}
                  value={plyIndex}
                  onChange={(e) => { setIsPlaying(false); goToPly(Number(e.target.value)); }}
                  aria-label="Move position"
                />
                <label className="playback-speed">
                  <span>Speed</span>
                  <select value={playbackSpeed} onChange={(e) => setPlaybackSpeed(Number(e.target.value))} aria-label="Autoplay speed">
                    <option value={2000}>Slow</option>
                    <option value={1000}>Normal</option>
                    <option value={500}>Fast</option>
                    <option value={250}>Very fast</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="analyze-row">
              <button className="btn btn-green" onClick={runAnalysis} disabled={analyzing || !engineReady}>
                {analyzing ? `Analyzing... ${analysisProgress ? `${analysisProgress.done}/${analysisProgress.total}` : ''}` : analysis ? 'Re-analyze' : 'Analyze game'}
              </button>
              <span className="muted small">
                {engineReady ? `Stockfish 19  |  ${ANALYSIS_DEPTHS[settings.analysisDepth].label} (depth ${ANALYSIS_DEPTHS[settings.analysisDepth].depth})` : 'Loading engine...'}
              </span>
            </div>

            {currentAnalysis && (
              <div className={`move-verdict ${classificationClass(currentAnalysis.classification)}`}>
                <span className="verdict-symbol">{classificationSymbol(currentAnalysis.classification)}</span>
                <span className="verdict-text">
                  <strong>{currentAnalysis.san}</strong> is {currentAnalysis.classification}
                </span>
                <span className="verdict-eval mono">{formatEvaluation(currentAnalysis.evalAfter)}</span>
              </div>
            )}
          </>
        ) : (
          <div className="empty-state">
            <div className="empty-icon"></div>
            <h2>Review your games</h2>
            <p>Enter a chess.com username on the left to load games, then pick one to analyze with Stockfish 19.</p>
            <p className="muted small">Tip: you can also paste a full chess.com profile URL.</p>
          </div>
        )}
      </div>

      <div className="review-right">
        <div className="side-card moves-card">
          <div className="move-list-header">
            <h3>Move List</h3>
            {selectedGame && (
              <OpeningBadge
                eco={selectedGame.eco}
                movesPlayed={plyIndex}
              />
            )}
          </div>
          <div className="review-move-list" ref={moveListRef}>
            {!parsed && <p className="muted">No game selected.</p>}
            {parsed && movesVerbose.map((move, i) => {
              const ply = i + 1;
              const moveNumber = Math.floor(i / 2) + 1;
              const isWhiteMove = i % 2 === 0;
              const r = analysis?.results?.[i];
              const active = plyIndex === ply;
              return (
                <React.Fragment key={ply}>
                  {isWhiteMove && <span className="move-num">{moveNumber}.</span>}
                  <button
                    data-active={active}
                    className={`review-move ${active ? 'active' : ''} ${r ? classificationClass(r.classification) : ''}`}
                    onClick={() => { setIsPlaying(false); goToPly(ply); }}
                    title={r ? `${r.classification} (${formatEvaluation(r.evalAfter)})` : undefined}
                  >
                    <span className="review-move-san">{move.san}</span>
                    {r && (r.classification === 'blunder' || r.classification === 'mistake' || r.classification === 'inaccuracy' || r.classification === 'brilliant') && (
                      <span className="review-move-badge">{classificationSymbol(r.classification)}</span>
                    )}
                  </button>
                </React.Fragment>
              );
            })}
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
                {(['brilliant','best','excellent','good','inaccuracy','mistake','blunder'] as const).map((c) => {
                  const count = analysis.results.filter(r => r.classification === c).length;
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
      </div>
    </div>
  );
}

export default ReviewGames;




