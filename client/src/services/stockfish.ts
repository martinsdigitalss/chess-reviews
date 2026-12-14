import { Chess } from 'chess.js';
import type { AnalysisResult, EvalSnapshot, GameAnalysis, PieceColor } from '../types/chess';
import { classifyMove, moveAccuracy, winProbForColor } from '../utils/evalMath';

/**
 * Stockfish 19 (lite, single-threaded WASM build) served from /public.
 * Loaded as a CLASSIC Web Worker — the engine script uses importScripts,
 * so module workers do not work.
 */
export const ENGINE_WORKER_URL = '/stockfish/stockfish-19-lite-single.js';

export interface SearchOptions {
  depth?: number;
  skill?: number;
  movetimeMs?: number;
  timeoutMs?: number;
}

export type SearchResult = EvalSnapshot & { bestMove: string | null };

type LineListener = (line: string) => void;

function sideToMove(fen: string): 'w' | 'b' {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/** Engine reports scores from the side-to-move's POV; we always store White POV. */
function toWhitePov(value: number, fen: string): number {
  return sideToMove(fen) === 'w' ? value : -value;
}

function terminalEvaluation(chess: Chess): EvalSnapshot | null {
  if (chess.isCheckmate()) {
    const whiteMated = chess.turn() === 'w';
    return { cp: null, mate: whiteMated ? -1 : 1, depth: 0, pv: [] };
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial() || chess.isThreefoldRepetition()) {
    return { cp: 0, mate: null, depth: 0, pv: [] };
  }
  return null;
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

function buildAnalysis(snapshots: EvalSnapshot[], parsed: { uci: string; san: string; color: PieceColor }[]): AnalysisResult[] {
  const results: AnalysisResult[] = [];
  let moveNumber = 1;

  for (let i = 0; i < parsed.length; i++) {
    const { uci, san, color } = parsed[i];
    const before = snapshots[i];
    const after = snapshots[i + 1];
    const wpBefore = winProbForColor(before, color);
    const wpAfter = winProbForColor(after, color);
    const winProbLoss = Math.max(0, wpBefore - wpAfter);
    const isBestMove = !!before.bestMove && before.bestMove.slice(0, 4) === uci.slice(0, 4);
    const classification = classifyMove({ winProbLoss, isBestMove, wpBefore, wpAfter });

    results.push({
      ply: i,
      moveNumber,
      san,
      uci,
      color,
      classification,
      evalBefore: before,
      evalAfter: after,
      winProbLoss,
      accuracy: moveAccuracy(winProbLoss),
      isBestMove,
    });

    if (color === 'black') moveNumber += 1;
  }

  return results;
}

export class StockfishEngine {
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private listeners = new Set<LineListener>();
  private queue: Promise<unknown> = Promise.resolve();
  private disposed = false;
  private cancelActiveSearch: (() => void) | null = null;

  get isReady(): boolean {
    return this.worker !== null && this.initPromise !== null && !this.disposed;
  }

  init(): Promise<void> {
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
      await this.init();
      return new Promise<SearchResult>((resolve, reject) => {
        const worker = this.worker;
        if (!worker || this.disposed) {
          reject(new Error('Engine is not available'));
          return;
        }

        let last: EvalSnapshot = { cp: 0, mate: null, depth: 0, pv: [] };
        let finished = false;

        const finish = (bestMove: string | null) => {
          if (finished) return;
          finished = true;
          this.listeners.delete(onLine);
          this.cancelActiveSearch = null;
          clearTimeout(timer);
          resolve({
            ...last,
            bestMove: bestMove ?? last.pv[0] ?? null,
            pv: last.pv,
          });
        };

        const onLine: LineListener = (line) => {
          if (line.startsWith('info ')) {
            if (!line.includes('score ')) return;
            const depthMatch = line.match(/ depth (\d+)/);
            const cpMatch = line.match(/score cp (-?\d+)/);
            const mateMatch = line.match(/score mate (-?\d+)/);
            const pvMatch = line.match(/ pv (.+)$/);
            if (!cpMatch && !mateMatch) return;

            last = {
              cp: cpMatch ? toWhitePov(parseInt(cpMatch[1], 10), fen) : null,
              mate: mateMatch ? toWhitePov(parseInt(mateMatch[1], 10), fen) : null,
              depth: depthMatch ? parseInt(depthMatch[1], 10) : last.depth,
              pv: pvMatch ? pvMatch[1].trim().split(/\s+/) : last.pv,
            };
          } else if (line.startsWith('bestmove')) {
            const parts = line.split(/\s+/);
            finish(parts[1] && parts[1] !== '(none)' ? parts[1] : null);
          }
        };

        const timer = setTimeout(() => {
          try {
            worker.postMessage('stop');
          } catch {
            /* worker gone */
          }
          finish(null);
        }, options.timeoutMs ?? 30000);

        this.cancelActiveSearch = () => finish(null);
        this.listeners.add(onLine);

        if (options.skill !== undefined) {
          const skill = Math.max(0, Math.min(20, Math.round(options.skill)));
          worker.postMessage(`setoption name Skill Level value ${skill}`);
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
   */
  async analyzeGame(
    uciMoves: string[],
    options: { depth: number; onProgress?: (done: number, total: number) => void },
  ): Promise<GameAnalysis> {
    await this.init();

    const { positions, parsed } = replayGame(uciMoves);
    const snapshots: EvalSnapshot[] = [];

    for (let i = 0; i < positions.length; i += 1) {
      const terminal = terminalEvaluation(positions[i]);
      if (terminal) {
        snapshots.push(terminal);
      } else {
        const result = await this.search(positions[i].fen(), { depth: options.depth });
        const { bestMove, ...snapshot } = result;
        snapshots.push({ ...snapshot, bestMove: bestMove ?? undefined });
      }
      options.onProgress?.(i + 1, positions.length);
    }

    const results = buildAnalysis(snapshots, parsed);
    const averageAccuracy = (moves: AnalysisResult[]) =>
      moves.length === 0 ? 0 : moves.reduce((sum, move) => sum + move.accuracy, 0) / moves.length;

    return {
      results,
      snapshots,
      whiteAccuracy: averageAccuracy(results.filter((r) => r.color === 'white')),
      blackAccuracy: averageAccuracy(results.filter((r) => r.color === 'black')),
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
