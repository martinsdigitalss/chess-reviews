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
  const classification = classifyMove({
    winProbLoss,
    centipawnLoss: cpLoss,
    isBestMove,
    wpBefore,
    wpAfter,
    opponentBlunder,
    isBookMove: isBook,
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
    accuracy: moveAccuracy(cpLoss, classification),
    isBestMove,
    isBookMove: isBook,
  };
}

/** Classify a complete replay in order so Miss can inspect the opponent's previous move. */
export function buildAnalysis(
  snapshots: EvalSnapshot[],
  parsed: ParsedMove[],
  opening?: { eco?: string; ecoUrl?: string },
): AnalysisResult[] {
  const results: AnalysisResult[] = [];
  const historySans = parsed.map((move) => move.san);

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
    }));
  }

  return results;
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
