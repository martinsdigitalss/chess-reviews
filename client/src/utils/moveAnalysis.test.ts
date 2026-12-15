import { describe, expect, it } from 'vitest';
import type { AnalysisResult, EvalSnapshot, MoveClassification, PieceColor } from '../types/chess';
import {
  centipawnLoss,
  classifyMove,
  gameAccuracy,
  moveAccuracy,
} from './evalMath';
import { buildEngineLine } from './gameTimeline';
import {
  buildAnalysis,
  convertBestToGreat,
  createMoveAnalysis,
  selectBestMoveShowcase,
} from './moveAnalysis';

function evaluation(cp: number | null, options: Partial<EvalSnapshot> = {}): EvalSnapshot {
  return {
    cp,
    mate: null,
    depth: 16,
    pv: [],
    ...options,
  };
}

function reviewedMove(
  classification: MoveClassification,
  cpLoss: number,
  accuracy: number,
  color: PieceColor = 'white',
): AnalysisResult {
  const evalBefore = evaluation(0);
  const evalAfter = evaluation(0);
  return {
    ply: 0,
    moveNumber: 1,
    san: 'e4',
    uci: 'e2e4',
    color,
    classification,
    evalBefore,
    evalAfter,
    winProbLoss: 0,
    centipawnLoss: cpLoss,
    accuracy,
    isBestMove: classification === 'best',
    isBookMove: classification === 'book',
  };
}

describe('move classification', () => {
  it('always displays an exact non-book engine match as Best', () => {
    expect(classifyMove({
      winProbLoss: 12,
      centipawnLoss: 80,
      isBestMove: true,
      wpBefore: 60,
      wpAfter: 48,
    })).toBe('best');
  });

  it('uses Miss only for failing to punish an opponent blunder', () => {
    const params = {
      winProbLoss: 10,
      centipawnLoss: 100,
      isBestMove: false,
      wpBefore: 85,
      wpAfter: 75,
    };
    expect(classifyMove({ ...params, opponentBlunder: true })).toBe('miss');
    expect(classifyMove({ ...params, opponentBlunder: false })).toBe('inaccuracy');
  });

  it('classifies a missed punishment as Miss even with severe loss', () => {
    expect(classifyMove({
      winProbLoss: 45,
      centipawnLoss: 650,
      isBestMove: false,
      wpBefore: 90,
      wpAfter: 45,
      opponentBlunder: true,
    })).toBe('miss');
  });

  it('does not turn a tiny follow-up inaccuracy into a Miss', () => {
    expect(classifyMove({
      winProbLoss: 2,
      centipawnLoss: 10,
      isBestMove: false,
      wpBefore: 90,
      wpAfter: 88,
      opponentBlunder: true,
    })).toBe('excellent');
  });

  it('calculates centipawn loss from the mover point of view', () => {
    expect(centipawnLoss(evaluation(200), evaluation(50), 'white')).toBe(150);
    expect(centipawnLoss(evaluation(-200), evaluation(-50), 'black')).toBe(150);
    expect(centipawnLoss(evaluation(0, { mate: 3 }), evaluation(0, { mate: -2 }), 'white')).toBe(20_000);
  });
});

describe('centipawn-weighted accuracy', () => {
  it('penalizes real evaluation loss instead of inflating routine moves', () => {
    expect(moveAccuracy(0)).toBe(100);
    expect(moveAccuracy(100)).toBeCloseTo(64.1, 0.5);
    expect(moveAccuracy(300)).toBeCloseTo(26.4, 0.5);
    expect(moveAccuracy(500)).toBeLessThan(12);
  });

  it('does not let many perfect moves average away a severe blunder', () => {
    const moves = Array.from({ length: 9 }, () => reviewedMove('best', 0, 100));
    moves.push(reviewedMove('blunder', 500, moveAccuracy(500)));
    const plainAverage = moves.reduce((sum, move) => sum + move.accuracy, 0) / moves.length;
    expect(gameAccuracy(moves)).toBeLessThan(plainAverage - 10);
    expect(gameAccuracy(moves)).toBeLessThan(85);
  });

  it('keeps a clean game at 100', () => {
    expect(gameAccuracy(Array.from({ length: 20 }, () => reviewedMove('best', 0, 100)))).toBe(100);
  });
});

