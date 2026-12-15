import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
type Square = string;
type CustomSquareStyles = Record<string, Record<string, string | number>>;
import { StockfishEngine } from '../services/stockfish';
import type { AppSettings, EvalSnapshot } from '../types/chess';
import { formatEvaluation } from '../utils/evalMath';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';
import type { BoardSize } from '../hooks/useBoardWidth';

interface PlayBotProps {
  settings: AppSettings;
  boardWidth: BoardSize;
}

type HumanColor = 'white' | 'black';

const SKILL_PRESETS = [
  { value: 0, label: 'Beginner' },
  { value: 3, label: 'Easy' },
  { value: 6, label: 'Casual' },
  { value: 10, label: 'Intermediate' },
  { value: 14, label: 'Advanced' },
  { value: 17, label: 'Expert' },
  { value: 20, label: 'Maximum' },
];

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

export function PlayBot({ settings, boardWidth }: PlayBotProps) {
  const gameRef = useRef(new Chess());
  const engineRef = useRef<StockfishEngine | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);

  const [fen, setFen] = useState(() => gameRef.current.fen());
  const [humanColor, setHumanColor] = useState<HumanColor>('white');
  const [skill, setSkill] = useState(6);
  const [thinking, setThinking] = useState(false);
  const [evaluation, setEvaluation] = useState<EvalSnapshot | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [targets, setTargets] = useState<Square[]>([]);
  const [lastMove, setLastMove] = useState<[Square, Square] | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  const game = gameRef.current;
  const orientation = humanColor;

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

  // Quick evaluation for the eval bar
  useEffect(() => {
    if (!engineReady) return;
    if (gameRef.current.isGameOver()) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const result = await engineRef.current?.search(gameRef.current.fen(), { depth: 9, timeoutMs: 8000 });
        if (!stale && result) setEvaluation(result);
      } catch {
        /* engine disposed */
      }
    }, 250);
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

    let cancelled = false;
    const timer = setTimeout(async () => {
      setThinking(true);
      try {
        const engine = engineRef.current;
        if (!engine) return;
        const result = await engine.search(current.fen(), {
          skill,
          depth: Math.min(16, 5 + Math.ceil(skill / 2)),
          timeoutMs: 10000,
        });
        if (cancelled || !result.bestMove) return;
        const best = result.bestMove;
        const move = current.move({ from: best.slice(0, 2) as any, to: best.slice(2, 4) as any, promotion: (best.length > 4 ? best[4] : undefined) as any });
        if (move) {
          setFen(current.fen());
          setLastMove([move.from as Square, move.to as Square]);
          setHistory(current.history());
          setSelected(null);
          setTargets([]);
          setEvaluation(result);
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
  }, [fen, humanColor, skill, engineReady]);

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
        const move = current.move({ from: from as any, to: to as any, promotion: 'q' });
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

      const piece = current.get(square as any);
      const ownColor = humanColor === 'white' ? 'w' : 'b';
      if (piece && piece.color === ownColor) {
        setSelected(square);
        setTargets(current.moves({ square: square as any, verbose: true }).map((move: any) => move.to as string));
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
    setEvaluation(null);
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
            <span className="toolbar-label">Bot strength</span>
            <select value={skill} onChange={(event) => setSkill(Number(event.target.value))}>
              {SKILL_PRESETS.map((preset) => (
                <option key={preset.value} value={preset.value}>
                  {preset.label}  |  level {preset.value}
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
          <EvalBar evaluation={evaluation} height={boardWidth.width} orientation={orientation} thinking={thinking} />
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
            <span>Bot level</span>
            <strong>{skill}</strong>
          </div>
          <div className="kv-row">
            <span>Engine</span>
            <strong>Stockfish 19</strong>
          </div>
        </div>
      </aside>
    </div>
  );
}

export default PlayBot;




