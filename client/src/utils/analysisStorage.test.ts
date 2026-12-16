import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GameAnalysis } from '../types/chess';
import {
  analysisStorageKey,
  clearStoredAnalysis,
  loadStoredAnalysis,
  saveStoredAnalysis,
} from './analysisStorage';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, String(value));
    },
  };
}

const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage(),
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('analysisStorage', () => {
  it('saves and restores a completed analysis', () => {
    const analysis: GameAnalysis = {
      results: [],
      snapshots: [{ cp: 20, mate: null, depth: 12, pv: ['e2e4'] }],
      whiteAccuracy: 90,
      blackAccuracy: 85,
      depth: 12,
    };
    expect(
      saveStoredAnalysis('https://chess.com/game/1', {
        pgn: '1. e4 *',
        depth: 12,
        total: 1,
        snapshots: analysis.snapshots,
        analysis,
      }),
    ).toBe(true);

    const stored = loadStoredAnalysis('https://chess.com/game/1');
    expect(stored).not.toBeNull();
    expect(stored!.pgn).toBe('1. e4 *');
    expect(stored!.depth).toBe(12);
    expect(stored!.analysis).toEqual(analysis);
    expect(stored!.updatedAt).toBeGreaterThan(0);
  });

  it('restores partial snapshots for resuming an interrupted analysis', () => {
    saveStoredAnalysis('https://chess.com/game/2', {
      pgn: '1. e4 e5 *',
      depth: 12,
      total: 3,
      snapshots: [{ cp: 15, mate: null, depth: 12, pv: [] }],
    });
    const stored = loadStoredAnalysis('https://chess.com/game/2');
    expect(stored?.analysis).toBeUndefined();
    expect(stored?.snapshots).toHaveLength(1);
    expect(stored?.total).toBe(3);
  });

  it('returns null for corrupt data and missing entries', () => {
    localStorage.setItem(analysisStorageKey('bad'), '{not json');
    expect(loadStoredAnalysis('bad')).toBeNull();
    expect(loadStoredAnalysis('missing')).toBeNull();
  });

  it('clears stored analysis', () => {
    saveStoredAnalysis('https://chess.com/game/3', {
      pgn: '1. d4 *',
      depth: 8,
      total: 1,
      snapshots: [],
    });
    clearStoredAnalysis('https://chess.com/game/3');
    expect(loadStoredAnalysis('https://chess.com/game/3')).toBeNull();
  });

  it('ignores older cache versions so stale classifications are not reused', () => {
    localStorage.setItem(
      'chess-review-analysis-v2-https://chess.com/game/4',
      JSON.stringify({
        pgn: '1. e4 *',
        depth: 12,
        total: 2,
        snapshots: [],
        updatedAt: 1,
      }),
    );
    expect(loadStoredAnalysis('https://chess.com/game/4')).toBeNull();
    expect(analysisStorageKey('https://chess.com/game/4')).toBe(
      'chess-review-analysis-v3-https://chess.com/game/4',
    );
  });
});
