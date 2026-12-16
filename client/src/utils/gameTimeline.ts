import { Chess } from 'chess.js';
import type { AnalysisResult, PieceColor } from '../types/chess';

export interface TimelineMove {
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  color: PieceColor;
}

export interface GameTimeline {
  /** FEN after each ply; index 0 is the starting position. */
  positions: string[];
  moves: TimelineMove[];
}

/**
 * A user-created branch that replaces the main line from `startPly` onward.
 * `startPly` is the number of main-line plies that stay untouched before the
 * branch begins (0 = branch from the starting position).
 */
export interface ActiveVariation {
  id: number;
  /** Main-game ply where this variation begins. */
  startPly: number;
  moves: TimelineMove[];
  /** Position after every variation move (no duplicate base position). */
  positions: string[];
  results: (AnalysisResult | null)[];
}

/** Replay a parsed game into FEN snapshots and verbose moves. */
export function buildTimeline(chess: Chess): GameTimeline {
  const replayed = new Chess();
  const positions: string[] = [replayed.fen()];
  const moves: TimelineMove[] = [];

  for (const move of chess.history({ verbose: true })) {
    replayed.move({ from: move.from, to: move.to, promotion: move.promotion } as never);
    positions.push(replayed.fen());
    moves.push({
      san: move.san,
      uci: move.from + move.to + (move.promotion ?? ''),
      from: move.from,
      to: move.to,
      promotion: move.promotion,
      color: move.color === 'w' ? 'white' : 'black',
    });
  }

  return { positions, moves };
}

/** Replay an engine principal variation into board positions and SAN moves. */
export function buildEngineLine(fen: string, uciMoves: string[]): GameTimeline {
  const chess = new Chess(fen);
  const positions: string[] = [chess.fen()];
  const moves: TimelineMove[] = [];

  for (const uci of uciMoves) {
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      } as never);
      if (!move) break;
      moves.push({
        san: move.san,
        uci: move.from + move.to + (move.promotion ?? ''),
        from: move.from,
        to: move.to,
        promotion: move.promotion,
        color: move.color === 'w' ? 'white' : 'black',
      });
      positions.push(chess.fen());
    } catch {
      // A partial engine line should never make the review board unusable.
      break;
    }
  }

  return { positions, moves };
}

/** Convert a UCI move (e.g. "e2e4") in a position to SAN ("e4"). */
export function uciToSan(fen: string, uci: string | null | undefined): string | null {
  if (!uci || uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    } as never);
    return move ? move.san : null;
  } catch {
    return null;
  }
}
