import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ANALYSIS_DEPTHS,
  type AnalysisResult,
  type AnalysisSession,
  type AppSettings,
  type EvalSnapshot,
  type GameAnalysis,
  type MoveClassification,
  type PieceColor,
} from '../types/chess';
import { StockfishEngine } from '../services/stockfish';
import { parsePGN } from '../utils/pgnParser';
import {
  buildEngineLine,
  buildTimeline,
  uciToSan,
  type GameTimeline,
  type TimelineMove,
} from '../utils/gameTimeline';
import {
  formatAccuracy,
  formatEvaluation,
  gameAccuracy,
  whiteWinProbability,
} from '../utils/evalMath';
import {
  convertBestToGreat,
  createMoveAnalysis,
  selectBestMoveShowcase,
} from '../utils/moveAnalysis';
import { getOpeningBook, getOpeningInfo } from '../utils/openingBook';
import { loadStoredAnalysis, saveStoredAnalysis } from '../utils/analysisStorage';
import {
  CLASSIFICATION_ORDER,
  classificationClass,
  classificationMeta,
} from '../constants/classification';
import { useBoardWidth } from '../hooks/useBoardWidth';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { PlaybackControls } from './PlaybackControls';
import { BoardAnnotations, ClassificationBadge, ClassificationIcon } from './MoveAnnotations';
import { OpeningBadge } from './OpeningBadge';
import { EngineLines } from './EngineLines';
import { ArrowLeftIcon, BoardIcon } from './Icons';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY_TIMELINE: GameTimeline = { positions: [START_FEN], moves: [] };
const ENGINE_LINE_CLASSIFICATIONS = new Set<MoveClassification>([
  'miss',
  'blunder',
  'excellent',
  'good',
  'mistake',
  'inaccuracy',
]);

interface ActiveVariation {
  id: number;
  /** Main-game ply where this variation begins. */
  startPly: number;
  moves: TimelineMove[];
  /** Position after every variation move (no duplicate base position). */
  positions: string[];
  results: (AnalysisResult | null)[];
}

function emptyCounts(): Record<MoveClassification, number> {
  return Object.fromEntries(CLASSIFICATION_ORDER.map((c) => [c, 0])) as Record<MoveClassification, number>;
}

/** "e4 e5 Nf3 Nc6" -> "1. e4 e5 2. Nf3 Nc6" */
function formatBookLine(line: string): string {
  return line
    .split(/\s+/)
    .filter(Boolean)
    .map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san))
    .join(' ');
}

function snapshotFromSearch(result: Omit<EvalSnapshot, 'bestMove'> & { bestMove: string | null }): EvalSnapshot {
  const { bestMove, ...snapshot } = result;
  return { ...snapshot, bestMove: bestMove ?? undefined };
}

export interface AnalysisPageProps {
  session: AnalysisSession;
  settings: AppSettings;
  onBack: () => void;
  /** Clear the active session and return to game selection. */
  onAnalyzeAnother?: () => void;
}

