import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { StockfishEngine, terminalEvaluation } from '../services/stockfish';
import type { AppSettings, EvalSnapshot } from '../types/chess';
import { formatEvaluation } from '../utils/evalMath';
import { chooseBotMove } from '../utils/botPlay';
import { BOTS, botLabel, getBot } from '../constants/bots';
import { useBoardWidth } from '../hooks/useBoardWidth';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';

interface BotVsBotProps {
  settings: AppSettings;
}

const WHITE_DEFAULT = 'mrbeast';
const BLACK_DEFAULT = 'martin';

function statusText(game: Chess): string {
  if (game.isCheckmate()) return `${game.turn() === 'w' ? 'Black' : 'White'} wins by checkmate`;
  if (game.isStalemate()) return 'Draw by stalemate';
  if (game.isInsufficientMaterial()) return 'Draw - insufficient material';
  if (game.isThreefoldRepetition()) return 'Draw by repetition';
  if (game.isDraw()) return 'Draw';
  if (game.inCheck()) return `${game.turn() === 'w' ? 'White' : 'Black'} is in check`;
  return `${game.turn() === 'w' ? 'White' : 'Black'} to move`;
}

export function BotVsBot({ settings }: BotVsBotProps) {
  const boardWidth = useBoardWidth(600, 220);
  const gameRef = useRef(new Chess());
  const engineRef = useRef<StockfishEngine | null>(null);
  const runningRef = useRef(false);
  /** Incremented whenever a run is paused/restarted so stale async steps are ignored. */
  const runTokenRef = useRef(0);

  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [fen, setFen] = useState(() => gameRef.current.fen());
  const [history, setHistory] = useState<string[]>([]);
  const [evaluation, setEvaluation] = useState<EvalSnapshot | null>(null);
  const [evalPending, setEvalPending] = useState(false);
  const [running, setRunning] = useState(false);
  const [thinkingSide, setThinkingSide] = useState<'white' | 'black' | null>(null);
  const [whiteBotId, setWhiteBotId] = useState(WHITE_DEFAULT);
  const [blackBotId, setBlackBotId] = useState(BLACK_DEFAULT);
  const [moveDelayMs, setMoveDelayMs] = useState(400);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  const whiteBot = getBot(whiteBotId);
  const blackBot = getBot(blackBotId);

  const stopRun = useCallback(() => {
    runTokenRef.current += 1;
    runningRef.current = false;
    setRunning(false);
    setThinkingSide(null);
  }, []);

  const startRun = useCallback(() => {
    runningRef.current = true;
    setRunning(true);
  }, []);

  useEffect(() => {
    const engine = new StockfishEngine();
    engineRef.current = engine;
    let mounted = true;
    engine
      .init()
      .then(() => mounted && setEngineReady(true))
      .catch((error: unknown) => mounted && setEngineError(error instanceof Error ? error.message : 'Failed to load Stockfish'));
    return () => {
      mounted = false;
      runTokenRef.current += 1;
      runningRef.current = false;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (moveListRef.current) moveListRef.current.scrollTop = moveListRef.current.scrollHeight;
  }, [history.length]);

  /** Play one move for the side to move. Returns true when the game should continue. */
  const step = useCallback(
    async (token: number): Promise<boolean> => {
      const engine = engineRef.current;
      const game = gameRef.current;
      if (!engine || !engineReady || game.isGameOver() || !runningRef.current || runTokenRef.current !== token) return false;

      const side = game.turn() === 'w' ? 'white' : 'black';
      const bot = getBot(side === 'white' ? whiteBotId : blackBotId);
      setThinkingSide(side);
      try {
        const choice = await chooseBotMove(game, bot, engine);
        if (runTokenRef.current !== token || !runningRef.current) return false;
        if (!choice) return false;
        const move = game.move({
          from: choice.from as never,
          to: choice.to as never,
          promotion: (choice.promotion ?? undefined) as never,
        });
        if (!move) return false;
        setFen(game.fen());
        setHistory(game.history());
        return !game.isGameOver();
      } catch {
        return false;
      } finally {
        if (runTokenRef.current === token) setThinkingSide(null);
      }
    },
    [blackBotId, engineReady, whiteBotId],
  );

  // Accurate White-POV evaluation of the position currently on the board.
  // Terminal positions resolve immediately; played positions get a fresh search.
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
    setEvaluation(null);
    setEvalPending(true);
    const timer = setTimeout(async () => {
      try {
        const engine = engineRef.current;
        if (!engine) return;
        const result = await engine.search(fen, { depth: 9, timeoutMs: 8000 });
        if (!stale) {
          setEvaluation(result);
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

  // Game loop: each start/option change begins a fresh token so in-flight steps are dropped.
  useEffect(() => {
    if (!running || !engineReady) return;
    const token = runTokenRef.current + 1;
    runTokenRef.current = token;
    let timer: number | undefined;

    const tick = async () => {
      const keepGoing = await step(token);
      if (runTokenRef.current !== token) return;
      if (keepGoing && runningRef.current) {
        timer = window.setTimeout(tick, moveDelayMs);
      } else {
        runningRef.current = false;
        setRunning(false);
      }
    };

    timer = window.setTimeout(tick, 150);
    return () => {
      if (timer) window.clearTimeout(timer);
      // Invalidate this run when the loop is torn down (pause, reset, option change, unmount).
      if (runTokenRef.current === token) runTokenRef.current = token + 1;
    };
  }, [running, engineReady, step, moveDelayMs]);

  const resetBoard = useCallback(() => {
    gameRef.current = new Chess();
    // The evaluation effect clears/replaces the eval whenever the FEN changes;
    // if the board was already at the start position, the current start eval
    // stays valid.
    setFen(gameRef.current.fen());
    setHistory([]);
  }, []);

  const reset = useCallback(() => {
    stopRun();
    resetBoard();
  }, [resetBoard, stopRun]);

  const toggle = () => {
    if (running) {
      stopRun();
      return;
    }
    if (gameRef.current.isGameOver()) resetBoard();
    startRun();
  };

  const gameOver = gameRef.current.isGameOver();

  return (
    <div className="play-layout">
      <div className="mode-main">
        <div className="mode-toolbar">
          <div className="toolbar-group">
            <span className="toolbar-label">White bot</span>
            <select value={whiteBotId} onChange={(e) => setWhiteBotId(e.target.value)} aria-label="White bot">
              {BOTS.map((b) => (
                <option key={b.id} value={b.id}>{botLabel(b)}</option>
              ))}
            </select>
          </div>
          <div className="toolbar-group">
            <span className="toolbar-label">Black bot</span>
            <select value={blackBotId} onChange={(e) => setBlackBotId(e.target.value)} aria-label="Black bot">
              {BOTS.map((b) => (
                <option key={b.id} value={b.id}>{botLabel(b)}</option>
              ))}
            </select>
          </div>
          <div className="toolbar-group">
            <span className="toolbar-label">Move speed</span>
            <select value={moveDelayMs} onChange={(e) => setMoveDelayMs(Number(e.target.value))} aria-label="Move speed">
              <option value={100}>Fast</option>
              <option value={400}>Normal</option>
              <option value={900}>Relaxed</option>
              <option value={1500}>Slow</option>
            </select>
          </div>
          <div className="toolbar-spacer" />
          <button className="btn btn-green" onClick={toggle} disabled={!engineReady && !engineError}>
            {running ? 'Pause' : gameOver ? 'New match' : 'Start'}
          </button>
          <button className="btn btn-ghost" onClick={reset}>Reset</button>
        </div>

        <div className={`mode-status ${gameOver ? 'tone-good' : 'tone-normal'}`}>
          <span className="status-dot" />
          {engineError ? `Engine error: ${engineError}` : !engineReady ? 'Loading Stockfish 19...' : statusText(gameRef.current)}
          {thinkingSide && (
            <span className="thinking-dots">
              {' '}{thinkingSide === 'white' ? whiteBot.name : blackBot.name} thinking...
            </span>
          )}
        </div>

        <div className="board-row" ref={boardWidth.ref}>
          <EvalBar evaluation={evaluation} height={boardWidth.width} orientation="white" thinking={!engineReady || evalPending} />
          <ChessBoard
            fen={fen}
            boardWidth={boardWidth.width}
            orientation="white"
            settings={settings}
            draggable={false}
          />
        </div>
        <p className="board-hint">
          Watch two bots play. Pick any two of the seven bots — from Martin (250 Elo) to Stockfish (3200 Elo) — and change strength or speed at any time.
        </p>
      </div>

      <aside className="mode-side">
        <div className="side-card">
          <h3>Move List</h3>
          <div className="move-list" ref={moveListRef}>
            {history.length === 0 ? <p className="muted">No moves yet. Press Start.</p> : history.map((san, index) => (
              <span key={index} className={`move-chip ${index === history.length - 1 ? 'latest' : ''}`}>
                {index % 2 === 0 ? `${Math.floor(index / 2) + 1}. ` : ''}{san}
              </span>
            ))}
          </div>
        </div>

        <div className="side-card">
          <h3>Match</h3>
          <div className="kv-row"><span>Evaluation</span><strong className="mono">{formatEvaluation(evaluation)}</strong></div>
          <div className="kv-row"><span>White</span><strong>{whiteBot.name} — {whiteBot.elo} Elo</strong></div>
          <div className="kv-row"><span>Black</span><strong>{blackBot.name} — {blackBot.elo} Elo</strong></div>
          <div className="kv-row"><span>Moves</span><strong>{history.length}</strong></div>
          <div className="kv-row"><span>Engine</span><strong>Stockfish 19</strong></div>
        </div>

        <div className="side-card">
          <div className="side-card-header">
            <h3>Bot Roster</h3>
            <span className="moves-count">{BOTS.length} bots</span>
          </div>
          <div className="bot-roster" role="list" aria-label="Bot roster">
            {BOTS.map((bot) => (
              <div className="bot-row bot-row-static" role="listitem" key={bot.id} title={`${botLabel(bot)} — ${bot.title}`}>
                <span className="bot-avatar" style={{ background: bot.color }} aria-hidden="true">{bot.initials}</span>
                <span className="bot-row-main">
                  <span className="bot-row-name">{bot.name}</span>
                  <span className="bot-row-title">{bot.title}</span>
                </span>
                <span className="bot-row-elo"><span className="mono">{bot.elo}</span> Elo</span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

export default BotVsBot;
