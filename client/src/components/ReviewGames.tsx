import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ANALYSIS_DEPTHS,
  type AnalysisDepth,
  type AnalysisSession,
  type AppSettings,
  type ChessComPlayer,
  type EvalSnapshot,
  type GameWithMeta,
} from '../types/chess';
import { fetchAllGamesWithMeta, fetchPlayer, sanitizeUsername, ChessComNotFoundError, ChessComApiError } from '../services/chessComApi';
import { reviewEngine, terminalEvaluation } from '../services/stockfish';
import { parsePGN, getPlayerColor, getPlayerResult, formatDate, formatTimeControl } from '../utils/pgnParser';
import { buildTimeline, uciToSan, type GameTimeline } from '../utils/gameTimeline';
import { formatEvaluation, whiteWinProbability } from '../utils/evalMath';
import { useBoardWidth } from '../hooks/useBoardWidth';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { AnalysisDepthPicker } from './AnalysisDepthPicker';
import { PlaybackControls } from './PlaybackControls';
import { OpeningBadge } from './OpeningBadge';
import { BoardIcon } from './Icons';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY_TIMELINE: GameTimeline = { positions: [START_FEN], moves: [] };

function resultBadge(game: GameWithMeta, username: string): { label: string; className: string } {
  const result = getPlayerResult(game, username);
  if (result === 'win') return { label: 'Won', className: 'pill-win' };
  if (result === 'loss') return { label: 'Lost', className: 'pill-loss' };
  if (result === 'draw') return { label: 'Draw', className: 'pill-draw' };
  return { label: '-', className: 'pill-muted' };
}

interface ReviewGamesProps {
  settings: AppSettings;
  /** False while another route (the analysis page) is covering the review page. */
  active?: boolean;
  /** Hand the selected game over to the dedicated analysis page. */
  onAnalyzeGame: (session: AnalysisSession) => void;
}

