import { describe, expect, it } from 'vitest';
import type { AnalysisResult } from '../types/chess';
import {
  compressGameAccuracy,
  gameAccuracy,
  moveAccuracy,
  whiteWinProbability,
} from './evalMath';

function move(accuracy: number, winProbLoss = 0): AnalysisResult {
  return {
    ply: 0,
    moveNumber: 1,
    san: 'e4',
    uci: 'e2e4',
    color: 'white',
    classification: 'best',
    evalBefore: { cp: 0, mate: null, depth: 12, pv: [] },
    evalAfter: { cp: 0, mate: null, depth: 12, pv: [] },
    winProbLoss,
    centipawnLoss: 0,
    accuracy,
    isBestMove: true,
    isBookMove: false,
  };
}

describe('win-probability based move accuracy', () => {
  it('keeps small drops near 100 and collapses large drops', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 1);
    expect(moveAccuracy(2)).toBeGreaterThan(90);
    expect(moveAccuracy(5)).toBeCloseTo(79.8, 0.5);
    expect(moveAccuracy(10)).toBeCloseTo(63.6, 0.5);
    expect(moveAccuracy(20)).toBeCloseTo(40, 0.5);
    expect(moveAccuracy(30)).toBeLessThan(25);
    expect(moveAccuracy(60)).toBeLessThan(5);
    expect(moveAccuracy(100)).toBe(0);
  });

  it('is monotonic and never leaves the 0-100 range', () => {
    let previous = 101;
    for (let loss = 0; loss <= 100; loss += 5) {
      const accuracy = moveAccuracy(loss);
      expect(accuracy).toBeLessThanOrEqual(previous);
      expect(accuracy).toBeGreaterThanOrEqual(0);
      expect(accuracy).toBeLessThanOrEqual(100);
      previous = accuracy;
    }
    expect(moveAccuracy(-50)).toBeCloseTo(100, 1);
  });
});

describe('compressed game accuracy', () => {
  it('maps raw scores into the 50-95 school-grade range', () => {
    expect(compressGameAccuracy(100)).toBeCloseTo(95, 5);
    expect(compressGameAccuracy(0)).toBeCloseTo(50, 5);
    expect(compressGameAccuracy(50)).toBeCloseTo(72.5, 5);
  });

  it('scores a perfect game at the top of the range', () => {
    const moves = Array.from({ length: 20 }, () => move(100));
    expect(gameAccuracy(moves)).toBeCloseTo(95, 1);
  });

  it('punishes one blunder far more than a linear average would', () => {
    const moves = Array.from({ length: 19 }, () => move(100));
    moves.push(move(moveAccuracy(100), 100));
    const plainAverage = moves.reduce((sum, item) => sum + item.accuracy, 0) / moves.length;
    const score = gameAccuracy(moves);
    expect(score).toBeLessThan(plainAverage - 25);
    expect(score).toBeGreaterThanOrEqual(50);
    expect(score).toBeLessThan(60);
  });

  it('gives mistakes more weight than routine moves', () => {
    const routine = Array.from({ length: 20 }, () => move(100));
    const withMistake = Array.from({ length: 19 }, () => move(100));
    withMistake.push(move(moveAccuracy(20), 20));
    expect(gameAccuracy(withMistake)).toBeLessThan(gameAccuracy(routine));
  });
});

describe('win probability curve', () => {
  it('is steep near equality and flat when the game is decided', () => {
    const snapshot = (cp: number) => ({ cp, mate: null, depth: 12, pv: [] });
    const equalLoss =
      whiteWinProbability(snapshot(0)) - whiteWinProbability(snapshot(-100));
    const winningLoss =
      whiteWinProbability(snapshot(600)) - whiteWinProbability(snapshot(500));
    expect(equalLoss).toBeGreaterThan(winningLoss);
    expect(moveAccuracy(equalLoss)).toBeLessThan(moveAccuracy(winningLoss));
  });
});
