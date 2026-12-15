import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { StockfishEngine } from '../services/stockfish';
import type { AppSettings, EvalSnapshot } from '../types/chess';
import { formatEvaluation } from '../utils/evalMath';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';
import type { BoardSize } from '../hooks/useBoardWidth';

interface BotVsBotProps {
  settings: AppSettings;
  boardWidth: BoardSize;
}

const SKILL_PRESETS = [
  { value: 0, label: 'Beginner' },
  { value: 3, label: 'Easy' },
  { value: 6, label: 'Casual' },
  { value: 10, label: 'Intermediate' },
  { value: 14, label: 'Advanced' },
  { value: 17, label: 'Expert' },
  { value: 20, label: 'Maximum' },
];

function statusText(game: Chess): string {
  if (game.isCheckmate()) return `${game.turn() === 'w' ? 'Black' : 'White'} wins by checkmate`;
  if (game.isStalemate()) return 'Draw by stalemate';
  if (game.isInsufficientMaterial()) return 'Draw - insufficient material';
  if (game.isThreefoldRepetition()) return 'Draw by repetition';
  if (game.isDraw()) return 'Draw';
  if (game.inCheck()) return `${game.turn() === 'w' ? 'White' : 'Black'} is in check`;
  return `${game.turn() === 'w' ? 'White' : 'Black'} to move`;
}

export function BotVsBot({ settings, boardWidth }: BotVsBotProps) {
  const gameRef = useRef(new Chess());
  const engineRef = useRef<StockfishEngine | null>(null);
  const runningRef = useRef(false);
  const cancelledRef = useRef(false);

  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [fen, setFen] = useState(() => gameRef.current.fen());
  const [history, setHistory] = useState<string[]>([]);
  const [evaluation, setEvaluation] = useState<EvalSnapshot | null>(null);
  const [running, setRunning] = useState(false);
  const [thinkingSide, setThinkingSide] = useState<'white' | 'black' | null>(null);
  const [whiteSkill, setWhiteSkill] = useState(10);
  const [blackSkill, setBlackSkill] = useState(10);
  const [moveDelayMs, setMoveDelayMs] = useState(700);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  const setRunningState = (value: boolean) => {
    runningRef.current = value;
    setRunning(value);
  };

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
      cancelledRef.current = true;
      runningRef.current = false;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (moveListRef.current) moveListRef.current.scrollTop = moveListRef.current.scrollHeight;
  }, [history.length]);

  const step = useCallback(async () => {
    const engine = engineRef.current;
    const game = gameRef.current;
    if (!engine || !engineReady || game.isGameOver() || !runningRef.current) return false;

    const side = game.turn() === 'w' ? 'white' : 'black';
    const skill = side === 'white' ? whiteSkill : blackSkill;
    setThinkingSide(side);
    try {
      const result = await engine.search(game.fen(), {
        skill,
        depth: Math.min(16, 5 + Math.ceil(skill / 2)),
        timeoutMs: 12000,
      });
      if (cancelledRef.current || !runningRef.current) return false;
      if (!result.bestMove) {
        setRunningState(false);
        return false;
      }
      const best = result.bestMove;
      const move = game.move({ from: best.slice(0, 2) as any, to: best.slice(2, 4) as any, promotion: (best.length > 4 ? best[4] : undefined) as any });
      if (!move) {
        setRunningState(false);
        return false;
      }
      setFen(game.fen());
      setHistory(game.history());
      setEvaluation(result);
      return !game.isGameOver();
    } catch {
      if (!cancelledRef.current) setRunningState(false);
      return false;
    } finally {
      if (!cancelledRef.current) setThinkingSide(null);
    }
  }, [blackSkill, engineReady, whiteSkill]);

  // Game loop
  useEffect(() => {
    if (!running || !engineReady) return;
    cancelledRef.current = false;
    let timer: number | undefined;

    const tick = async () => {
      const keepGoing = await step();
      if (keepGoing && runningRef.current && !cancelledRef.current) {
        timer = window.setTimeout(tick, moveDelayMs);
      } else if (!keepGoing) {
        setRunningState(false);
      }
    };

    timer = window.setTimeout(tick, 150);
    return () => {
      cancelledRef.current = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [running, engineReady, step, moveDelayMs]);

  const reset = useCallback(() => {
    cancelledRef.current = true;
    setRunningState(false);
    setThinkingSide(null);
    gameRef.current = new Chess();
    setFen(gameRef.current.fen());
    setHistory([]);
    setEvaluation(null);
  }, []);

  const toggle = () => {
    if (gameRef.current.isGameOver()) {
      reset();
      setTimeout(() => setRunningState(true), 50);
      return;
    }
    if (running) {
      cancelledRef.current = true;
      setRunningState(false);
    } else {
      setRunningState(true);
    }
  };

  const gameOver = gameRef.current.isGameOver();

  return (
    <div className="play-layout">
      <div className="mode-main">
        <div className="mode-toolbar">
          <div className="toolbar-group">
            <span className="toolbar-label">White bot</span>
            <select value={whiteSkill} onChange={(e) => setWhiteSkill(Number(e.target.value))}>
              {SKILL_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}  |  {p.value}</option>
              ))}
            </select>
          </div>
          <div className="toolbar-group">
            <span className="toolbar-label">Black bot</span>
            <select value={blackSkill} onChange={(e) => setBlackSkill(Number(e.target.value))}>
              {SKILL_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}  |  {p.value}</option>
              ))}
            </select>
          </div>
          <div className="toolbar-group">
            <span className="toolbar-label">Move speed</span>
            <select value={moveDelayMs} onChange={(e) => setMoveDelayMs(Number(e.target.value))}>
              <option value={100}>Fast</option>
              <option value={400}>Normal</option>
              <option value={700}>Relaxed</option>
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
          {thinkingSide && <span className="thinking-dots"> {thinkingSide} thinking...</span>}
        </div>

        <div className="board-row" ref={boardWidth.ref}>
          <EvalBar evaluation={evaluation} height={boardWidth.width} orientation="white" thinking={!!thinkingSide} />
          <ChessBoard
            fen={fen}
            boardWidth={boardWidth.width}
            orientation="white"
            settings={settings}
            draggable={false}
          />
        </div>
        <p className="board-hint">Watch two Stockfish 19 bots play. Change strength or speed at any time.</p>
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
          <div className="kv-row"><span>White</span><strong>Level {whiteSkill}</strong></div>
          <div className="kv-row"><span>Black</span><strong>Level {blackSkill}</strong></div>
          <div className="kv-row"><span>Moves</span><strong>{history.length}</strong></div>
          <div className="kv-row"><span>Engine</span><strong>Stockfish 19</strong></div>
        </div>
      </aside>
    </div>
  );
}

export default BotVsBot;