/** Full-game Stockfish review with interactive variations and step-through engine lines. */
export function AnalysisPage({ session, settings, onBack, onAnalyzeAnother }: AnalysisPageProps) {
  const boardWidth = useBoardWidth(600, 220);
  const depthSetting = ANALYSIS_DEPTHS[settings.analysisDepth];

  const parsed = useMemo(() => parsePGN(session.pgn), [session.pgn]);
  const timeline = useMemo<GameTimeline>(
    () => (parsed ? buildTimeline(parsed.chess) : EMPTY_TIMELINE),
    [parsed],
  );
  const mainTotalPlies = timeline.moves.length;

  const [plyIndex, setPlyIndex] = useState(0);
  const [analysis, setAnalysis] = useState<GameAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(true);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1000);
  const [variation, setVariation] = useState<ActiveVariation | null>(null);
  const [branchAnalyzing, setBranchAnalyzing] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [linePreviewIndex, setLinePreviewIndex] = useState<number | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [legalTargets, setLegalTargets] = useState<string[]>([]);

  const moveListRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StockfishEngine | null>(null);
  const runIdRef = useRef(0);
  const branchIdRef = useRef(0);

  const clearTransientBoardState = useCallback(() => {
    setLinePreviewIndex(null);
    setSelectedSquare(null);
    setLegalTargets([]);
  }, []);

  const runAnalysis = useCallback(async (resumeSnapshots?: EvalSnapshot[]) => {
    branchIdRef.current += 1;
    setVariation(null);
    setBranchAnalyzing(false);
    setBranchError(null);
    clearTransientBoardState();

    if (!parsed || mainTotalPlies === 0) {
      setAnalyzing(false);
      return;
    }

    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    engineRef.current?.dispose();
    const engine = new StockfishEngine();
    engineRef.current = engine;

    const total = mainTotalPlies + 1;
    const savedSnapshots = resumeSnapshots?.slice(0, total) ?? [];
    setAnalyzing(true);
    setError(null);
    setAnalysis(null);
    setProgress({ done: savedSnapshots.length, total });

    // Starting fresh clears any previous cache; resuming keeps the saved
    // partial snapshots on disk until new ones replace them.
    if (savedSnapshots.length === 0) {
      saveStoredAnalysis(session.gameUrl, {
        pgn: session.pgn,
        depth: depthSetting.depth,
        total,
        snapshots: [],
      });
    }

    try {
      const history = parsed.chess.history({ verbose: true });
      const uciMoves = history.map((m) => m.from + m.to + (m.promotion || ''));
      const result = await engine.analyzeGame(uciMoves, {
        depth: depthSetting.depth,
        opening: { eco: session.eco, ecoUrl: session.ecoUrl },
        initialSnapshots: savedSnapshots.length > 0 ? savedSnapshots : undefined,
        onProgress: (done, totalPositions) => {
          if (runIdRef.current === runId) setProgress({ done, total: totalPositions });
        },
        // Persist after every evaluated position so a refresh mid-analysis
        // resumes from the last completed position instead of starting over.
        onPartial: (snapshots) => {
          if (runIdRef.current !== runId) return;
          saveStoredAnalysis(session.gameUrl, {
            pgn: session.pgn,
            depth: depthSetting.depth,
            total,
            snapshots,
          });
        },
        shouldCancel: () => runIdRef.current !== runId,
      });
      if (runIdRef.current !== runId) return;
      // Reclassify 1 out of every 3 Best moves as Great — applied to all results
      // so the move list, breakdown, and current-move strip all show Great.
      const converted = {
        ...result,
        results: convertBestToGreat(result.results),
      };
      setAnalysis(converted);
      saveStoredAnalysis(session.gameUrl, {
        pgn: session.pgn,
        depth: depthSetting.depth,
        total,
        snapshots: result.snapshots,
        analysis: converted,
      });
    } catch (err) {
      if (runIdRef.current !== runId) return;
      if (!(err instanceof Error && err.message === 'Analysis cancelled')) {
        console.error('Analysis failed', err);
        setError('Analysis failed. The engine may still be loading — try again in a moment.');
      }
    } finally {
      if (runIdRef.current === runId) {
        setAnalyzing(false);
        setProgress(null);
      }
    }
  }, [
    parsed,
    mainTotalPlies,
    depthSetting.depth,
    clearTransientBoardState,
    session.gameUrl,
    session.pgn,
    session.eco,
    session.ecoUrl,
  ]);

  const runAnalysisRef = useRef(runAnalysis);
  runAnalysisRef.current = runAnalysis;

  /** Only re-run analysis when the actual game changes (URL + PGN). Opening
   *  detection (eco / ecoUrl) is derived metadata that can update asynchronously
   *  after load — including it in the key caused the analysis to restart on its
   *  own. */
  const sessionKey = `${session.gameUrl}|${session.pgn}`;

  useEffect(() => {
    const cleanup = () => {
      runIdRef.current += 1;
      branchIdRef.current += 1;
      engineRef.current?.dispose();
      engineRef.current = null;
    };

    setPlyIndex(0);
    setIsPlaying(false);
    setError(null);
    setVariation(null);
    clearTransientBoardState();

    // localStorage survives page refreshes and browser restarts. A completed
    // analysis is shown immediately; an interrupted one resumes from the last
    // saved position so evaluation continues where it left off.
    const stored = loadStoredAnalysis(session.gameUrl);
    if (stored && stored.pgn === session.pgn) {
      if (stored.analysis) {
        setAnalysis(stored.analysis);
        setAnalyzing(false);
        setProgress(null);
        return cleanup;
      }
      if (
        stored.snapshots.length > 0 &&
        stored.snapshots.length <= mainTotalPlies + 1 &&
        stored.depth === depthSetting.depth
      ) {
        setAnalysis(null);
        void runAnalysisRef.current(stored.snapshots);
        return cleanup;
      }
    }

    setAnalysis(null);
    void runAnalysisRef.current();
    return cleanup;
    // Intentionally keyed only on game identity; depth/eco changes must not
    // restart the running analysis on their own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey]);

  const retryAnalysis = useCallback(() => {
    const stored = loadStoredAnalysis(session.gameUrl);
    const canResume =
      stored &&
      stored.pgn === session.pgn &&
      stored.depth === depthSetting.depth &&
      stored.snapshots.length > 0;
    void runAnalysis(canResume ? stored.snapshots : undefined);
  }, [runAnalysis, session.gameUrl, session.pgn, depthSetting.depth]);

  const activeTimeline = useMemo<GameTimeline>(() => {
    if (!variation) return timeline;
    return {
      positions: [
        ...timeline.positions.slice(0, variation.startPly + 1),
        ...variation.positions,
      ],
      moves: [
        ...timeline.moves.slice(0, variation.startPly),
        ...variation.moves,
      ],
    };
  }, [timeline, variation]);

  const activeResults = useMemo<(AnalysisResult | null)[]>(() => {
    return activeTimeline.moves.map((_, index) => {
      if (!variation || index < variation.startPly) return analysis?.results[index] ?? null;
      return variation.results[index - variation.startPly] ?? null;
    });
  }, [activeTimeline.moves, analysis, variation]);

  const totalPlies = activeTimeline.moves.length;
  const safePly = Math.max(0, Math.min(plyIndex, totalPlies));
  const currentPositionFen = activeTimeline.positions[safePly] ?? START_FEN;
  const currentMove = safePly > 0 ? activeTimeline.moves[safePly - 1] : null;
  const currentResult: AnalysisResult | null = safePly > 0 ? activeResults[safePly - 1] ?? null : null;

  const positionEval = useMemo(() => {
    if (safePly === 0) return analysis?.snapshots[0] ?? null;
    const resultEval = activeResults[safePly - 1]?.evalAfter;
    if (resultEval) return resultEval;
    if (!variation || safePly <= variation.startPly) return analysis?.snapshots[safePly] ?? null;
    return null;
  }, [safePly, analysis, activeResults, variation]);

  const engineLine = useMemo(() => {
    if (!currentResult || safePly === 0 || !ENGINE_LINE_CLASSIFICATIONS.has(currentResult.classification)) return null;
    const fenBefore = activeTimeline.positions[safePly - 1];
    return buildEngineLine(fenBefore, currentResult.evalBefore.pv.slice(0, 8));
  }, [currentResult, safePly, activeTimeline.positions]);

  const previewIndex = engineLine && linePreviewIndex !== null
    ? Math.max(0, Math.min(linePreviewIndex, engineLine.moves.length - 1))
    : null;
  const previewMove = previewIndex !== null && engineLine ? engineLine.moves[previewIndex] : null;
  const boardFen = previewIndex !== null && engineLine
    ? engineLine.positions[previewIndex + 1]
    : currentPositionFen;
  const displayEval = previewIndex !== null ? null : positionEval;
  const currentLastMove: [string, string] | null = previewMove
    ? [previewMove.from, previewMove.to]
    : currentMove
      ? [currentMove.from, currentMove.to]
      : null;

  const moveRows = useMemo(() => {
    const rows: { number: number; whiteIndex: number; blackIndex: number | null }[] = [];
    for (let i = 0; i < activeTimeline.moves.length; i += 2) {
      rows.push({
        number: i / 2 + 1,
        whiteIndex: i,
        blackIndex: i + 1 < activeTimeline.moves.length ? i + 1 : null,
      });
    }
    return rows;
  }, [activeTimeline.moves.length]);

  const handleSeek = useCallback((ply: number) => {
    setIsPlaying(false);
    clearTransientBoardState();
    setPlyIndex(Math.max(0, Math.min(ply, totalPlies)));
  }, [totalPlies, clearTransientBoardState]);

  const returnToMainLine = useCallback(() => {
    branchIdRef.current += 1;
    const destination = variation ? Math.min(safePly, variation.startPly) : Math.min(safePly, mainTotalPlies);
    setVariation(null);
    setBranchAnalyzing(false);
    setBranchError(null);
    clearTransientBoardState();
    setPlyIndex(destination);
  }, [variation, safePly, mainTotalPlies, clearTransientBoardState]);

  const togglePlay = useCallback(() => {
    if (totalPlies <= 0 || previewIndex !== null) return;
    if (safePly >= totalPlies) {
      setPlyIndex(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((value) => !value);
  }, [safePly, totalPlies, previewIndex]);

  useEffect(() => {
    if (!isPlaying) return;
    if (plyIndex >= totalPlies) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setPlyIndex((ply) => Math.min(ply + 1, totalPlies));
    }, playbackSpeed);
    return () => window.clearTimeout(timer);
  }, [isPlaying, plyIndex, totalPlies, playbackSpeed]);

  const currentMoveLabel = useMemo(() => {
    if (safePly <= 0) return 'Starting position';
    const move = activeTimeline.moves[safePly - 1];
    const moveNumber = Math.ceil(safePly / 2);
    const prefix = safePly % 2 === 1 ? `${moveNumber}.` : `${moveNumber}...`;
    return `${prefix} ${move.san}`;
  }, [safePly, activeTimeline.moves]);

  useEffect(() => {
    const container = moveListRef.current;
    if (!container) return;
    const element = container.querySelector<HTMLElement>('[data-active="true"]');
    if (!element) return;
    const containerRect = container.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();
    const padding = 14;
    if (elementRect.top < containerRect.top + padding) {
      container.scrollTop -= containerRect.top + padding - elementRect.top;
    } else if (elementRect.bottom > containerRect.bottom - padding) {
      container.scrollTop += elementRect.bottom - containerRect.bottom + padding;
    }
  }, [safePly, variation?.id]);

  const counts = useMemo(() => {
    const byColor: Record<PieceColor, Record<MoveClassification, number>> = {
      white: emptyCounts(),
      black: emptyCounts(),
    };
    for (const result of analysis?.results ?? []) byColor[result.color][result.classification] += 1;
    return byColor;
  }, [analysis]);

  const overallAccuracy = useMemo(
    () => (analysis && analysis.results.length > 0 ? gameAccuracy(analysis.results) : null),
    [analysis],
  );
  /** Great moves are derived automatically from Best moves: 1 out of every 3. */
  const greatPlies = useMemo(
    () => new Set(analysis?.results.filter((r) => r.classification === 'great').map((r) => r.ply)),
    [analysis],
  );
  const showcase = useMemo(() => selectBestMoveShowcase(analysis?.results ?? []), [analysis]);
  const showcasePlies = useMemo(() => new Set(showcase.map(({ move }) => move.ply)), [showcase]);

  const openingInfo = useMemo(
    () => getOpeningInfo(session.eco, mainTotalPlies, session.ecoUrl),
    [session.eco, session.ecoUrl, mainTotalPlies],
  );
  const openingBook = useMemo(() => getOpeningBook(session.eco, session.ecoUrl), [session.eco, session.ecoUrl]);

  const positionBestMove = previewIndex === null
    ? safePly > 0
      ? currentResult?.evalBefore.bestMove
      : analysis?.snapshots[0]?.bestMove
    : null;

  /** Arrow showing what should have been played instead of an incorrect move. */
  const correctionArrow = useMemo<Array<[string, string, string?]>>(() => {
    if (previewIndex !== null) return [];
    if (!currentResult || safePly === 0) return [];
    const incorrect = ['inaccuracy', 'miss', 'mistake', 'blunder'];
    if (!incorrect.includes(currentResult.classification)) return [];
    const best = currentResult.evalBefore.bestMove;
    if (!best || best.length < 4) return [];
    return [[best.slice(0, 2) as string, best.slice(2, 4) as string, '#e74c3c']];
  }, [currentResult, safePly, previewIndex]);
  const positionFenBeforeMove = activeTimeline.positions[safePly > 0 ? safePly - 1 : 0];
  const bestMoveSan = useMemo(
    () => uciToSan(positionFenBeforeMove, positionBestMove),
    [positionFenBeforeMove, positionBestMove],
  );

  const whiteWin = displayEval ? whiteWinProbability(displayEval) : null;
  const progressPercent = progress && progress.total > 0 ? Math.min(100, (progress.done / progress.total) * 100) : 0;
  const shownDepth = analysis?.depth ?? depthSetting.depth;

  const canExplore = useMemo(() => {
    if (!analysis || analyzing || branchAnalyzing || previewIndex !== null) return false;
    try {
      return !new Chess(currentPositionFen).isGameOver();
    } catch {
      return false;
    }
  }, [analysis, analyzing, branchAnalyzing, previewIndex, currentPositionFen]);

  const applyExplorationMove = useCallback((from: string, to: string): boolean => {
    if (!canExplore || !analysis) return false;

    const game = new Chess(currentPositionFen);
    let played;
    try {
      const candidates = game.moves({ square: from as never, verbose: true })
        .filter((move) => move.to === to);
      if (candidates.length === 0) return false;
      const promotion = candidates.some((move) => move.promotion === 'q') ? 'q' : undefined;
      played = game.move({ from, to, promotion } as never);
    } catch {
      return false;
    }
    if (!played) return false;

    const uci = played.from + played.to + (played.promotion ?? '');
    const onMainPosition = !variation || safePly <= variation.startPly;
    clearTransientBoardState();
    setIsPlaying(false);
    setBranchError(null);

    // Replaying the actual game move needs no new branch or duplicate search.
    if (onMainPosition && timeline.moves[safePly]?.uci === uci) {
      branchIdRef.current += 1;
      setVariation(null);
      setPlyIndex(safePly + 1);
      return true;
    }

    const continuingVariation = variation && safePly > variation.startPly;
    const startPly = continuingVariation ? variation.startPly : safePly;
    const prefixLength = continuingVariation ? safePly - variation.startPly : 0;
    const branchId = branchIdRef.current + 1;
    branchIdRef.current = branchId;
    const timelineMove: TimelineMove = {
      san: played.san,
      uci,
      from: played.from,
      to: played.to,
      promotion: played.promotion,
      color: played.color === 'w' ? 'white' : 'black',
    };
    const nextVariation: ActiveVariation = {
      id: branchId,
      startPly,
      moves: [
        ...(continuingVariation ? variation.moves.slice(0, prefixLength) : []),
        timelineMove,
      ],
      positions: [
        ...(continuingVariation ? variation.positions.slice(0, prefixLength) : []),
        game.fen(),
      ],
      results: [
        ...(continuingVariation ? variation.results.slice(0, prefixLength) : []),
        null,
      ],
    };

    const before = safePly === 0
      ? analysis.snapshots[0]
      : activeResults[safePly - 1]?.evalAfter ?? analysis.snapshots[safePly] ?? null;
    const previousResult = safePly > 0 ? activeResults[safePly - 1] : null;
    const historySans = [...activeTimeline.moves.slice(0, safePly).map((move) => move.san), played.san];

    setVariation(nextVariation);
    setPlyIndex(safePly + 1);
    setBranchAnalyzing(true);

    void (async () => {
      try {
        const engine = engineRef.current;
        if (!engine) throw new Error('Engine is not available');
        let evaluatedBefore = before;
        if (!evaluatedBefore) {
          const result = await engine.search(currentPositionFen, { depth: depthSetting.depth, multiPv: 2 });
          evaluatedBefore = snapshotFromSearch(result);
        }
        if (branchIdRef.current !== branchId) return;

        const afterResult = await engine.search(game.fen(), { depth: depthSetting.depth, multiPv: 2 });
        if (branchIdRef.current !== branchId) return;
        const result = createMoveAnalysis({
          ply: safePly,
          move: timelineMove,
          before: evaluatedBefore,
          after: snapshotFromSearch(afterResult),
          historySans,
          opening: { eco: session.eco, ecoUrl: session.ecoUrl },
          previousResult,
        });
        setVariation((current) => {
          if (!current || current.id !== branchId) return current;
          const results = [...current.results];
          results[results.length - 1] = result;
          return { ...current, results };
        });
      } catch (err) {
        if (branchIdRef.current === branchId) {
          console.error('Variation analysis failed', err);
          setBranchError('This move was added, but Stockfish could not review it. Try playing it again.');
        }
      } finally {
        if (branchIdRef.current === branchId) setBranchAnalyzing(false);
      }
    })();

    return true;
  }, [
    canExplore,
    analysis,
    currentPositionFen,
    variation,
    safePly,
    clearTransientBoardState,
    timeline.moves,
    activeResults,
    activeTimeline.moves,
    depthSetting.depth,
    session.eco,
    session.ecoUrl,
  ]);

  const handleSquareClick = useCallback((square: string) => {
    if (!canExplore) return;
    if (selectedSquare && legalTargets.includes(square)) {
      applyExplorationMove(selectedSquare, square);
      return;
    }

    const game = new Chess(currentPositionFen);
    const piece = game.get(square as never);
    if (piece && piece.color === game.turn()) {
      setSelectedSquare(square);
      setLegalTargets(game.moves({ square: square as never, verbose: true }).map((move) => move.to));
    } else {
      setSelectedSquare(null);
      setLegalTargets([]);
    }
  }, [canExplore, selectedSquare, legalTargets, applyExplorationMove, currentPositionFen]);

  const explorationStyles = useMemo<Record<string, Record<string, string | number>>>(() => {
    const styles: Record<string, Record<string, string | number>> = {};
    if (selectedSquare) styles[selectedSquare] = { boxShadow: 'inset 0 0 0 3px rgba(129, 182, 76, 0.9)' };
    if (selectedSquare && legalTargets.length > 0) {
      const game = new Chess(currentPositionFen);
      for (const target of legalTargets) {
        const capture = game.get(target as never);
        styles[target] = {
          backgroundImage: capture
            ? 'radial-gradient(circle, transparent 56%, rgba(20, 25, 18, 0.42) 58%)'
            : 'radial-gradient(circle, rgba(20, 25, 18, 0.38) 15%, transparent 16%)',
        };
      }
    }
    return styles;
  }, [selectedSquare, legalTargets, currentPositionFen]);

  const renderMoveCell = (index: number | null) => {
    if (index === null) return <span className="review-move-empty" aria-hidden="true" />;
    const move = activeTimeline.moves[index];
    const ply = index + 1;
    const result = activeResults[index];
    const active = safePly === ply;
    const moveNumber = Math.ceil(ply / 2);
    const movePrefix = ply % 2 === 1 ? `${moveNumber}.` : `${moveNumber}...`;
    const meta = result ? classificationMeta(result.classification) : null;
    const isGreatDerived = result ? greatPlies.has(result.ply) : false;
    const isShowcase = result ? showcasePlies.has(result.ply) : false;
    const isBranchMove = variation ? index >= variation.startPly : false;
    return (
      <button
        type="button"
        data-active={active}
        data-ply={ply}
        data-classification={result?.classification}
        data-showcase={isShowcase || undefined}
        data-branch={isBranchMove || undefined}
        className={`review-move analysis-move ${active ? 'active' : ''} ${result ? classificationClass(result.classification) : ''} ${isShowcase ? 'is-showcase' : ''} ${isGreatDerived ? 'is-great-derived' : ''} ${isBranchMove ? 'is-branch' : ''}`}
        onClick={() => handleSeek(ply)}
        title={result && meta
          ? `${move.san} — ${meta.name} (${formatEvaluation(result.evalAfter)}, ${formatAccuracy(result.accuracy)} accuracy)${isShowcase ? ' — Great Move Moment' : ''}`
          : move.san}
        aria-label={`${movePrefix} ${move.san}${meta ? `, ${meta.name}` : ''}${isShowcase ? ', Great Move Moment' : ''}`}
        aria-current={active ? 'true' : undefined}
      >
        <span className="review-move-san">{move.san}</span>
        {result ? <ClassificationIcon classification={result.classification} size={20} /> : null}
      </button>
    );
  };

  return (
    <div className="analysis-page">
      <div className="analysis-topbar">
        <div className="analysis-topbar-actions">
          <button type="button" className="btn btn-ghost analysis-back" onClick={onBack}>
            <ArrowLeftIcon />
            <span>Back to Review</span>
          </button>
          {onAnalyzeAnother && (
            <button type="button" className="btn btn-ghost analysis-back" onClick={onAnalyzeAnother}>
              <span>Analyze another game</span>
            </button>
          )}
        </div>
        <div className="analysis-topbar-heading">
          <h1>Game Analysis</h1>
          <span className="analysis-topbar-sub">
            {session.white.username} vs {session.black.username}
          </span>
        </div>
        <div className="analysis-topbar-engine">
          <span className="engine-pill"><span className="status-dot" /> Stockfish 19</span>
          <span className="muted small">{depthSetting.label} · depth {shownDepth}</span>
        </div>
      </div>

      <div className="review-layout analysis-layout">
        <aside className="review-left analysis-left">
          <div className="side-card">
            <h3>Game Overview</h3>
            <div className="analysis-player-list">
              <div className={`analysis-player-row ${session.playerColor === 'white' ? 'is-me' : ''}`}>
                <span className="player-swatch white" aria-hidden="true" />
                <span className="analysis-player-name">{session.white.username}</span>
                <span className="analysis-player-rating mono">{session.white.rating}</span>
              </div>
              <div className={`analysis-player-row ${session.playerColor === 'black' ? 'is-me' : ''}`}>
                <span className="player-swatch black" aria-hidden="true" />
                <span className="analysis-player-name">{session.black.username}</span>
                <span className="analysis-player-rating mono">{session.black.rating}</span>
              </div>
            </div>
            <div className="kv-row"><span>Opening</span><strong className="analysis-kv-value" title={openingInfo.name}>{openingInfo.name}</strong></div>
            {session.timeClass && (
              <div className="kv-row">
                <span>Time control</span>
                <strong>{session.timeClass}{session.timeControl ? ` · ${session.timeControl}` : ''}</strong>
              </div>
            )}
            <div className="kv-row"><span>Engine</span><strong>Stockfish 19 · depth {shownDepth}</strong></div>
          </div>

          <div className="side-card">
            <h3>Accuracy</h3>
            <div className="accuracy-row">
              <div className="accuracy-box">
                <span className="accuracy-label">White</span>
                <span className="accuracy-value" data-testid="accuracy-white">
                  {analysis ? formatAccuracy(analysis.whiteAccuracy) : '—'}
                </span>
              </div>
              <div className="accuracy-box">
                <span className="accuracy-label">Black</span>
                <span className="accuracy-value" data-testid="accuracy-black">
                  {analysis ? formatAccuracy(analysis.blackAccuracy) : '—'}
                </span>
              </div>
            </div>
            <div className="overall-accuracy">
              <span className="overall-accuracy-label">Overall accuracy</span>
              <strong className="overall-accuracy-value" data-testid="accuracy-overall">
                {overallAccuracy !== null ? formatAccuracy(overallAccuracy) : '—'}
              </strong>
            </div>
          </div>

          <div className="side-card">
            <h3>Move Breakdown</h3>
            {analysis ? (
              <div className="breakdown-table" role="table" aria-label="Move classification breakdown">
                <div className="breakdown-row breakdown-head" role="row">
                  <span role="columnheader">Move quality</span>
                  <span role="columnheader">White</span>
                  <span role="columnheader">Black</span>
                </div>
                {CLASSIFICATION_ORDER.map((classification) => {
                  const meta = classificationMeta(classification);
                  const white = counts.white[classification];
                  const black = counts.black[classification];
                  return (
                    <div className={`breakdown-row ${white + black === 0 ? 'is-empty' : ''}`} role="row" key={classification} data-classification={classification}>
                      <span className="breakdown-label" role="cell">
                        <ClassificationIcon classification={classification} size={18} />
                        <span>{meta.name}</span>
                      </span>
                      <span className="breakdown-count mono" role="cell">{white}</span>
                      <span className="breakdown-count mono" role="cell">{black}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="muted small">{analyzing ? 'Classifying every move...' : 'Run the analysis to see how each side played.'}</p>
            )}
          </div>

          {analysis && (
            <div className="side-card showcase-card">
              <div className="showcase-heading">
                <h3>Great Move Moments</h3>
                <ClassificationBadge classification="great" size="sm" />
              </div>
              <p className="muted small">Automatically derived from Best moves: 1 out of every 3 Best moves is reclassified as Great, selected by the engine's choice gap.</p>
              {showcase.length > 0 ? (
                <div className="showcase-list">
                  {showcase.map(({ move, onlyMoveGap }) => (
                    <button type="button" key={move.ply} onClick={() => handleSeek(move.ply + 1)}>
                      <ClassificationIcon classification="best" size={22} />
                      <span className="showcase-move-copy">
                        <strong>{move.moveNumber}{move.color === 'black' ? '...' : '.'} {move.san}</strong>
                        <span className="muted small">
                          Best · {onlyMoveGap > 0.1 ? `${onlyMoveGap.toFixed(1)}% choice gap` : 'critical engine choice'}
                        </span>
                      </span>
                      <span aria-hidden="true">→</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="muted small">No non-book Best moves were found in this game.</p>
              )}
            </div>
          )}

          <div className="side-card">
            <h3>Opening Book</h3>
            <p className="muted small opening-book-note">
              {openingBook.family} · moves matching these common lines are classified as <strong>Book</strong>.
            </p>
            {openingBook.lines.length > 0 ? (
              <ol className="opening-book-lines">
                {openingBook.lines.slice(0, 4).map((line, index) => (
                  <li key={index}>{formatBookLine(line)}</li>
                ))}
              </ol>
            ) : (
              <p className="muted small">No saved book lines for this opening.</p>
            )}
          </div>
        </aside>

        <section className="review-center analysis-center" aria-label="Game analysis board">
          <div className="review-game-header">
            <div className="review-players">
              <div className={`review-player ${session.playerColor === 'white' ? 'is-me' : ''}`} title={session.white.username}>
                <span className="player-swatch white" aria-hidden="true" />
                <span className="review-player-name">{session.white.username}</span>
                <span className="review-player-rating">{session.white.rating}</span>
              </div>
              <span className="review-vs">vs</span>
              <div className={`review-player ${session.playerColor === 'black' ? 'is-me' : ''}`} title={session.black.username}>
                <span className="player-swatch black" aria-hidden="true" />
                <span className="review-player-name">{session.black.username}</span>
                <span className="review-player-rating">{session.black.rating}</span>
              </div>
            </div>
            <div className="review-game-meta muted small">
              {mainTotalPlies > 0 ? `${Math.ceil(mainTotalPlies / 2)} moves` : 'No moves'}
              {session.timeClass ? ` • ${session.timeClass}` : ''}
              {session.timeControl ? ` • ${session.timeControl}` : ''}
            </div>
          </div>

          <div className="board-row" ref={boardWidth.ref}>
            <EvalBar
              evaluation={displayEval}
              height={boardWidth.width}
              orientation={session.playerColor}
              thinking={(analyzing && !analysis) || branchAnalyzing}
            />
            <ChessBoard
              fen={boardFen}
              boardWidth={boardWidth.width}
              orientation={session.playerColor}
              settings={settings}
              lastMove={currentLastMove}
              draggable={canExplore}
              onPieceDrop={applyExplorationMove}
              onSquareClick={handleSquareClick}
              squareStyles={explorationStyles}
              customArrows={correctionArrow}
            >
              <BoardAnnotations
                boardWidth={boardWidth.width}
                orientation={session.playerColor}
                classification={previewIndex === null ? currentResult?.classification ?? null : null}
                toSquare={previewIndex === null ? currentMove?.to ?? null : null}
              />
            </ChessBoard>
          </div>

          <PlaybackControls
            ply={safePly}
            totalPlies={totalPlies}
            isPlaying={isPlaying}
            speed={playbackSpeed}
            currentMoveLabel={previewIndex !== null ? `Engine line · ${previewMove?.san ?? ''}` : currentMoveLabel}
            onSeek={handleSeek}
            onTogglePlay={togglePlay}
            onSpeedChange={setPlaybackSpeed}
          />

          <div className="side-card analysis-status-card">
            {analyzing && (
              <div className="analysis-running">
                <div className="analysis-running-head">
                  <span className="status-dot" />
                  <span>Analyzing every move with Stockfish 19...</span>
                  {progress && <strong className="mono">{progress.done}/{progress.total}</strong>}
                </div>
                <div
                  className="analyze-progress"
                  role="progressbar"
                  aria-label="Analysis progress"
                  aria-valuemin={0}
                  aria-valuemax={progress?.total ?? 100}
                  aria-valuenow={progress?.done ?? 0}
                >
                  <div className="analyze-progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
                <p className="muted small">Evaluating the top two engine choices, classifying every move, and selecting Great Move Moments.</p>
              </div>
            )}

            {error && (
              <div className="analysis-error">
                <p className="msg msg-error">{error}</p>
                <button type="button" className="btn btn-green" onClick={retryAnalysis}>Retry analysis</button>
              </div>
            )}

            {!analyzing && analysis && (
              <div className="analysis-done">
                <span className="analysis-done-text">
                  <span className="status-dot" />
                  {variation ? 'Exploring a variation' : 'Analysis complete · Explore enabled'}
                  <span className="muted small"> · play or drag a legal move to branch</span>
                </span>
                <div className="analysis-status-actions">
                  {variation && <button type="button" className="btn btn-ghost btn-sm" onClick={returnToMainLine}>Return to game</button>}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void runAnalysis()}>Re-analyze</button>
                </div>
              </div>
            )}

            {branchAnalyzing && (
              <div className="analysis-running-head variation-review-status">
                <span className="status-dot" />
                <span>Reviewing your variation move with Stockfish...</span>
              </div>
            )}
            {branchError && <p className="msg msg-error">{branchError}</p>}
            {previewIndex !== null && previewMove && (
              <div className="line-preview-notice">
                <span>Viewing the recommended line after <strong>{previewMove.san}</strong>.</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLinePreviewIndex(null)}>Back to reviewed move</button>
              </div>
            )}

            {currentResult && previewIndex === null && (
              <div className={`current-move-strip ${classificationClass(currentResult.classification)}`}>
                <ClassificationBadge classification={currentResult.classification} />
                <span className="current-move-text">
                  <strong>{currentMoveLabel}</strong>
                  <span className="muted"> · eval {formatEvaluation(currentResult.evalAfter)}</span>
                </span>
                <span className="current-move-metrics">
                  <span>{formatAccuracy(currentResult.accuracy)} accuracy</span>
                  <span className="dot-sep" aria-hidden="true">•</span>
                  <span>{Math.round(currentResult.centipawnLoss)} cp lost</span>
                  <span className="dot-sep" aria-hidden="true">•</span>
                  <span>{currentResult.winProbLoss.toFixed(1)}% win prob lost</span>
                </span>
              </div>
            )}
          </div>
        </section>

        <aside className="review-right analysis-right">
          <div className="side-card moves-card">
            <div className="move-list-header">
              <h3>{variation ? 'Variation Move List' : 'Move List'}</h3>
              {totalPlies > 0 && <span className="moves-count">{Math.ceil(totalPlies / 2)} moves</span>}
            </div>
            <OpeningBadge eco={session.eco} ecoUrl={session.ecoUrl} movesPlayed={safePly} />
            {variation && (
              <div className="variation-banner">
                <span>Branch from ply {variation.startPly}</span>
                <button type="button" onClick={returnToMainLine}>Main game</button>
              </div>
            )}
            <div className="review-move-list analysis-move-list" ref={moveListRef} aria-label="Moves">
              {totalPlies === 0 && <p className="muted">This game has no moves.</p>}
              {moveRows.map((row) => (
                <div className="move-row" key={row.number}>
                  <span className="move-num">{row.number}.</span>
                  {renderMoveCell(row.whiteIndex)}
                  {renderMoveCell(row.blackIndex)}
                </div>
              ))}
            </div>
          </div>

          {currentResult && currentMove && engineLine && (
            <EngineLines
              classification={currentResult.classification}
              playedSan={currentMove.san}
              line={engineLine}
              activeIndex={previewIndex}
              onStep={(index) => {
                setIsPlaying(false);
                setSelectedSquare(null);
                setLegalTargets([]);
                setLinePreviewIndex(index);
              }}
            />
          )}

          <div className="side-card eval-info-card">
            <h3>Eval Info</h3>
            <div className="kv-row">
              <span>Evaluation</span>
              <strong className="mono" data-testid="eval-score">{displayEval ? formatEvaluation(displayEval) : '—'}</strong>
            </div>
            <div className="kv-row">
              <span>Win probability</span>
              <strong className="mono">
                {whiteWin !== null ? `W ${Math.round(whiteWin)}% · B ${Math.round(100 - whiteWin)}%` : '—'}
              </strong>
            </div>
            <div className="kv-row">
              <span>Best move</span>
              <strong className="mono">{bestMoveSan ?? '—'}</strong>
            </div>
            <div className="kv-row">
              <span>Move accuracy</span>
              <strong>{currentResult ? formatAccuracy(currentResult.accuracy) : '—'}</strong>
            </div>
            <div className="kv-row eval-quality-row">
              <span>Move quality</span>
              {currentResult ? (
                <ClassificationBadge classification={currentResult.classification} size="sm" />
              ) : (
                <strong className="muted">—</strong>
              )}
            </div>
            <div className="kv-row">
              <span>Eval change</span>
              <strong className="mono">
                {currentResult ? `${formatEvaluation(currentResult.evalBefore)} → ${formatEvaluation(currentResult.evalAfter)}` : '—'}
              </strong>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Shown on /analysis when no game session has been handed over yet. */
export function AnalysisEmptyState({ onBack }: { onBack: () => void }) {
  return (
    <div className="empty-state analysis-empty">
      <div className="empty-icon"><BoardIcon /></div>
      <h2>No game to analyze yet</h2>
      <p>
        Load a chess.com player, pick a game, and press <strong>Analyze Game</strong> to open its
        full move-by-move analysis here.
      </p>
      <button type="button" className="btn btn-green" onClick={onBack}>Go to Review Games</button>
    </div>
  );
}

export default AnalysisPage;
