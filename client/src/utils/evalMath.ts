import type { EvalSnapshot, MoveClassification, PieceColor } from '../types/chess';

/**
 * Converts a White-POV evaluation into White's expected win probability (0-100).
 * Uses the standard logistic curve used by chess websites. Mate = 100/0.
 * This is what keeps the eval bar accurate instead of naively mapping
 * centipawns linearly (which makes a +1 position look almost equal).
 */
export function whiteWinProbability(evaluation: EvalSnapshot): number {
  if (evaluation.mate !== null) {
    return evaluation.mate > 0 ? 100 : 0;
  }
  const cp = evaluation.cp ?? 0;
  const win = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  return Math.max(0.5, Math.min(99.5, win));
}

export function winProbForColor(evaluation: EvalSnapshot, color: PieceColor): number {
  const white = whiteWinProbability(evaluation);
  return color === 'white' ? white : 100 - white;
}

/** Signed White-POV evaluation for display, e.g. "+1.3", "-0.4", "M3", "-M2". */
export function formatEvaluation(evaluation: EvalSnapshot | null | undefined): string {
  if (!evaluation) return '—';
  if (evaluation.mate !== null) {
    return `${evaluation.mate > 0 ? '' : '-'}M${Math.abs(evaluation.mate)}`;
  }
  const pawns = (evaluation.cp ?? 0) / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Per-move accuracy (Lichess formula) given how much win probability
 * the mover lost with the move.
 */
export function moveAccuracy(winProbLoss: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * Math.max(0, winProbLoss)) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Classify a move by how much win probability it cost the mover.
 * `wpBefore` / `wpAfter` are from the mover's point of view.
 */
export function classifyMove(params: {
  winProbLoss: number;
  isBestMove: boolean;
  wpBefore: number;
  wpAfter: number;
}): MoveClassification {
  const { winProbLoss, isBestMove, wpBefore, wpAfter } = params;

  // Brilliant: the engine's top move that flips a bad/normal position into a winning one.
  if (isBestMove && wpBefore <= 50 && wpAfter >= 72 && winProbLoss <= 4) {
    return 'brilliant';
  }
  if (isBestMove && winProbLoss <= 4) {
    return 'best';
  }
  if (winProbLoss >= 28) return 'blunder';
  if (winProbLoss >= 16) return 'mistake';
  if (winProbLoss >= 9) return 'inaccuracy';
  if (winProbLoss >= 4) return 'good';
  return 'excellent';
}

export function formatAccuracy(accuracy: number): string {
  return `${Math.round(accuracy)}%`;
}
