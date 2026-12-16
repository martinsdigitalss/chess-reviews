import type { AnalysisResult, EvalSnapshot, MoveClassification, PieceColor } from '../types/chess';

const MATE_VALUE_CP = 10_000;

/**
 * Converts a White-POV evaluation into White's expected win probability (0-100).
 * Mate = 100/0. This is used for move classification and the eval bar.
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

/** A bounded centipawn value from one player's point of view. */
export function evaluationCpForColor(evaluation: EvalSnapshot, color: PieceColor): number {
  const whiteValue = evaluation.mate !== null
    ? Math.sign(evaluation.mate) * MATE_VALUE_CP
    : evaluation.cp ?? 0;
  return color === 'white' ? whiteValue : -whiteValue;
}

/** Centipawns given up by the mover. Search improvements never count as negative loss. */
export function centipawnLoss(before: EvalSnapshot, after: EvalSnapshot, color: PieceColor): number {
  return Math.max(0, evaluationCpForColor(before, color) - evaluationCpForColor(after, color));
}

/** Signed White-POV evaluation for display, e.g. "+1.3", "-0.4", "M3", "-M2". */
export function formatEvaluation(evaluation: EvalSnapshot | null | undefined): string {
  if (!evaluation) return '-';
  if (evaluation.mate !== null) {
    return `${evaluation.mate > 0 ? '' : '-'}M${Math.abs(evaluation.mate)}`;
  }
  const pawns = (evaluation.cp ?? 0) / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Per-move accuracy from the win probability the move gave away.
 *
 * The curve is the CAPS2-style exponential fit used by win-probability based
 * reviews: small drops in winning chances keep the move near 100, while a
 * large drop collapses the score. Because the input is win probability and
 * not raw centipawns, losing a pawn in an equal position hurts far more than
 * losing the same pawn in a position that is already completely won.
 *
 * `winProbLoss` is measured in percentage points (0-100).
 */
const ACCURACY_SCALE = 103.1668;
const ACCURACY_DECAY = 0.04354;
const ACCURACY_OFFSET = 3.1669;

export function moveAccuracy(winProbLoss: number): number {
  const loss = Math.max(0, Math.min(100, winProbLoss));
  const accuracy = ACCURACY_SCALE * Math.exp(-ACCURACY_DECAY * loss) - ACCURACY_OFFSET;
  return Math.max(0, Math.min(100, accuracy));
}

/**
 * Compress a raw 0-100 game score into the 50-95 "school grade" range.
 * A perfect game lands on 95 and a catastrophic one never drops below 50,
 * which keeps scores readable and comparable instead of clustering at the
 * extremes.
 */
export function compressGameAccuracy(rawAccuracy: number): number {
  const raw = Math.max(0, Math.min(100, rawAccuracy));
  return 50 + raw * 0.45;
}

/**
 * Game accuracy is a weighted harmonic mean of the move accuracies:
 *  - the harmonic mean punishes big mistakes far more than a linear average,
 *  - moves that gave up a lot of winning chance carry more weight,
 *  - the result is compressed into the 50-95 CAPS2-style range.
 *
 * The formula follows the published win-probability accuracy model rather
 * than a proprietary service's exact implementation.
 */
export function gameAccuracy(moves: AnalysisResult[]): number {
  if (moves.length === 0) return 0;

  let totalWeight = 0;
  let weightedReciprocal = 0;
  for (const move of moves) {
    // A floor of 1 keeps a single 0% move from producing a division by zero.
    const accuracy = Math.max(1, Math.min(100, move.accuracy));
    const weight = 1 + Math.min(1, Math.max(0, move.winProbLoss) / 25);
    totalWeight += weight;
    weightedReciprocal += weight / accuracy;
  }

  const raw = totalWeight / weightedReciprocal;
  return compressGameAccuracy(raw);
}

export interface ClassifyMoveParams {
  winProbLoss: number;
  centipawnLoss?: number;
  isBestMove: boolean;
  /** Win probability (0-100) for the mover before the move. */
  wpBefore: number;
  /** Win probability (0-100) for the mover after the move. */
  wpAfter: number;
  /** True when the immediately preceding opponent move was a blunder. */
  opponentBlunder?: boolean;
  /** True when the move matches the opening book for the game's opening. */
  isBookMove?: boolean;
  /**
   * True when the move gives up a real piece (knight, bishop, rook or queen):
   * the opponent can win material by capturing after the move. Mandatory for
   * Brilliant — without a piece sacrifice a move can never be Brilliant.
   */
  isPieceSacrifice?: boolean;
  /** True when the engine sees a forced mate for the mover after this move. */
  forcesMate?: boolean;
  /**
   * True when the move leads to a stalemate draw, either immediately or after
   * the opponent accepts the sacrifice.
   */
  causesStalemateDraw?: boolean;
}

/**
 * Classify a move by how much winning chance and evaluation it cost the mover.
 *
 * Brilliant always requires a piece sacrifice, and only qualifies when that
 * sacrifice is sound:
 *   - it forces mate (even if it ignores a hanging piece),
 *   - the evaluation stays clearly winning for the sacrificer,
 *   - it turns a huge disadvantage into a favourable position, or
 *   - it secures a stalemate draw from a losing position.
 *
 * A winning player who sacrifices a piece for stalemate throws away the win
 * for a draw and is classified as a Miss. A missed punishment of an opponent
 * blunder is also a Miss regardless of material or centipawn loss.
 */
export function classifyMove(params: ClassifyMoveParams): MoveClassification {
  const {
    winProbLoss,
    centipawnLoss: cpLoss = 0,
    isBestMove,
    wpBefore,
    wpAfter,
    opponentBlunder = false,
    isBookMove = false,
    isPieceSacrifice = false,
    forcesMate = false,
    causesStalemateDraw = false,
  } = params;

  if (isBookMove) return 'book';

  const stalemateDraw = causesStalemateDraw && wpAfter >= 45 && wpAfter <= 55;

  // Winning side gives up a win for a stalemate draw: throw = Miss.
  if (stalemateDraw && wpBefore >= 60 && winProbLoss >= 10) {
    return 'miss';
  }

  // Losing side sacrifices a piece to force stalemate: saving a draw is Brilliant.
  if (isPieceSacrifice && stalemateDraw && wpBefore <= 40) {
    return 'brilliant';
  }

  if (isPieceSacrifice) {
    // Sound sacrifices: keep a clearly winning position for the sacrificer
    // (~+2.5 pawns or better) without throwing away much win chance, or turn
    // a large disadvantage into a favourable position.
    const keepsWinningEdge = wpAfter >= 70 && winProbLoss <= 8;
    const comeback = wpBefore <= 32 && wpAfter >= 55;
    if (forcesMate || keepsWinningEdge || comeback) {
      return 'brilliant';
    }
  }

  if (isBestMove && wpBefore > 50 && wpBefore <= 65 && wpAfter >= 78 && winProbLoss <= 2) {
    return 'great';
  }

  // Miss takes absolute priority over Blunder: if the opponent just blundered
  // and this player failed to capitalize (win probability dropped at all), the
  // move is a Miss — no matter how much material or centipawns it cost.
  const failedToCapitalize = opponentBlunder && winProbLoss >= 4;
  if (failedToCapitalize) return 'miss';

  // An exact engine match is Best unless the move was itself severe enough to
  // be a Blunder (checked below). This restores genuine Best moves that a
  // shallow follow-up search might otherwise downgrade.
  if (isBestMove) return 'best';

  const severeLoss = winProbLoss >= 28 || (cpLoss >= 350 && winProbLoss >= 15);
  if (severeLoss) return 'blunder';

  if (winProbLoss >= 15) return 'mistake';
  if (winProbLoss >= 7) return 'inaccuracy';
  if (winProbLoss >= 2.5) return 'good';
  return 'excellent';
}

export function formatAccuracy(accuracy: number): string {
  return `${Math.round(accuracy)}%`;
}