export function ReviewGames({ settings, active = true, onAnalyzeGame }: ReviewGamesProps) {
  const boardWidth = useBoardWidth(600, 220);
  const [usernameInput, setUsernameInput] = useState('');
  const [player, setPlayer] = useState<ChessComPlayer | null>(null);
  const [games, setGames] = useState<GameWithMeta[]>([]);
  const [selectedGame, setSelectedGame] = useState<GameWithMeta | null>(null);
  const [loadingPlayer, setLoadingPlayer] = useState(false);
  const [loadingGames, setLoadingGames] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [plyIndex, setPlyIndex] = useState(0); // 0 = start position
  const [liveEval, setLiveEval] = useState<EvalSnapshot | null>(null);
  const [evalPending, setEvalPending] = useState(false);
  const [engineReady, setEngineReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1000);
  // Engine depth for the next analysis; chosen right before "Analyze Game".
  const [analysisDepth, setAnalysisDepth] = useState<AnalysisDepth>(settings.analysisDepth);

  const moveListRef = useRef<HTMLDivElement | null>(null);

  // Follow the global default until the user picks a depth for this analysis.
  useEffect(() => {
    setAnalysisDepth(settings.analysisDepth);
  }, [settings.analysisDepth]);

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

  const timeline = useMemo<GameTimeline>(() => {
    if (!parsed) return EMPTY_TIMELINE;
    return buildTimeline(parsed.chess);
  }, [parsed]);

  const { positions, moves: movesVerbose } = timeline;
  const totalPlies = movesVerbose.length;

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

  const safePly = Math.min(plyIndex, totalPlies);
  const currentFen = positions[safePly] ?? START_FEN;

  const currentLastMove = useMemo<[string, string] | null>(() => {
    if (safePly <= 0) return null;
    const m = movesVerbose[safePly - 1];
    return m ? [m.from, m.to] : null;
  }, [safePly, movesVerbose]);

  // Live evaluation for the eval bar while browsing (the full analysis runs on /analysis).
  // Evaluations are always stored from White's point of view; finished positions
  // (checkmate / draws) are resolved immediately without a search.
  useEffect(() => {
    if (!active || !engineReady || !selectedGame) {
      setEvalPending(false);
      return;
    }

    let terminal: EvalSnapshot | null = null;
    try {
      terminal = terminalEvaluation(new Chess(currentFen));
    } catch {
      terminal = null;
    }
    if (terminal) {
      setLiveEval(terminal);
      setEvalPending(false);
      return;
    }

    let stale = false;
    setLiveEval(null);
    setEvalPending(true);
    const timer = setTimeout(async () => {
      try {
        const r = await reviewEngine.search(currentFen, { depth: 10, timeoutMs: 10000 });
        if (!stale) {
          setLiveEval(r);
          setEvalPending(false);
        }
      } catch {
        if (!stale) setEvalPending(false);
      }
    }, 150);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [currentFen, engineReady, selectedGame, active]);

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
  }, [safePly, selectedGame]);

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
    setPlyIndex(0);
    setLiveEval(null);
    setIsPlaying(false);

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
    setLiveEval(null);
    setIsPlaying(false);
  }, []);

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
    if (safePly >= totalPlies) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setPlyIndex((p) => Math.min(p + 1, totalPlies));
    }, playbackSpeed);
    return () => window.clearTimeout(timer);
  }, [isPlaying, safePly, totalPlies, playbackSpeed]);

  const togglePlay = useCallback(() => {
    if (totalPlies <= 0) return;
    if (safePly >= totalPlies) {
      setPlyIndex(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((v) => !v);
  }, [safePly, totalPlies]);

  // "Now playing" label for the playback bar, e.g. "12. Nf3" or "12... Nf6".
  const currentMoveLabel = useMemo(() => {
    if (safePly <= 0) return 'Starting position';
    const move = movesVerbose[safePly - 1];
    const moveNumber = Math.ceil(safePly / 2);
    const prefix = safePly % 2 === 1 ? `${moveNumber}.` : `${moveNumber}...`;
    return `${prefix} ${move.san}`;
  }, [safePly, movesVerbose]);

  // Hand the game over to the dedicated analysis page.
  const handleAnalyzeGame = useCallback(() => {
    if (!selectedGame || !parsed || totalPlies === 0) return;
    setIsPlaying(false);
    onAnalyzeGame({
      gameUrl: selectedGame.url,
      pgn: selectedGame.pgn,
      white: { username: selectedGame.white.username, rating: selectedGame.white.rating },
      black: { username: selectedGame.black.username, rating: selectedGame.black.rating },
      playerColor,
      analysisDepth,
      timeClass: selectedGame.time_class,
      timeControl: selectedGame.time_control,
      endTime: selectedGame.end_time,
      eco: openingSource?.eco,
      ecoUrl: openingSource?.url,
    });
  }, [selectedGame, parsed, totalPlies, onAnalyzeGame, playerColor, openingSource, analysisDepth]);

  const depthSetting = ANALYSIS_DEPTHS[analysisDepth];
  const liveBestSan = useMemo(
    () => (liveEval?.bestMove ? uciToSan(currentFen, liveEval.bestMove) : null),
    [currentFen, liveEval],
  );
  const whiteWin = liveEval ? whiteWinProbability(liveEval) : null;

  const renderMoveCell = (index: number | null) => {
    if (index === null) return <span className="review-move-empty" aria-hidden="true" />;
    const move = movesVerbose[index];
    const ply = index + 1;
    const active = safePly === ply;
    const moveNumber = Math.ceil(ply / 2);
    const movePrefix = ply % 2 === 1 ? `${moveNumber}.` : `${moveNumber}...`;
    return (
      <button
        type="button"
        data-active={active}
        data-ply={ply}
        className={`review-move ${active ? 'active' : ''}`}
        onClick={() => handleSeek(ply)}
        title={move.san}
        aria-label={`${movePrefix} ${move.san}`}
        aria-current={active ? 'true' : undefined}
      >
        <span className="review-move-san">{move.san}</span>
      </button>
    );
  };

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
              <EvalBar evaluation={liveEval} height={boardWidth.width} orientation={playerColor} thinking={!engineReady || evalPending} />

              <ChessBoard
                fen={currentFen}
                boardWidth={boardWidth.width}
                orientation={playerColor}
                settings={settings}
                lastMove={currentLastMove}
                draggable={false}
              />
            </div>

            <PlaybackControls
              ply={safePly}
              totalPlies={totalPlies}
              isPlaying={isPlaying}
              speed={playbackSpeed}
              currentMoveLabel={currentMoveLabel}
              onSeek={handleSeek}
              onTogglePlay={togglePlay}
              onSpeedChange={setPlaybackSpeed}
              active={active}
            />

            <div className="analyze-panel review-analyze-panel">
              <div className="analyze-row">
                <div className="analyze-controls">
                  <AnalysisDepthPicker value={analysisDepth} onChange={setAnalysisDepth} />
                  <button
                    type="button"
                    className="btn btn-green btn-analyze-game"
                    onClick={handleAnalyzeGame}
                    disabled={totalPlies === 0}
                  >
                    Analyze Game
                  </button>
                </div>
                <div className="analyze-engine">
                  <span className="engine-pill"><span className="status-dot" /> Stockfish 19</span>
                  <span className="muted small">
                    {engineReady
                      ? `${depthSetting.label} · depth ${depthSetting.depth}`
                      : 'Loading engine...'}
                  </span>
                </div>
              </div>
              <p className="muted small analyze-blurb">
                Opens the dedicated analysis page with every move classified, accuracy scores, eval info and opening-book moves.
              </p>
            </div>
          </>
        ) : (
          <div className="empty-state">
            <div className="empty-icon"><BoardIcon /></div>
            <h2>Review your games</h2>
            <p>Enter a chess.com username on the left to load games, pick one, then open the full analysis page powered by Stockfish 19.</p>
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
            <OpeningBadge eco={openingSource.eco} ecoUrl={openingSource.url} movesPlayed={safePly} />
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
          <h3>Live Evaluation</h3>
          {selectedGame ? (
            <>
              <div className="kv-row">
                <span>Evaluation</span>
                <strong className="mono">{liveEval ? formatEvaluation(liveEval) : '—'}</strong>
              </div>
              <div className="kv-row">
                <span>Win probability</span>
                <strong className="mono">
                  {whiteWin !== null ? `W ${Math.round(whiteWin)}% · B ${Math.round(100 - whiteWin)}%` : '—'}
                </strong>
              </div>
              <div className="kv-row">
                <span>Engine best</span>
                <strong className="mono">{liveBestSan ?? '—'}</strong>
              </div>
              <div className="kv-row">
                <span>Turn</span>
                <strong>
                  {safePly >= totalPlies ? 'Game over' : safePly % 2 === 0 ? 'White to move' : 'Black to move'}
                </strong>
              </div>
              <p className="muted small live-eval-note">
                Quick live evaluation while browsing. Press <strong>Analyze Game</strong> for move-by-move classification.
              </p>
            </>
          ) : (
            <p className="muted">Select a game to get started.</p>
          )}
        </div>
      </aside>
    </div>
  );
}

export default ReviewGames;
