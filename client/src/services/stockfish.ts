import { Chess } from 'chess.js';
import type { EngineLine, EvalSnapshot, GameAnalysis, PieceColor } from '../types/chess';
import { gameAccuracy } from '../utils/evalMath';
import { buildAnalysis } from '../utils/moveAnalysis';

/**
 * Stockfish 19 (lite, single-threaded WASM build) served from /public.
 * Loaded as a CLASSIC Web Worker - the engine script uses importScripts,
 * so module workers do not work.
 */
export const ENGINE_WORKER_URL = '/stockfish/stockfish-19-lite-single.js';

export interface SearchOptions {
  depth?: number;
  skill?: number;
  movetimeMs?: number;
  timeoutMs?: number;
  /** Number of principal variations to return (1 or 2 is sufficient for review). */
  multiPv?: number;
}

export type SearchResult = Omit<EvalSnapshot, 'bestMove'> & { bestMove: string | null };

type LineListener = (line: string) => void;

export function sideToMove(fen: string): 'w' | 'b' {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/** Engine reports scores from the side-to-move's POV; we always store White POV. */
export function toWhitePov(value: number, fen: string): number {
  return sideToMove(fen) === 'w' ? value : -value;
}

/**
 * Exact White-POV evaluation for a finished position (checkmate or draw),
 * or null when the position is still playable and needs an engine search.
 */
export function terminalEvaluation(chess: Chess): EvalSnapshot | null {
  if (chess.isCheckmate()) {
    const whiteMated = chess.turn() === 'w';
    return { cp: null, mate: whiteMated ? -1 : 1, depth: 0, pv: [] };
  }
  if (
    chess.isDraw() ||
    chess.isStalemate() ||
    chess.isInsufficientMaterial() ||
    chess.isThreefoldRepetition()
  ) {
    return { cp: 0, mate: null, depth: 0, pv: [] };
  }
  return null;
}

export interface ParsedInfoLine {
  rank: number;
  line: EngineLine;
}

/**
 * Parse one UCI `info` line into a White-POV engine line.
 * Returns null for lines without an exact score and principal variation
 * (including aspiration-window bounds, which are not final evaluations).
 */
export function parseInfoLine(rawLine: string, fen: string): ParsedInfoLine | null {
  const line = rawLine.trim();
  if (!line.startsWith('info ') || !line.includes(' score ')) return null;

  const cpMatch = line.match(/ score cp (-?\d+)/);
  const mateMatch = line.match(/ score mate (-?\d+)/);
  if (!cpMatch && !mateMatch) return null;
  // Bound scores are interim search signals, not exact evaluations.
  if (/\b(?:upperbound|lowerbound)\b/.test(line)) return null;

  const pvMatch = line.match(/ pv (.+)$/);
  if (!pvMatch) return null;
  const pv = pvMatch[1].trim().split(/\s+/).filter(Boolean);
  if (pv.length === 0) return null;

  const depthMatch = line.match(/ depth (\d+)/);
  const multiPvMatch = line.match(/ multipv (\d+)/);

  return {
    rank: multiPvMatch ? parseInt(multiPvMatch[1], 10) : 1,
    line: {
      cp: cpMatch ? toWhitePov(parseInt(cpMatch[1], 10), fen) : null,
      mate: mateMatch ? toWhitePov(parseInt(mateMatch[1], 10), fen) : null,
      depth: depthMatch ? parseInt(depthMatch[1], 10) : 0,
      bestMove: pv[0],
      pv,
    },
  };
}

function replayGame(uciMoves: string[]): { chess: Chess; positions: Chess[]; parsed: { uci: string; san: string; color: PieceColor }[] } {
  const chess = new Chess();
  const positions: Chess[] = [new Chess(chess.fen())];
  const parsed: { uci: string; san: string; color: PieceColor }[] = [];

  for (const uci of uciMoves) {
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    if (!move) break;
    parsed.push({ uci, san: move.san, color: move.color === 'w' ? 'white' : 'black' });
    positions.push(new Chess(chess.fen()));
  }

  return { chess, positions, parsed };
}

export interface OpeningSource {
  eco?: string;
  ecoUrl?: string;
}

export class StockfishEngine {
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private listeners = new Set<LineListener>();
  private queue: Promise<unknown> = Promise.resolve();
  private disposed = false;
  private cancelActiveSearch: (() => void) | null = null;
  private skillLevel = 20;
  private multiPv = 1;

  get isReady(): boolean {
    return this.worker !== null && this.initPromise !== null && !this.disposed;
  }

  init(): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('Engine has been disposed'));
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      const worker = new Worker(ENGINE_WORKER_URL);
      this.worker = worker;

      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      };

      const timer = setTimeout(() => fail(new Error('Stockfish failed to start (timeout)')), 20000);

      worker.onmessage = (event: MessageEvent) => {
        const text = typeof event.data === 'string' ? event.data : String(event.data ?? '');
        for (const raw of text.split('\n')) {
          const line = raw.trim();
          if (!line) continue;

          if (line === 'uciok') {
            worker.postMessage('isready');
            continue;
          }
          if (line === 'readyok' && !settled) {
            settled = true;
            clearTimeout(timer);
            resolve();
          }
          for (const listener of Array.from(this.listeners)) listener(line);
        }
      };

      worker.onerror = (event) => fail(new Error(event.message || 'Stockfish worker error'));
      worker.postMessage('uci');
    });

    // Allow a retry if startup failed.
    this.initPromise = this.initPromise.catch((error) => {
      this.initPromise = null;
      throw error;
    });

    return this.initPromise;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /**
   * Run a UCI search and resolve on `bestmove` with the final evaluation.
   * All scores are returned from White's point of view.
   */
  search(fen: string, options: SearchOptions = {}): Promise<SearchResult> {
    const depth = options.depth ?? 12;

    return this.enqueue(async () => {
      const terminal = terminalEvaluation(new Chess(fen));
      if (terminal) return { ...terminal, bestMove: null };

      await this.init();
      return new Promise<SearchResult>((resolve, reject) => {
        const worker = this.worker;
        if (!worker || this.disposed) {
          reject(new Error('Engine is not available'));
          return;
        }

        let last: EngineLine = { cp: 0, mate: null, depth: 0, pv: [] };
        const rankedLines = new Map<number, EngineLine>();
        let finished = false;
        let stopRequested = false;
        let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

        const finish = (bestMove: string | null) => {
          if (finished) return;
          finished = true;
          this.listeners.delete(onLine);
          this.cancelActiveSearch = null;
          clearTimeout(timer);
          if (fallbackTimer) clearTimeout(fallbackTimer);
          const alternatives = Array.from(rankedLines.entries())
            .filter(([rank]) => rank > 1)
            .sort(([a], [b]) => a - b)
            .map(([, snapshot]) => snapshot);
          resolve({
            ...last,
            bestMove: bestMove ?? last.bestMove ?? last.pv[0] ?? null,
            pv: last.pv,
            alternatives: alternatives.length > 0 ? alternatives : undefined,
          });
        };

        const onLine: LineListener = (line) => {
          if (line.startsWith('info ')) {
            // After a timeout we are waiting for the engine to stop; do not
            // let trailing lines from this search leak into the next one.
            if (stopRequested) return;
            const parsedInfo = parseInfoLine(line, fen);
            if (!parsedInfo) return;

            const { rank } = parsedInfo;
            const previous = rankedLines.get(rank) ?? last;
            const snapshot: EngineLine = {
              ...parsedInfo.line,
              depth: parsedInfo.line.depth || previous.depth,
            };
            rankedLines.set(rank, snapshot);
            if (rank === 1) last = snapshot;
          } else if (line.startsWith('bestmove')) {
            const parts = line.split(/\s+/);
            finish(parts[1] && parts[1] !== '(none)' ? parts[1] : null);
          }
        };

        const timer = setTimeout(() => {
          // Ask the engine to stop and wait for its `bestmove` before ending
          // the search. Resolving immediately would let the queued next search
          // start while stale info/bestmove lines are still in flight.
          stopRequested = true;
          try {
            worker.postMessage('stop');
          } catch {
            /* worker gone */
          }
          fallbackTimer = setTimeout(() => finish(null), 3000);
        }, options.timeoutMs ?? 30000);

        this.cancelActiveSearch = () => finish(null);
        this.listeners.add(onLine);

        const skill = options.skill === undefined ? 20 : Math.max(0, Math.min(20, Math.round(options.skill)));
        if (skill !== this.skillLevel) {
          this.skillLevel = skill;
          worker.postMessage(`setoption name Skill Level value ${skill}`);
        }
        const multiPv = Math.max(1, Math.min(2, Math.round(options.multiPv ?? 1)));
        if (multiPv !== this.multiPv) {
          this.multiPv = multiPv;
          worker.postMessage(`setoption name MultiPV value ${multiPv}`);
        }
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage(options.movetimeMs ? `go movetime ${options.movetimeMs}` : `go depth ${depth}`);
      });
    });
  }

  async getBestMove(fen: string, options: SearchOptions = {}): Promise<string | null> {
    const result = await this.search(fen, options);
    return result.bestMove;
  }

  /**
   * Analyze a whole game. Evaluates every position once (n+1 searches for n moves).
   * Book moves are classified against the opening book for `options.opening`.
   */
  async analyzeGame(
    uciMoves: string[],
    options: {
      depth: number;
      opening?: OpeningSource;
      /** Already-computed snapshots (e.g. restored after a refresh) to reuse. */
      initialSnapshots?: EvalSnapshot[];
      onProgress?: (done: number, total: number) => void;
      /** Called after every evaluated position so callers can persist progress. */
      onPartial?: (snapshots: EvalSnapshot[], done: number, total: number) => void;
      /** Return true to abort the analysis between positions (e.g. on unmount). */
      shouldCancel?: () => boolean;
    },
  ): Promise<GameAnalysis> {
    await this.init();

    const { positions, parsed } = replayGame(uciMoves);
    const snapshots: EvalSnapshot[] = [];
    const reusable = Math.min(options.initialSnapshots?.length ?? 0, positions.length);

    for (let i = 0; i < positions.length; i += 1) {
      if (options.shouldCancel?.() || this.disposed) throw new Error('Analysis cancelled');
      if (i < reusable) {
        // Reuse the saved evaluation instead of searching the same position again.
        snapshots.push(options.initialSnapshots![i]);
      } else {
        const terminal = terminalEvaluation(positions[i]);
        if (terminal) {
          snapshots.push(terminal);
        } else {
          const result = await this.search(positions[i].fen(), { depth: options.depth, multiPv: 2 });
          if (options.shouldCancel?.() || this.disposed) throw new Error('Analysis cancelled');
          const { bestMove, ...snapshot } = result;
          snapshots.push({ ...snapshot, bestMove: bestMove ?? undefined });
        }
        options.onPartial?.(snapshots.slice(), i + 1, positions.length);
      }
      options.onProgress?.(i + 1, positions.length);
    }

    const results = buildAnalysis(
      snapshots,
      parsed,
      options.opening,
      positions.map((position) => position.fen()),
    );

    return {
      results,
      snapshots,
      whiteAccuracy: gameAccuracy(results.filter((r) => r.color === 'white')),
      blackAccuracy: gameAccuracy(results.filter((r) => r.color === 'black')),
      depth: options.depth,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.cancelActiveSearch?.();
    this.cancelActiveSearch = null;
    this.listeners.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.initPromise = null;
    this.queue = Promise.resolve();
  }
}

/** Shared engine for the review tab. */
export const reviewEngine = new StockfishEngine();
