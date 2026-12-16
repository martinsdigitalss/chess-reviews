import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
type Square = string;
type CustomSquareStyles = Record<string, Record<string, string | number>>;
import { StockfishEngine, terminalEvaluation } from '../services/stockfish';
import type { AppSettings, EvalSnapshot } from '../types/chess';
import { formatEvaluation } from '../utils/evalMath';
import { chooseBotMove } from '../utils/botPlay';
import { BOTS, DEFAULT_BOT_ID, botLabel, getBot, type BotProfile } from '../constants/bots';
import { useBoardWidth } from '../hooks/useBoardWidth';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';

interface PlayBotProps {
  settings: AppSettings;
}

type HumanColor = 'white' | 'black';

function computeStatus(game: Chess, humanColor: HumanColor, thinking: boolean): { text: string; tone: 'normal' | 'good' | 'bad' } {
  if (game.isCheckmate()) {
    const matedColor = game.turn() === 'w' ? 'white' : 'black';
    return matedColor === humanColor
      ? { text: 'Checkmate - you lost', tone: 'bad' }
      : { text: 'Checkmate - you won!', tone: 'good' };
  }
  if (game.isStalemate()) return { text: 'Draw by stalemate', tone: 'normal' };
  if (game.isInsufficientMaterial()) return { text: 'Draw - insufficient material', tone: 'normal' };
  if (game.isThreefoldRepetition()) return { text: 'Draw by repetition', tone: 'normal' };
  if (game.isDraw()) return { text: 'Draw', tone: 'normal' };

  const humanTurn = game.turn() === (humanColor === 'white' ? 'w' : 'b');
  if (game.inCheck()) {
    return humanTurn ? { text: 'You are in check!', tone: 'bad' } : { text: 'Bot is in check', tone: 'good' };
  }
  if (humanTurn) return { text: 'Your move', tone: 'normal' };
  return thinking ? { text: 'Bot is thinking...', tone: 'normal' } : { text: 'Bot to move', tone: 'normal' };
}

