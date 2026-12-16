import type { EvalSnapshot, GameAnalysis } from '../types/chess';

/** Versioned prefix so older cache formats can be ignored safely. */
export const ANALYSIS_STORAGE_PREFIX = 'chess-review-analysis-v3-';
const LEGACY_ANALYSIS_PREFIXES = ['chess-review-analysis-v2-', 'chess-review-analysis-'];

export interface StoredAnalysis {
  /** PGN this cache belongs to; guards against a stale entry for the same URL. */
  pgn: string;
  depth: number;
  total: number;
  /** Evaluations completed so far (used to resume an interrupted analysis). */
  snapshots: EvalSnapshot[];
  /** Present only once the whole game has been analysed. */
  analysis?: GameAnalysis;
  updatedAt: number;
}

export function analysisStorageKey(gameUrl: string): string {
  return `${ANALYSIS_STORAGE_PREFIX}${gameUrl}`;
}

function getStore(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadStoredAnalysis(gameUrl: string): StoredAnalysis | null {
  const store = getStore();
  if (!store) return null;
  try {
    const raw = store.getItem(analysisStorageKey(gameUrl));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAnalysis> | null;
    if (!parsed || typeof parsed.pgn !== 'string') return null;

    const analysis = parsed.analysis && Array.isArray(parsed.analysis.results)
      ? parsed.analysis
      : undefined;
    const snapshots = Array.isArray(parsed.snapshots)
      ? parsed.snapshots
      : analysis?.snapshots ?? [];

    return {
      pgn: parsed.pgn,
      depth: typeof parsed.depth === 'number' ? parsed.depth : analysis?.depth ?? 0,
      total: typeof parsed.total === 'number' ? parsed.total : snapshots.length,
      snapshots,
      analysis,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

export function saveStoredAnalysis(
  gameUrl: string,
  entry: Omit<StoredAnalysis, 'updatedAt'>,
): boolean {
  const store = getStore();
  if (!store) return false;
  try {
    store.setItem(
      analysisStorageKey(gameUrl),
      JSON.stringify({ ...entry, updatedAt: Date.now() }),
    );
    return true;
  } catch {
    // Quota exceeded or storage disabled — analysis still works in memory.
    return false;
  }
}

export function clearStoredAnalysis(gameUrl: string): void {
  const store = getStore();
  if (!store) return;
  try {
    store.removeItem(analysisStorageKey(gameUrl));
    // Clean up older cache formats too.
    for (const prefix of LEGACY_ANALYSIS_PREFIXES) {
      store.removeItem(`${prefix}${gameUrl}`);
    }
  } catch {
    /* storage unavailable */
  }
}
