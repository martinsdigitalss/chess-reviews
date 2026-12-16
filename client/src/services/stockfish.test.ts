import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  parseInfoLine,
  sideToMove,
  terminalEvaluation,
  toWhitePov,
} from './stockfish';

describe('Stockfish score parsing', () => {
  it('negates side-to-move scores for Black so every score is White POV', () => {
    expect(sideToMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe('w');
    expect(sideToMove('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe('b');
    expect(toWhitePov(120, '4k3/8/8/8/8/8/8/4K3 w - - 0 1')).toBe(120);
    expect(toWhitePov(120, '4k3/8/8/8/8/8/8/4K3 b - - 0 1')).toBe(-120);
    expect(toWhitePov(3, '4k3/8/8/8/8/8/8/4K3 b - - 0 1')).toBe(-3);
  });

  it('parses info lines into exact White-POV lines and skips bounds', () => {
    const white = parseInfoLine(
      'info depth 14 seldepth 18 multipv 1 score cp 42 nodes 1000 pv e2e4 e7e5 g1f3',
      '4k3/8/8/8/8/8/8/4K3 w - - 0 1',
    );
    expect(white).not.toBeNull();
    expect(white!.rank).toBe(1);
    expect(white!.line).toMatchObject({
      cp: 42,
      mate: null,
      depth: 14,
      bestMove: 'e2e4',
      pv: ['e2e4', 'e7e5', 'g1f3'],
    });

    const blackToMove = parseInfoLine(
      'info depth 12 multipv 2 score cp 35 pv d7d5 d2d4',
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1',
    );
    expect(blackToMove?.rank).toBe(2);
    expect(blackToMove?.line.cp).toBe(-35);

    const mateForBlack = parseInfoLine(
      'info depth 9 score mate 2 pv h7h2 a2a3',
      '4k3/8/8/8/8/8/8/4K3 b - - 0 1',
    );
    expect(mateForBlack?.line).toMatchObject({ cp: null, mate: -2 });

    const bound = parseInfoLine(
      'info depth 8 score cp 80 upperbound pv e2e4',
      '4k3/8/8/8/8/8/8/4K3 w - - 0 1',
    );
    expect(bound).toBeNull();

    const noPv = parseInfoLine(
      'info depth 8 score cp 80 nodes 50',
      '4k3/8/8/8/8/8/8/4K3 w - - 0 1',
    );
    expect(noPv).toBeNull();
  });

  it('resolves finished positions with exact White-POV terminal scores', () => {
    // Fool's mate: Black delivered checkmate, White is mated.
    const whiteMated = terminalEvaluation(new Chess('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'));
    expect(whiteMated).toMatchObject({ cp: null, mate: -1, depth: 0 });

    // Scholar's mate: White delivered checkmate.
    const blackMated = terminalEvaluation(new Chess('r1bqkbnr/pppp1Qpp/2n5/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'));
    expect(blackMated).toMatchObject({ cp: null, mate: 1, depth: 0 });

    const stalemate = terminalEvaluation(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'));
    expect(stalemate).toMatchObject({ cp: 0, mate: null });

    // A live position needs an engine search.
    expect(terminalEvaluation(new Chess())).toBeNull();
  });
});