/** Elo-rated bot roster; clicking a bot changes the current opponent. */
function BotRoster({ selectedId, onSelect }: { selectedId: string; onSelect: (id: string) => void }) {
  return (
    <div className="bot-roster" role="list" aria-label="Available bots">
      {BOTS.map((bot: BotProfile) => {
        const active = bot.id === selectedId;
        return (
          <button
            type="button"
            key={bot.id}
            role="listitem"
            className={`bot-row ${active ? 'active' : ''}`}
            onClick={() => onSelect(bot.id)}
            aria-pressed={active}
            title={`${botLabel(bot)} — ${bot.title}`}
          >
            <span className="bot-avatar" style={{ background: bot.color }} aria-hidden="true">{bot.initials}</span>
            <span className="bot-row-main">
              <span className="bot-row-name">{bot.name}</span>
              <span className="bot-row-title">{bot.title}</span>
            </span>
            <span className="bot-row-elo">
              <span className="mono">{bot.elo}</span> Elo
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function PlayBot({ settings }: PlayBotProps) {
  const boardWidth = useBoardWidth(600, 220);
  const gameRef = useRef(new Chess());
  const engineRef = useRef<StockfishEngine | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);

  const [fen, setFen] = useState(() => gameRef.current.fen());
  const [humanColor, setHumanColor] = useState<HumanColor>('white');
  const [botId, setBotId] = useState(DEFAULT_BOT_ID);
  const [thinking, setThinking] = useState(false);
  const [evaluation, setEvaluation] = useState<EvalSnapshot | null>(null);
  const [evalPending, setEvalPending] = useState(false);
  const [selected, setSelected] = useState<Square | null>(null);
  const [targets, setTargets] = useState<Square[]>([]);
  const [lastMove, setLastMove] = useState<[Square, Square] | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  const game = gameRef.current;
  const orientation = humanColor;
  const bot = getBot(botId);

  // Engine lifecycle
  useEffect(() => {
    const engine = new StockfishEngine();
    engineRef.current = engine;
    let mounted = true;

    engine
      .init()
      .then(() => {
        if (mounted) setEngineReady(true);
      })
      .catch((error: unknown) => {
        if (mounted) setEngineError(error instanceof Error ? error.message : 'Failed to load Stockfish');
      });

    return () => {
      mounted = false;
      setEngineReady(false);
      setThinking(false);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Quick White-POV evaluation for the eval bar. Finished games always show
  // their real terminal evaluation instead of a stale pre-move score.
  useEffect(() => {
    if (!engineReady) {
      setEvalPending(false);
      return;
    }
    const current = gameRef.current;
    const terminal = terminalEvaluation(current);
    if (terminal) {
      setEvaluation(terminal);
      setEvalPending(false);
      return;
    }

    let stale = false;
    const currentFen = current.fen();
    setEvaluation(null);
    setEvalPending(true);
    const timer = setTimeout(async () => {
      try {
        const result = await engineRef.current?.search(currentFen, { depth: 9, timeoutMs: 8000 });
        if (!stale) {
          if (result) setEvaluation(result);
          setEvalPending(false);
        }
      } catch {
        if (!stale) setEvalPending(false);
      }
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [fen, engineReady]);

  // Bot replies
  useEffect(() => {
    if (!engineReady) return;
    const current = gameRef.current;
    if (current.isGameOver()) return;
    const turnColor: HumanColor = current.turn() === 'w' ? 'white' : 'black';
    if (turnColor === humanColor) return;

    const currentBot = getBot(botId);
    let cancelled = false;
    const timer = setTimeout(async () => {
      setThinking(true);
      try {
        const engine = engineRef.current;
        if (!engine) return;
        const choice = await chooseBotMove(current, currentBot, engine);
        if (cancelled || !choice) return;
        const move = current.move({
          from: choice.from as never,
          to: choice.to as never,
          promotion: (choice.promotion ?? undefined) as never,
        });
        if (move) {
          setFen(current.fen());
          setLastMove([move.from as Square, move.to as Square]);
          setHistory(current.history());
          setSelected(null);
          setTargets([]);
        }
      } catch {
        /* engine disposed */
      } finally {
        if (!cancelled) setThinking(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fen, humanColor, botId, engineReady]);

  // Auto-scroll move list
  useEffect(() => {
    if (moveListRef.current) moveListRef.current.scrollTop = moveListRef.current.scrollHeight;
  }, [history.length]);

  const applyHumanMove = useCallback(
    (from: Square, to: Square): boolean => {
      const current = gameRef.current;
      if (current.isGameOver() || thinking) return false;
      const turnColor: HumanColor = current.turn() === 'w' ? 'white' : 'black';
      if (turnColor !== humanColor) return false;

      try {
        const move = current.move({ from: from as never, to: to as never, promotion: 'q' as never });
        if (!move) return false;
        setFen(current.fen());
        setLastMove([from, to]);
        setHistory(current.history());
        setSelected(null);
        setTargets([]);
        return true;
      } catch {
        return false;
      }
    },
    [humanColor, thinking],
  );

  const handleSquareClick = useCallback(
    (square: Square) => {
      const current = gameRef.current;
      if (current.isGameOver() || thinking) return;
      const turnColor: HumanColor = current.turn() === 'w' ? 'white' : 'black';
      if (turnColor !== humanColor) return;

      if (selected && targets.includes(square)) {
        applyHumanMove(selected, square);
        return;
      }

      const piece = current.get(square as never);
      const ownColor = humanColor === 'white' ? 'w' : 'b';
      if (piece && piece.color === ownColor) {
        setSelected(square);
        setTargets(current.moves({ square: square as never, verbose: true }).map((move) => move.to as string));
      } else {
        setSelected(null);
        setTargets([]);
      }
    },
    [applyHumanMove, humanColor, selected, targets, thinking],
  );

  const handlePieceDrop = useCallback(
    (from: Square, to: Square): boolean => applyHumanMove(from, to),
    [applyHumanMove],
  );

  const newGame = useCallback((color: HumanColor = humanColor) => {
    gameRef.current = new Chess();
    setFen(gameRef.current.fen());
    setHistory([]);
    setSelected(null);
    setTargets([]);
    setLastMove(null);
    setThinking(false);
    setHumanColor(color);
  }, [humanColor]);

  const startAsColor = (color: HumanColor) => {
    if (color === humanColor && history.length === 0) return;
    newGame(color);
  };

  const squareStyles = useMemo<CustomSquareStyles>(() => {
    const styles: CustomSquareStyles = {};
    if (selected) {
      styles[selected] = { boxShadow: 'inset 0 0 0 999px rgba(129, 182, 76, 0.45)' };
    }
    for (const target of targets) {
      styles[target] = {
        ...(styles[target] ?? {}),
        backgroundImage: 'radial-gradient(circle, rgba(20, 20, 20, 0.28) 22%, transparent 23%)',
      };
    }
    return styles;
  }, [selected, targets]);

  const status = computeStatus(game, humanColor, thinking);
  const gameOver = game.isGameOver();

  return (
    <div className="play-layout">
      <div className="mode-main">
        <div className="mode-toolbar">
          <div className="toolbar-group">
            <span className="toolbar-label">Play as</span>
            <div className="segmented">
              <button className={humanColor === 'white' ? 'active' : ''} onClick={() => startAsColor('white')}>
                White
              </button>
              <button className={humanColor === 'black' ? 'active' : ''} onClick={() => startAsColor('black')}>
                Black
              </button>
            </div>
          </div>
          <div className="toolbar-group">
            <span className="toolbar-label">Bot opponent</span>
            <select value={botId} onChange={(event) => setBotId(event.target.value)} aria-label="Bot opponent">
              {BOTS.map((b) => (
                <option key={b.id} value={b.id}>
                  {botLabel(b)}
                </option>
              ))}
            </select>
          </div>
          <div className="toolbar-spacer" />
          <button className="btn btn-green" onClick={() => newGame()}>
            New game
          </button>
        </div>

        <div className={`mode-status tone-${status.tone}`}>
          <span className="status-dot" />
          {engineError ? `Engine error: ${engineError}` : !engineReady ? 'Loading Stockfish 19...' : status.text}
          {thinking && <span className="thinking-dots">***</span>}
        </div>

        <div className="board-row" ref={boardWidth.ref}>
          <EvalBar evaluation={evaluation} height={boardWidth.width} orientation={orientation} thinking={!engineReady || evalPending} />
          <ChessBoard
            fen={fen}
            boardWidth={boardWidth.width}
            orientation={orientation}
            settings={settings}
            lastMove={lastMove}
            squareStyles={squareStyles}
            draggable={!gameOver && !thinking}
            onPieceDrop={handlePieceDrop}
            onSquareClick={handleSquareClick}
          />
        </div>
        <p className="board-hint">Drag pieces or click a piece then its destination square. Promotions auto-queen.</p>
      </div>

      <aside className="mode-side">
        <div className="side-card">
          <h3>Move List</h3>
          <div className="move-list" ref={moveListRef}>
            {history.length === 0 ? (
              <p className="muted">No moves yet.</p>
            ) : (
              history.map((san, index) => (
                <span key={index} className={`move-chip ${index === history.length - 1 ? 'latest' : ''}`}>
                  {index % 2 === 0 ? `${Math.floor(index / 2) + 1}. ` : ''}
                  {san}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="side-card">
          <h3>Position</h3>
          <div className="kv-row">
            <span>Evaluation</span>
            <strong className="mono">{formatEvaluation(evaluation)}</strong>
          </div>
          <div className="kv-row">
            <span>Turn</span>
            <strong>{game.turn() === 'w' ? 'White' : 'Black'}</strong>
          </div>
          <div className="kv-row">
            <span>Opponent</span>
            <strong>{bot.name} — {bot.elo} Elo</strong>
          </div>
          <div className="kv-row">
            <span>Engine</span>
            <strong>Stockfish 19</strong>
          </div>
        </div>

        <div className="side-card">
          <div className="side-card-header">
            <h3>Bot Roster</h3>
            <span className="moves-count">{BOTS.length} bots</span>
          </div>
          <BotRoster selectedId={botId} onSelect={setBotId} />
        </div>
      </aside>
    </div>
  );
}

export default PlayBot;
