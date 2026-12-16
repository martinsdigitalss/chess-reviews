import { describe, expect, it } from 'vitest';
import { analyzeMoveSacrifice } from './sacrifice';

describe('piece sacrifice detection', () => {
  it('detects a higher-valued piece capturing a lesser piece and getting recaptured', () => {
    // Qxf7+ with the queen capturable by the black king.
    const analysis = analyzeMoveSacrifice(
      '4k3/5p2/8/8/8/1Q6/PPP1P1PP/4K3 w - - 0 1',
      'b3f7',
    );
    expect(analysis.isPieceSacrifice).toBe(true);
    // Queen (900) for the f7 pawn (100): net material given is 800.
    expect(analysis.materialGiven).toBeGreaterThanOrEqual(800);
  });

  it('detects an exchange sacrifice where a pawn recaptures the capturing piece', () => {
    // Rxd3? exd3 wins the exchange for a pawn.
    const analysis = analyzeMoveSacrifice(
      '4k3/8/8/8/4p3/3p4/2P5/3RK3 w - - 0 1',
      'd1d3',
    );
    expect(analysis.isPieceSacrifice).toBe(true);
    // Rook (500) for a pawn (100), with the recapturing pawn also lost: 300.
    expect(analysis.materialGiven).toBeGreaterThanOrEqual(300);
  });

  it('tracks an already-hanging piece ignored by another move separately from a new sacrifice', () => {
    // Rook a1 is attacked by the bishop on g7; Qd3 leaves it hanging.
    const ignored = analyzeMoveSacrifice(
      '4k3/6b1/8/8/8/8/5PPP/R2QK3 w - - 0 1',
      'd1d3',
    );
    expect(ignored.isPieceSacrifice).toBe(false);
    expect(ignored.ignoredHangingPiece).toBe(true);

    // Ra2 saves the rook, so nothing is hanging or sacrificed.
    const saved = analyzeMoveSacrifice(
      '4k3/6b1/8/8/8/8/5PPP/R2QK3 w - - 0 1',
      'a1a2',
    );
    expect(saved.isPieceSacrifice).toBe(false);
    expect(saved.ignoredHangingPiece).toBe(false);
  });

  it('tracks an ignored hanging piece even on a checkmating move', () => {
    // Qe8# ignores the rook on a1, which the bishop on b2 attacks.
    const mate = analyzeMoveSacrifice(
      '7k/7p/5K2/4P3/Q7/8/1b6/R7 w - - 0 1',
      'a4e8',
    );
    expect(mate.isPieceSacrifice).toBe(false);
    expect(mate.ignoredHangingPiece).toBe(true);
    expect(mate.causesStalemateDraw).toBe(false);
  });

  it('detects a piece that only becomes capturable because the move clears its line or defender', () => {
    // Moving the b2 pawn unblocks the bishop on g7, giving up the rook on a1.
    const discovered = analyzeMoveSacrifice(
      '4k3/6b1/8/8/8/8/1P6/R3K3 w - - 0 1',
      'b2b4',
    );
    expect(discovered.isPieceSacrifice).toBe(true);
    expect(discovered.materialGiven).toBeGreaterThanOrEqual(500);

    // Staying on b2 keeps blocking the bishop.
    const blocking = analyzeMoveSacrifice(
      '4k3/6b1/8/8/8/8/1P6/R3K3 w - - 0 1',
      'e1e2',
    );
    expect(blocking.isPieceSacrifice).toBe(false);
  });

  it('never treats a plain pawn offer as a piece sacrifice', () => {
    const analysis = analyzeMoveSacrifice(
      '4k3/8/8/3p4/8/8/4P3/4K3 w - - 0 1',
      'e2e4',
    );
    expect(analysis.isPieceSacrifice).toBe(false);
    expect(analysis.materialGiven).toBeLessThan(300);
  });

  it('does not treat an equal piece trade as a sacrifice', () => {
    // Qxd8+ Kxd8 trades queens; the captured queen offsets the lost queen.
    const trade = analyzeMoveSacrifice(
      '3qk3/8/8/8/8/8/8/3QK3 w - - 0 1',
      'd1d8',
    );
    expect(trade.isPieceSacrifice).toBe(false);
    expect(trade.materialGiven).toBe(0);

    // Bxf6 gxf6 swaps bishop for knight (near-equal), not a sacrifice.
    const nearEqual = analyzeMoveSacrifice(
      '4k3/6p1/5n2/6B1/8/8/8/4K3 w - - 0 1',
      'g5f6',
    );
    expect(nearEqual.isPieceSacrifice).toBe(false);
  });

  it('does not treat a defended capture or checkmate as a sacrifice', () => {
    // Rxd3 is safe: the pawn on c2 protects the rook and nothing recaptures.
    const safeCapture = analyzeMoveSacrifice(
      '4k3/8/8/8/8/3p4/2P5/3RK3 w - - 0 1',
      'd1d3',
    );
    expect(safeCapture.isPieceSacrifice).toBe(false);

    // Qxf7# is immediate checkmate, so the queen cannot be captured.
    const mate = analyzeMoveSacrifice(
      'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      'f3f7',
    );
    expect(mate.isPieceSacrifice).toBe(false);
  });

  it('detects a queen sacrifice that forces stalemate', () => {
    // Qb4+! Kxb4 or Qxb4 both stalemate White, who is otherwise lost.
    const analysis = analyzeMoveSacrifice(
      '7r/8/8/8/Q7/kq6/8/K7 w - - 0 1',
      'a4b4',
    );
    expect(analysis.isPieceSacrifice).toBe(true);
    expect(analysis.causesStalemateDraw).toBe(true);
  });
});
