import { Chess } from 'chess.js';

/**
 * Material values in centipawns used for static sacrifice detection.
 * Kings are intentionally huge: a king can never be won, so any capture
 * sequence that would "win" a king is discarded by the search below.
 */
const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20_000,
};

/** Only a knight, bishop, rook or queen counts as a piece for sacrifices. */
export const PIECE_SACRIFICE_MIN_VALUE = 300;
/**
 * Net material a sacrifice must give up (in centipawns) after accounting for
 * what the move captured. Equal trades and near-equal bishop/knight swaps are
 * not sacrifices.
 */
export const PIECE_SACRIFICE_MIN_LOSS = 100;

export interface SacrificeAnalysis {
  /**
   * True when the move itself gives up a real piece (not just a pawn) at a
   * net material loss: the moved piece lands en prise, or the move leaves
   * another piece newly capturable for a profit (e.g. by moving a defender).
   */
  isPieceSacrifice: boolean;
  /** Largest net material (centipawns) the opponent can win by capturing after the move. */
  materialGiven: number;
  /** True when the position is stalemate, or a profitable capture of the sacrifice leaves the mover stalemated. */
  causesStalemateDraw: boolean;
  /**
   * True when a piece that was already profitably capturable before the move
   * is still hanging after it. Ignoring a hanging piece only counts as a
   * sacrifice when the move forces mate (the opponent never gets to take it).
   */
  ignoredHangingPiece: boolean;
}

const NO_SACRIFICE: SacrificeAnalysis = {
  isPieceSacrifice: false,
  materialGiven: 0,
  causesStalemateDraw: false,
  ignoredHangingPiece: false,
};

function pieceValue(type: string): number {
  return PIECE_VALUES[type] ?? 0;
}

function opposite(color: 'w' | 'b'): 'w' | 'b' {
  return color === 'w' ? 'b' : 'w';
}

interface VerboseCapture {
  from: string;
  to: string;
  promotion?: string;
}

/**
 * Classic static exchange evaluation on a single square.
 * Returns the maximum net material (centipawns) `attacker` can win by
 * starting a capture sequence on `target` (0 means no profitable capture).
 */
function seeGain(chess: Chess, target: string, attacker: 'w' | 'b', depth = 0): number {
  if (depth > 10) return 0;

  const attackerSquares = chess.attackers(target as never, attacker);
  if (attackerSquares.length === 0) return 0;

  let best = 0;
  for (const from of attackerSquares) {
    const attackerPiece = chess.get(from as never);
    const victim = chess.get(target as never);
    if (!attackerPiece || !victim || victim.color === attacker) continue;

    const line = new Chess(chess.fen());
    const reachesLastRank = attackerPiece.type === 'p' && (target[1] === '1' || target[1] === '8');
    let moved;
    try {
      moved = line.move({
        from,
        to: target,
        promotion: reachesLastRank ? 'q' : undefined,
      } as never);
    } catch {
      // Pinned / illegal captures are not real attackers.
      continue;
    }
    if (!moved) continue;

    const victimValue = pieceValue(victim.type);
    const recapture = seeGain(line, target, opposite(attacker), depth + 1);
    const gain = victimValue - recapture;
    if (gain > best) best = gain;
  }
  return best;
}

/**
 * Real pieces of `mover` that the opponent could profitably capture if it
 * were the opponent's turn in `fen` (used to spot ignored hanging pieces).
 */
function findHangingPieces(fen: string, mover: 'w' | 'b'): { square: string; type: string }[] {
  const opponent = opposite(mover);
  const fields = fen.trim().split(/\s+/);
  if (fields.length < 2) return [];
  // Flip the side to move so SEE can check the opponent's capture legality.
  fields[1] = opponent;
  fields[3] = '-';

  const pieces: { square: string; type: string }[] = [];
  try {
    const probe = new Chess(fields.join(' '));
    for (const row of probe.board()) {
      for (const square of row) {
        if (!square || square.color !== mover || pieceValue(square.type) < PIECE_SACRIFICE_MIN_VALUE) {
          continue;
        }
        const gain = seeGain(probe, square.square, opponent);
        if (gain >= PIECE_SACRIFICE_MIN_LOSS) {
          pieces.push({ square: square.square, type: square.type });
        }
      }
    }
  } catch {
    return [];
  }
  return pieces;
}

function isStalemateAfterCapture(after: Chess, capture: VerboseCapture): boolean {
  const line = new Chess(after.fen());
  try {
    const made = line.move({
      from: capture.from,
      to: capture.to,
      promotion: capture.promotion,
    } as never);
    return Boolean(made) && line.isStalemate();
  } catch {
    return false;
  }
}

