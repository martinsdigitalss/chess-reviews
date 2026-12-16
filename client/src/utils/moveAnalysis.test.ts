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
  getBestMoveCorrection,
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
  winProbLoss: number,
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
    winProbLoss,
    centipawnLoss: winProbLoss * 5,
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

describe('Brilliant requires a sound piece sacrifice', () => {
  it('never classifies a move without a piece sacrifice as Brilliant', () => {
    // Forced mate without a piece sacrifice still falls back to Great.
    expect(classifyMove({
      winProbLoss: 0,
      isBestMove: true,
      wpBefore: 60,
      wpAfter: 90,
      forcesMate: true,
    })).toBe('great');

    // A huge comeback without a piece sacrifice is not Brilliant either.
    expect(classifyMove({
      winProbLoss: 0,
      isBestMove: false,
      wpBefore: 20,
      wpAfter: 80,
    })).toBe('excellent');

    expect(classifyMove({
      winProbLoss: 0,
      isBestMove: true,
      wpBefore: 40,
      wpAfter: 80,
      causesStalemateDraw: true,
    })).not.toBe('brilliant');
  });

  it('awards Brilliant for a piece sacrifice with a forced mate, even if not the engine top move', () => {
    expect(classifyMove({
      winProbLoss: 0,
      isBestMove: false,
      wpBefore: 85,
      wpAfter: 90,
      isPieceSacrifice: true,
      forcesMate: true,
    })).toBe('brilliant');
  });

  it('awards Brilliant when a piece sacrifice keeps a clearly winning evaluation', () => {
    expect(classifyMove({
      winProbLoss: 6,
      centipawnLoss: 90,
      isBestMove: true,
      wpBefore: 80,
      wpAfter: 74,
      isPieceSacrifice: true,
    })).toBe('brilliant');

    // Giving away almost all of a winning position is not a sound sacrifice.
    expect(classifyMove({
      winProbLoss: 25,
      centipawnLoss: 250,
      isBestMove: false,
      wpBefore: 90,
      wpAfter: 65,
      isPieceSacrifice: true,
    })).toBe('mistake');
  });

  it('awards Brilliant when a piece sacrifice turns a huge disadvantage into a better position', () => {
    expect(classifyMove({
      winProbLoss: 0,
      isBestMove: false,
      wpBefore: 22,
      wpAfter: 62,
      isPieceSacrifice: true,
    })).toBe('brilliant');
  });

  it('awards Brilliant when a losing player sacrifices a piece to force stalemate', () => {
    expect(classifyMove({
      winProbLoss: 0,
      isBestMove: false,
      wpBefore: 15,
      wpAfter: 50,
      isPieceSacrifice: true,
      causesStalemateDraw: true,
    })).toBe('brilliant');

    // A flagged stalemate resource that does not actually draw is not Brilliant.
    expect(classifyMove({
      winProbLoss: 0,
      isBestMove: false,
      wpBefore: 20,
      wpAfter: 20,
      isPieceSacrifice: true,
      causesStalemateDraw: true,
    })).toBe('excellent');
  });

  it('classifies a winning player sacrificing a piece for stalemate as a Miss', () => {
    expect(classifyMove({
      winProbLoss: 35,
      centipawnLoss: 900,
      isBestMove: true,
      wpBefore: 85,
      wpAfter: 50,
      isPieceSacrifice: true,
      causesStalemateDraw: true,
    })).toBe('miss');
  });

  it('detects the sacrifice from the real position in full-game analysis', () => {
    const sacrificeResults = buildAnalysis(
      [
        evaluation(-500, { bestMove: 'b3f7', pv: ['b3f7'] }),
        evaluation(null, { mate: 3, pv: ['f7e8', 'e1d1'] }),
      ],
      [{ uci: 'b3f7', san: 'Qxf7+', color: 'white' }],
      undefined,
      ['4k3/5p2/8/8/8/1Q6/PPP1P1PP/4K3 w - - 0 1'],
    );
    expect(sacrificeResults[0].classification).toBe('brilliant');

    // The same huge eval turnaround from a non-sacrificing move stays non-Brilliant.
    const quietResults = buildAnalysis(
      [evaluation(-500), evaluation(600)],
      [{ uci: 'e2e4', san: 'e4', color: 'white' }],
      undefined,
      ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    );
    expect(quietResults[0].classification).not.toBe('brilliant');
  });

  it('counts ignoring a hanging piece as a sacrifice only when the move forces mate', () => {
    const mate = createMoveAnalysis({
      ply: 0,
      move: { uci: 'a4e8', san: 'Qe8#', color: 'white' },
      before: evaluation(600, { bestMove: 'a4e8' }),
      after: evaluation(null, { mate: 1, pv: [] }),
      historySans: ['Qe8#'],
      fenBefore: '7k/7p/5K2/4P3/Q7/8/1b6/R7 w - - 0 1',
    });
    expect(mate.classification).toBe('brilliant');

    // Leaving a rook hanging without a forced mate is not a sacrifice, even
    // when the evaluation stays completely winning.
    const quiet = createMoveAnalysis({
      ply: 0,
      move: { uci: 'd1d3', san: 'Qd3', color: 'white' },
      before: evaluation(700, { bestMove: 'd1d3' }),
      after: evaluation(600),
      historySans: ['Qd3'],
      fenBefore: '4k3/6b1/8/8/8/8/5PPP/R2QK3 w - - 0 1',
    });
    expect(quiet.isBestMove).toBe(true);
    expect(quiet.classification).toBe('best');
  });
});

