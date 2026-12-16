import { useMemo, type ReactNode } from 'react';
import type { AnalysisResult } from '../types/chess';
import type { ActiveVariation, GameTimeline, TimelineMove } from '../utils/gameTimeline';
import { formatAccuracy, formatEvaluation } from '../utils/evalMath';
import { classificationClass, classificationMeta } from '../constants/classification';
import { ClassificationIcon } from './MoveAnnotations';

export interface MoveRow {
  number: number;
  whiteIndex: number | null;
  blackIndex: number | null;
}

interface AnalysisMoveListProps {
  /** Complete main-game timeline; always rendered in full. */
  timeline: GameTimeline;
  /** Main-game analysis results, indexed by main-line ply. */
  results: (AnalysisResult | null)[];
  variation: ActiveVariation | null;
  /** Current ply in the active timeline (main or branch). */
  activePly: number;
  greatPlies: ReadonlySet<number>;
  showcasePlies: ReadonlySet<number>;
  branchAnalyzing: boolean;
  onSeekMain: (ply: number) => void;
  onSeekBranch: (ply: number) => void;
  onReturnToMain: () => void;
}

/** Pair the main-line moves into White/Black rows for the move list. */
export function buildMainRows(moveCount: number): MoveRow[] {
  const rows: MoveRow[] = [];
  for (let i = 0; i < moveCount; i += 2) {
    rows.push({
      number: i / 2 + 1,
      whiteIndex: i,
      blackIndex: i + 1 < moveCount ? i + 1 : null,
    });
  }
  return rows;
}

/**
 * Group branch moves into numbered rows. Branch move `j` sits at active
 * timeline ply `startPly + j + 1` (1-based), so a branch that begins on
 * Black's move starts with an empty White cell and a `1...` prefix.
 */
export function buildBranchRows(startPly: number, moveCount: number): MoveRow[] {
  const rows: MoveRow[] = [];
  const byNumber = new Map<number, MoveRow>();
  for (let j = 0; j < moveCount; j += 1) {
    const ply = startPly + j + 1;
    const moveNumber = Math.ceil(ply / 2);
    let row = byNumber.get(moveNumber);
    if (!row) {
      row = { number: moveNumber, whiteIndex: null, blackIndex: null };
      byNumber.set(moveNumber, row);
      rows.push(row);
    }
    if (ply % 2 === 1) row.whiteIndex = j;
    else row.blackIndex = j;
  }
  return rows;
}

interface MoveButtonProps {
  move: TimelineMove;
  result: AnalysisResult | null;
  ply: number;
  active: boolean;
  branch?: boolean;
  showcase?: boolean;
  great?: boolean;
  pending?: boolean;
  onSeek: (ply: number) => void;
}

function MoveButton({
  move,
  result,
  ply,
  active,
  branch = false,
  showcase = false,
  great = false,
  pending = false,
  onSeek,
}: MoveButtonProps) {
  const moveNumber = Math.ceil(ply / 2);
  const movePrefix = ply % 2 === 1 ? `${moveNumber}.` : `${moveNumber}...`;
  const meta = result ? classificationMeta(result.classification) : null;
  const title = result && meta
    ? `${move.san} — ${meta.name} (${formatEvaluation(result.evalAfter)}, ${formatAccuracy(result.accuracy)} accuracy)${showcase ? ' — Great Move Moment' : ''}`
    : pending
      ? `${move.san} — Analyzing…`
      : move.san;
  const ariaLabel = `${movePrefix} ${move.san}${meta ? `, ${meta.name}` : ''}${showcase ? ', Great Move Moment' : ''}${pending ? ', analyzing' : ''}${branch ? ', branch move' : ''}`;

  return (
    <button
      type="button"
      data-active={active}
      data-ply={ply}
      data-classification={result?.classification}
      data-showcase={showcase || undefined}
      data-branch={branch || undefined}
      className={`review-move analysis-move ${active ? 'active' : ''} ${result ? classificationClass(result.classification) : ''} ${showcase ? 'is-showcase' : ''} ${great ? 'is-great-derived' : ''} ${branch ? 'is-branch' : ''}`}
      onClick={() => onSeek(ply)}
      title={title}
      aria-label={ariaLabel}
      aria-current={active ? 'true' : undefined}
    >
      <span className="review-move-san">{move.san}</span>
      {pending ? (
        <span
          className="analysis-spinner analysis-spinner-sm"
          aria-hidden="true"
          data-testid="branch-cell-spinner"
        />
      ) : result ? (
        <ClassificationIcon classification={result.classification} size={20} />
      ) : null}
    </button>
  );
}

/**
 * Main move list with any active branch rendered inline at the exact branch
 * point. The untouched main line stays visible above and resumes underneath
 * the branch block, and the branch block carries a Return to main game button.
 */