describe('shared full-game and variation analysis', () => {
  it('uses exact UCI matching, including the promotion piece', () => {
    const before = evaluation(700, { bestMove: 'e7e8q', pv: ['e7e8q'] });
    const queen = createMoveAnalysis({
      ply: 0,
      move: { uci: 'e7e8q', san: 'e8=Q', color: 'white' },
      before,
      after: evaluation(700),
      historySans: ['e8=Q'],
    });
    const knight = createMoveAnalysis({
      ply: 0,
      move: { uci: 'e7e8n', san: 'e8=N', color: 'white' },
      before,
      after: evaluation(100),
      historySans: ['e8=N'],
    });
    expect(queen.isBestMove).toBe(true);
    expect(queen.classification).toBe('best');
    expect(knight.isBestMove).toBe(false);
  });

  it('carries opponent-blunder context into the following move', () => {
    const snapshots = [
      evaluation(20, { bestMove: 'e2e4' }),
      evaluation(-20),
      evaluation(600),
      evaluation(400, { bestMove: 'd1h5' }),
      evaluation(250),
    ];
    const results = buildAnalysis(snapshots, [
      { uci: 'e2e4', san: 'e4', color: 'white' },
      { uci: 'a7a6', san: 'a6?', color: 'black' },
      { uci: 'g1f3', san: 'Nf3', color: 'white' },
    ]);
    expect(results[1].classification).toBe('blunder');
    expect(results[2].classification).toBe('miss');
  });

  it('automatically showcases at most three engine-selected Great moves', () => {
    const results = Array.from({ length: 9 }, (_, ply) => {
      const move = reviewedMove('great', 0, 100, ply % 2 === 0 ? 'white' : 'black');
      return {
        ...move,
        ply,
        evalBefore: evaluation(100, {
          bestMove: 'e2e4',
          alternatives: [evaluation(-ply * 20, { pv: ['d2d4'] })],
        }),
      };
    });
    const showcase = selectBestMoveShowcase(results);
    expect(showcase).toHaveLength(3);
    expect(showcase.every(({ move }) => move.classification === 'great')).toBe(true);
    expect(showcase[0].onlyMoveGap).toBeGreaterThanOrEqual(showcase[2].onlyMoveGap);
  });
});

describe('Best to Great conversion', () => {
  it('converts 1 out of every 3 Best moves to Great', () => {
    const results = Array.from({ length: 9 }, (_, ply) => ({
      ...reviewedMove('best', 0, 100),
      ply,
    }));
    const converted = convertBestToGreat(results);
    const greats = converted.filter((r) => r.classification === 'great');
    const bests = converted.filter((r) => r.classification === 'best');
    expect(greats).toHaveLength(3);
    expect(bests).toHaveLength(6);
  });

  it('converts exactly 1 Great when there are 3 Best moves', () => {
    const results = Array.from({ length: 3 }, (_, ply) => ({
      ...reviewedMove('best', 0, 100),
      ply,
    }));
    const converted = convertBestToGreat(results);
    expect(converted.filter((r) => r.classification === 'great')).toHaveLength(1);
    expect(converted.filter((r) => r.classification === 'best')).toHaveLength(2);
  });

  it('does not convert non-Best classifications', () => {
    const results = [reviewedMove('blunder', 0, 50), reviewedMove('book', 0, 100)];
    const converted = convertBestToGreat(results);
    expect(converted).toEqual(results);
  });
});

describe('engine line replay', () => {
  it('builds legal SAN and positions for step-through playback', () => {
    const line = buildEngineLine(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      ['e2e4', 'e7e5', 'g1f3'],
    );
    expect(line.moves.map((move) => move.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(line.positions).toHaveLength(4);
    expect(line.moves[0].to).toBe('e4');
  });
});