describe('win-probability accuracy', () => {
  it('scores a perfect game at the top of the compressed range', () => {
    const moves = Array.from({ length: 20 }, () => reviewedMove('best', 0, 100));
    expect(gameAccuracy(moves)).toBeCloseTo(95, 1);
  });

  it('does not let many perfect moves average away a severe blunder', () => {
    const moves = Array.from({ length: 19 }, () => reviewedMove('best', 0, 100));
    moves.push(reviewedMove('blunder', 100, moveAccuracy(100)));
    const plainAverage = moves.reduce((sum, move) => sum + move.accuracy, 0) / moves.length;
    const score = gameAccuracy(moves);
    expect(score).toBeLessThan(plainAverage - 25);
    expect(score).toBeGreaterThanOrEqual(50);
  });

  it('measures the same pawn loss differently in equal and winning positions', () => {
    const equal = createMoveAnalysis({
      ply: 0,
      move: { uci: 'd2d4', san: 'd4', color: 'white' },
      before: evaluation(0),
      after: evaluation(-100),
      historySans: ['d4'],
    });
    const winning = createMoveAnalysis({
      ply: 0,
      move: { uci: 'd2d4', san: 'd4', color: 'white' },
      before: evaluation(600),
      after: evaluation(500),
      historySans: ['d4'],
    });
    expect(equal.centipawnLoss).toBe(winning.centipawnLoss);
    expect(equal.winProbLoss).toBeGreaterThan(winning.winProbLoss);
    expect(equal.accuracy).toBeLessThan(winning.accuracy);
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

describe('best-move correction arrows', () => {
  it('points at the engine move for near-best moves that were not the best choice', () => {
    const excellent = {
      ...reviewedMove('excellent', 0, 100),
      evalBefore: evaluation(20, { bestMove: 'g1f3', pv: ['g1f3'] }),
    };
    expect(getBestMoveCorrection(excellent)).toEqual(['g1', 'f3', '#e74c3c']);
  });

  it('does not draw an arrow when the played move was the engine choice', () => {
    const best = {
      ...reviewedMove('best', 0, 100),
      evalBefore: evaluation(20, { bestMove: 'g1f3', pv: ['g1f3'] }),
      isBestMove: true,
    };
    expect(getBestMoveCorrection(best)).toBeNull();
    expect(getBestMoveCorrection(null)).toBeNull();
  });

  it('falls back to the principal variation when no explicit best move is stored', () => {
    const good = {
      ...reviewedMove('good', 0, 100),
      evalBefore: evaluation(20, { pv: ['d2d4'] }),
    };
    expect(getBestMoveCorrection(good)).toEqual(['d2', 'd4', '#e74c3c']);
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
