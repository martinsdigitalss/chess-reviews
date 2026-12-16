import { Chess } from 'chess.js';
import type {
  AnalysisResult,
  EvalSnapshot,
  PieceColor,
} from '../types/chess';
import {
  centipawnLoss,
  classifyMove,
  moveAccuracy,
  winProbForColor,
} from './evalMath';
import { isBookMove } from './openingBook';
import { analyzeMoveSacrifice } from './sacrifice';

const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface ParsedMove {
  uci: string;
  san: string;
  color: PieceColor;
}

export interface MoveAnalysisInput {
  /** Zero-based ply in the complete game/active variation. */
  ply: number;
  move: ParsedMove;
  before: EvalSnapshot;
  after: EvalSnapshot;
  /** Full SAN history through this move, used for opening-book matching. */
  historySans: string[];
  opening?: { eco?: string; ecoUrl?: string };
  /** The immediately preceding move, when it belongs to the opponent. */
  previousResult?: AnalysisResult | null;
  /** FEN immediately before the move, used to detect piece sacrifices. */
  fenBefore?: string;
}

/** Shared by full-game review and every user-played variation move. */
export function createMoveAnalysis({
  ply,
  move,
  before,
  after,
  historySans,
  opening,
  previousResult,
  fenBefore,
}: MoveAnalysisInput): AnalysisResult {
  const { uci, san, color } = move;
  const wpBefore = winProbForColor(before, color);
  const wpAfter = winProbForColor(after, color);
  const winProbLoss = Math.max(0, wpBefore - wpAfter);
  const cpLoss = centipawnLoss(before, after, color);
  const engineBestMove = before.bestMove ?? before.pv[0];
  const isBestMove = !!engineBestMove && engineBestMove === uci;
  const isBook = isBookMove({
    eco: opening?.eco,
    ecoUrl: opening?.ecoUrl,
    historySans,
    ply: ply + 1,
  });
  const opponentBlunder = previousResult?.color !== color && previousResult?.classification === 'blunder';

  const sacrifice = fenBefore ? analyzeMoveSacrifice(fenBefore, uci) : null;
  const forcesMate =
    after.mate !== null && (color === 'white' ? after.mate > 0 : after.mate < 0);
  // Ignoring an already-hanging piece counts as a sacrifice only when the
  // move forces mate, so the opponent never gets to take it.
  const isPieceSacrifice =
    Boolean(sacrifice?.isPieceSacrifice) ||
    Boolean(forcesMate && sacrifice?.ignoredHangingPiece);

  const classification = classifyMove({
    winProbLoss,
    centipawnLoss: cpLoss,
    isBestMove,
    wpBefore,
    wpAfter,
    opponentBlunder,
    isBookMove: isBook,
    isPieceSacrifice,
    forcesMate,
    causesStalemateDraw: sacrifice?.causesStalemateDraw ?? false,
  });

  return {
    ply,
    moveNumber: Math.floor(ply / 2) + 1,
    san,
    uci,
    color,
    classification,
    evalBefore: before,
    evalAfter: after,
    winProbLoss,
    centipawnLoss: cpLoss,
    accuracy: moveAccuracy(winProbLoss),
    isBestMove,
    isBookMove: isBook,
  };
}

/** Replay the UCI moves to obtain the FEN before every ply (index 0 = start). */
function replayFens(parsed: ParsedMove[]): string[] {
  const chess = new Chess(STANDARD_START_FEN);
  const fens = [chess.fen()];
  for (const move of parsed) {
    try {
      const played = chess.move({
        from: move.uci.slice(0, 2),
        to: move.uci.slice(2, 4),
        promotion: move.uci.length > 4 ? move.uci[4] : undefined,
      } as never);
      if (!played) break;
    } catch {
      break;
    }
    fens.push(chess.fen());
  }
  return fens;
}

/**
 * Classify a complete replay in order so Miss can inspect the opponent's
 * previous move and Brilliant can inspect the position before each move.
 */