export function AnalysisMoveList({
  timeline,
  results,
  variation,
  activePly,
  greatPlies,
  showcasePlies,
  branchAnalyzing,
  onSeekMain,
  onSeekBranch,
  onReturnToMain,
}: AnalysisMoveListProps) {
  const mainRows = useMemo(() => buildMainRows(timeline.moves.length), [timeline.moves.length]);
  const branchRows = useMemo(
    () => (variation ? buildBranchRows(variation.startPly, variation.moves.length) : []),
    [variation],
  );

  const renderMainCell = (index: number | null) => {
    if (index === null) return <span className="review-move-empty" aria-hidden="true" />;
    const move = timeline.moves[index];
    const ply = index + 1;
    const active = activePly === ply && (!variation || activePly <= variation.startPly);
    const result = results[index] ?? null;
    return (
      <MoveButton
        key={`main-${ply}`}
        move={move}
        result={result}
        ply={ply}
        active={active}
        showcase={showcasePlies.has(ply)}
        great={greatPlies.has(ply)}
        onSeek={onSeekMain}
      />
    );
  };

  const renderBranchCell = (index: number | null) => {
    if (!variation || index === null) return <span className="review-move-empty" aria-hidden="true" />;
    const move = variation.moves[index];
    const ply = variation.startPly + index + 1;
    const result = variation.results[index] ?? null;
    const pending =
      !result && branchAnalyzing && index === variation.moves.length - 1;
    return (
      <MoveButton
        key={`branch-${variation.id}-${ply}`}
        move={move}
        result={result}
        ply={ply}
        active={activePly === ply}
        branch
        pending={pending}
        onSeek={onSeekBranch}
      />
    );
  };

  const branchPointLabel = useMemo(() => {
    if (!variation) return '';
    if (variation.startPly <= 0 || !timeline.moves[variation.startPly - 1]) {
      return 'from the start';
    }
    const ply = variation.startPly;
    const move = timeline.moves[ply - 1];
    const moveNumber = Math.ceil(ply / 2);
    const prefix = ply % 2 === 1 ? `${moveNumber}.` : `${moveNumber}...`;
    return `after ${prefix} ${move.san}`;
  }, [timeline.moves, variation]);

  const branchBlock = variation ? (
    <div
      className="branch-block"
      key={`branch-${variation.id}`}
      data-testid="branch-block"
      data-start-ply={variation.startPly}
      data-analyzing={branchAnalyzing || undefined}
      role="group"
      aria-label={`Branch ${branchPointLabel}`}
    >
      <div className="branch-head">
        <span className="branch-title">
          <span className="branch-dot" aria-hidden="true" />
          Branch {branchPointLabel}
        </span>
        <button
          type="button"
          className="branch-return-btn"
          data-testid="return-to-main"
          onClick={onReturnToMain}
        >
          Return to main game
        </button>
      </div>
      {branchRows.map((row) => (
        <div className="move-row branch-move-row" key={`branch-row-${row.number}`}>
          <span className="move-num">
            {row.number}{row.whiteIndex === null ? '...' : '.'}
          </span>
          {renderBranchCell(row.whiteIndex)}
          {renderBranchCell(row.blackIndex)}
        </div>
      ))}
      {branchAnalyzing && (
        <div
          className="branch-analyzing-row"
          role="status"
          aria-live="polite"
          data-testid="branch-analyzing"
        >
          <span className="analysis-spinner" aria-hidden="true" />
          <span>Analyzing…</span>
        </div>
      )}
    </div>
  ) : null;

  if (timeline.moves.length === 0) {
    return (
      <>
        {branchBlock}
        <p className="muted">This game has no moves.</p>
      </>
    );
  }

  const nodes: ReactNode[] = [];
  const startPly = variation?.startPly ?? -1;

  if (variation && startPly === 0) nodes.push(branchBlock);

  for (const row of mainRows) {
    // Even branch point: the branch replaces White's move in this row, so the
    // block goes between the previous row and this one. (startPly === 0 is
    // already rendered above the first row.)
    if (variation && startPly > 0 && startPly === row.whiteIndex) nodes.push(branchBlock);

    // Odd branch point: the branch replaces Black's move in this row. Split the
    // row so the branch appears right after White's main move and the original
    // Black move resumes underneath.
    if (variation && startPly === row.whiteIndex + 1) {
      nodes.push(
        <div className="move-row branch-split-row" key={`row-${row.number}-before-branch`}>
          <span className="move-num">{row.number}.</span>
          {renderMainCell(row.whiteIndex)}
          <span className="review-move-empty" aria-hidden="true" />
        </div>,
      );
      nodes.push(branchBlock);
      if (row.blackIndex !== null) {
        nodes.push(
          <div className="move-row branch-split-row" key={`row-${row.number}-after-branch`}>
            <span className="move-num">{row.number}...</span>
            <span className="review-move-empty" aria-hidden="true" />
            {renderMainCell(row.blackIndex)}
          </div>,
        );
      }
    } else {
      nodes.push(
        <div className="move-row" key={`row-${row.number}`}>
          <span className="move-num">{row.number}.</span>
          {renderMainCell(row.whiteIndex)}
          {renderMainCell(row.blackIndex)}
        </div>,
      );
    }
  }

  // Branch from the final position after a complete White+Black row.
  if (
    variation &&
    startPly > 0 &&
    startPly === timeline.moves.length &&
    timeline.moves.length % 2 === 0
  ) {
    nodes.push(branchBlock);
  }

  return <>{nodes}</>;
}

export default AnalysisMoveList;