/**
 * Detect whether a move is a piece sacrifice and whether it is a stalemate
 * resource. Works from the position before the move so it can be used for
 * full-game review and exploratory branches alike.
 *
 * A move is a piece sacrifice when, after it is played, the opponent has a
 * legal capture that wins material (positive SEE), the captured piece is a
 * knight, bishop, rook or queen, and the move itself created that loss:
 *   - moving a piece en prise,
 *   - capturing a lesser piece with a higher-valued piece that is recaptured,
 *   - moving a defender away so another piece becomes newly capturable.
 * Plain pawn sacrifices and equal trades never qualify.
 *
 * A piece that was already profitably capturable before the move and is
 * simply left hanging is reported separately as `ignoredHangingPiece`. It
 * only becomes a sacrifice when the move forces mate, because the opponent
 * never gets a turn to take it.
 */
export function analyzeMoveSacrifice(fenBefore: string, uci: string): SacrificeAnalysis {
  if (!fenBefore || uci.length < 4) return NO_SACRIFICE;

  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.length > 4 ? uci[4] : undefined;

  const after = new Chess(fenBefore);
  let played;
  try {
    played = after.move({ from, to, promotion } as never);
  } catch {
    return NO_SACRIFICE;
  }
  if (!played) return NO_SACRIFICE;

  const mover = played.color;
  const opponent = opposite(mover);
  const capturedValue = played.captured ? pieceValue(played.captured) : 0;

  // Immediate stalemate: no capture is possible, so judge the offer statically.
  // A real piece counts when it sits attacked and the capture would outweigh
  // whatever the move itself captured (so ordinary trades are not sacrifices).
  if (after.isStalemate()) {
    const moved = after.get(to as never);
    const movedValue = moved ? pieceValue(moved.type) : 0;
    const attacked = after.attackers(to as never, opponent).length > 0;
    const offeredLoss = attacked ? movedValue - capturedValue : 0;
    const isPieceSacrifice =
      movedValue >= PIECE_SACRIFICE_MIN_VALUE && offeredLoss >= PIECE_SACRIFICE_MIN_LOSS;
    return {
      isPieceSacrifice,
      materialGiven: isPieceSacrifice ? offeredLoss : 0,
      causesStalemateDraw: true,
      ignoredHangingPiece: false,
    };
  }

  const hangingBefore = findHangingPieces(fenBefore, mover);

  // An already-hanging piece left untouched is only "ignored", not a new
  // sacrifice. A checking move (including checkmate) can make it temporarily
  // uncapturable, so use attackers there; otherwise check that it is still a
  // profitable capture in the resulting position.
  let ignoredHangingPiece = false;
  const checking = after.inCheck();
  for (const hanging of hangingBefore) {
    if (hanging.square === from || hanging.square === to) continue;
    const remaining = after.get(hanging.square as never);
    if (!remaining || remaining.color !== mover || remaining.type !== hanging.type) continue;
    const stillHanging = checking
      ? after.attackers(hanging.square as never, opponent).length > 0
      : seeGain(after, hanging.square, opponent) >= PIECE_SACRIFICE_MIN_LOSS;
    if (stillHanging) {
      ignoredHangingPiece = true;
      break;
    }
  }

  if (after.isCheckmate()) {
    return { isPieceSacrifice: false, materialGiven: 0, causesStalemateDraw: false, ignoredHangingPiece };
  }

  const captures = (after.moves({ verbose: true }) as unknown as VerboseCapture[])
    .filter((move) => Boolean((move as { captured?: string }).captured));
  if (captures.length === 0) {
    return { ...NO_SACRIFICE, ignoredHangingPiece };
  }

  const targets = new Set(captures.map((move) => move.to));
  let materialGiven = 0;
  let isPieceSacrifice = false;
  let causesStalemateDraw = false;

  for (const target of targets) {
    const victim = after.get(target as never);
    if (!victim || victim.color !== mover) continue;

    const gain = seeGain(after, target, opponent);
    if (gain <= 0) continue;

    // Material the move itself captured only offsets a capture on the same
    // square; an equal trade (e.g. QxQ recaptured) is not a sacrifice.
    const offset = target === to ? capturedValue : 0;
    const netLoss = gain - offset;
    if (netLoss < PIECE_SACRIFICE_MIN_LOSS) continue;

    if (netLoss > materialGiven) materialGiven = netLoss;

    if (!causesStalemateDraw) {
      for (const capture of captures) {
        if (capture.to !== target) continue;
        if (isStalemateAfterCapture(after, capture)) {
          causesStalemateDraw = true;
          break;
        }
      }
    }

    // A piece that was already hanging on another square was not given up by
    // this move; it is tracked as ignoredHangingPiece instead.
    if (
      target !== to &&
      hangingBefore.some((hanging) => hanging.square === target && hanging.type === victim.type)
    ) {
      ignoredHangingPiece = true;
      continue;
    }

    if (pieceValue(victim.type) >= PIECE_SACRIFICE_MIN_VALUE) isPieceSacrifice = true;
  }

  return { isPieceSacrifice, materialGiven, causesStalemateDraw, ignoredHangingPiece };
}