export function buildAnalysis(
  snapshots: EvalSnapshot[],
  parsed: ParsedMove[],
  opening?: { eco?: string; ecoUrl?: string },
  /** FENs after each ply (index 0 = start position). Replayed when omitted. */
  positions?: string[],
): AnalysisResult[] {
  const results: AnalysisResult[] = [];
  const historySans = parsed.map((move) => move.san);
  const fens = positions && positions.length >= parsed.length ? positions : replayFens(parsed);

  for (let ply = 0; ply < parsed.length; ply += 1) {
    const previousResult = results[ply - 1] ?? null;
    results.push(createMoveAnalysis({
      ply,
      move: parsed[ply],
      before: snapshots[ply],
      after: snapshots[ply + 1],
      historySans,
      opening,
      previousResult,
      fenBefore: fens[ply],
    }));
  }

  return results;
}

/** Arrow drawn on the board: [from, to, color]. */
export type CorrectionArrow = [string, string, string];

/**
 * The engine's preferred move when the played move was not the engine's top
 * choice. Every non-best move qualifies — including near-best moves such as
 * Excellent or Good — because the better move was still available.
 */
export function getBestMoveCorrection(result: AnalysisResult | null): CorrectionArrow | null {
  if (!result || result.isBestMove) return null;
  const best = result.evalBefore.bestMove ?? result.evalBefore.pv[0];
  if (!best || best.length < 4) return null;
  return [best.slice(0, 2), best.slice(2, 4), '#e74c3c'];
}

export interface ShowcaseMove {
  move: AnalysisResult;
  /** Winning-chance gap between the engine's first and second choices. */
  onlyMoveGap: number;
  score: number;
}

/**
 * Converts every 3rd Best move into a Great move, automatically and
 * deterministically. Best moves are sorted by the engine's choice gap
 * (how much stronger the best move is than the runner-up) so the most
 * decisive engine-approved moves become Great first.
 *
 * Rule: for every 3 Best moves, exactly 1 is reclassified as Great.
 *   - 3 Best  -> 1 Great (2 Best remain)
 *   - 9 Best  -> 3 Great (6 Best remain)
 *
 * The conversion is applied to a copy of the results; originals are untouched.
 */
export function convertBestToGreat(results: AnalysisResult[]): AnalysisResult[] {
  const bestMoves = results
    .filter((move) => move.classification === 'best')
    .map((move) => {
      const bestWin = winProbForColor(move.evalBefore, move.color);
      const alternative = move.evalBefore.alternatives?.[0];
      const alternativeWin = alternative ? winProbForColor(alternative, move.color) : bestWin;
      const onlyMoveGap = Math.max(0, bestWin - alternativeWin);
      return { move, onlyMoveGap };
    })
    .sort((a, b) => b.onlyMoveGap - a.onlyMoveGap || a.move.ply - b.move.ply);

  const convertedPlys = new Set<number>();
  for (let i = 0; i < bestMoves.length; i += 3) {
    convertedPlys.add(bestMoves[i].move.ply);
  }

  return results.map((move) =>
    convertedPlys.has(move.ply) ? { ...move, classification: 'great' } : move,
  );
}

/**
 * Select at most three Great moves for the Great Move Moments panel.
 * These are Best moves that were automatically reclassified as Great
 * (1 out of every 3). MultiPV choice gap is the primary signal; critical,
 * tactical positions break ties. Selection is deterministic and entirely
 * engine/data driven.
 */
export function selectBestMoveShowcase(results: AnalysisResult[], limit = 3): ShowcaseMove[] {
  return results
    .filter((move) => move.classification === 'great')
    .map((move) => {
      const bestWin = winProbForColor(move.evalBefore, move.color);
      const alternative = move.evalBefore.alternatives?.[0];
      const alternativeWin = alternative ? winProbForColor(alternative, move.color) : bestWin;
      const onlyMoveGap = Math.max(0, bestWin - alternativeWin);
      const criticality = 1 - Math.abs(bestWin - 50) / 50;
      const tacticalBonus = /[x+#]/.test(move.san) ? 4 : 0;
      return {
        move,
        onlyMoveGap,
        score: onlyMoveGap * 3 + criticality * 10 + tacticalBonus,
      };
    })
    .sort((a, b) => b.score - a.score || a.move.ply - b.move.ply)
    .slice(0, Math.max(0, limit));
}
