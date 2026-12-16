import type { MoveClassification, PieceColor } from '../types/chess';
import { classificationClass, classificationMeta } from '../constants/classification';

/** Simple open-book glyph used for Book moves. */
export function BookGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M4 5.5c2.8-.9 5.4-.5 8 1.1 2.6-1.6 5.2-2 8-1.1v12.6c-2.8-.8-5.4-.4-8 1.2-2.6-1.6-5.2-2-8-1.2V5.5Z"
        fill="currentColor"
        opacity="0.95"
      />
      <path d="M12 6.6v12.7" stroke="#1c1b18" strokeWidth="1.4" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

export function classificationSymbol(classification: MoveClassification): string {
  return classificationMeta(classification).symbol;
}

interface ClassificationBadgeProps {
  classification: MoveClassification;
  /** Show the short label ("Best") or the exclamation label ("Brilliant!"). */
  variant?: 'label' | 'name';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  title?: string;
}

/**
 * Colored pill showing a move classification, e.g. "!! Brilliant!" or "Book".
 * Used on/near the board, in move lists and in analysis panels.
 */
export function ClassificationBadge({
  classification,
  variant = 'label',
  size = 'md',
  className = '',
  title,
}: ClassificationBadgeProps) {
  const meta = classificationMeta(classification);
  const text = variant === 'label' ? meta.label : meta.name;
  return (
    <span
      className={`class-badge class-badge-${size} ${classificationClass(classification)} ${className}`}
      title={title ?? meta.description}
      data-classification={classification}
    >
      <span className="class-badge-symbol" aria-hidden="true">
        {classification === 'book' ? <BookGlyph /> : meta.symbol}
      </span>
      <span className="class-badge-text">{text}</span>
    </span>
  );
}

/** Small circular classification icon used in move lists and breakdown tables. */
export function ClassificationIcon({
  classification,
  size = 22,
  title,
}: {
  classification: MoveClassification;
  size?: number;
  title?: string;
}) {
  const meta = classificationMeta(classification);
  return (
    <span
      className={`class-icon ${classificationClass(classification)}`}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.48)) }}
      title={title ?? `${meta.label} — ${meta.description}`}
      aria-label={meta.name}
      data-classification={classification}
    >
      {classification === 'book' ? <BookGlyph /> : meta.symbol}
    </span>
  );
}

/** Convert a square name ("a5") to column/row indexes for the given board orientation. */
function squareToGrid(square: string, orientation: PieceColor): { col: number; row: number } | null {
  if (!/^[a-h][1-8]$/.test(square)) return null;
  const file = square.charCodeAt(0) - 97; // a-h -> 0-7
  const rank = Number(square[1]); // 1-8
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 8 - rank : rank - 1;
  return { col, row };
}

interface BoardAnnotationsProps {
  boardWidth: number;
  orientation: PieceColor;
  /** Classification of the move currently shown on the board (null at ply 0). */
  classification: MoveClassification | null;
  /** Destination square of the current move. */
  toSquare?: string | null;
  /** True while the engine is reviewing a freshly played branch move. */
  analyzing?: boolean;
  /** Destination square of the branch move that is currently being analyzed. */
  analyzingToSquare?: string | null;
}

/**
 * Current-move overlay. Every classification gets the same destination-square
 * treatment: a small colored circle anchored inside its bottom-right corner.
 * The explanation chip stays at the bottom-left of the board. Rendering only
 * the current move means the annotation clears as soon as the position changes.
 *
 * While a branch move is being reviewed, the same chip and marker turn into
 * the loading state, so the spinner sits exactly where the classification
 * badge appears once the engine is done.
 */
export function BoardAnnotations({
  boardWidth,
  orientation,
  classification,
  toSquare,
  analyzing = false,
  analyzingToSquare = null,
}: BoardAnnotationsProps) {
  const meta = classification ? classificationMeta(classification) : null;
  const grid = classification && toSquare ? squareToGrid(toSquare, orientation) : null;
  const analyzingGrid = analyzing && analyzingToSquare
    ? squareToGrid(analyzingToSquare, orientation)
    : null;
  const square = boardWidth / 8;
  const diameter = Math.max(16, Math.min(26, Math.round(square * 0.32)));
  const fontSize = Math.max(9, Math.min(13, Math.round(diameter * 0.5)));

  return (
    <>
      {analyzing && (
        <div
          className="board-class-chip board-analysis-loading"
          role="status"
          aria-live="polite"
          data-testid="board-branch-analyzing"
        >
          <span className="board-class-symbol" aria-hidden="true">
            <span className="analysis-spinner analysis-spinner-sm" />
          </span>
          <span className="board-class-label">Analyzing…</span>
        </div>
      )}
      {!analyzing && classification && meta && (
        <div
          className={`board-class-chip ${classificationClass(classification)}`}
          data-classification={classification}
          aria-live="polite"
        >
          <span className="board-class-symbol" aria-hidden="true">
            {classification === 'book' ? <BookGlyph /> : meta.symbol}
          </span>
          <span className="board-class-label">{meta.label}</span>
        </div>
      )}
      {classification && meta && toSquare && grid && (
        <span
          className={`move-class-circle ${classificationClass(classification)}`}
          data-square={toSquare}
          data-classification={classification}
          style={{
            left: (grid.col + 1) * square - diameter - 3,
            top: (grid.row + 1) * square - diameter - 3,
            width: diameter,
            height: diameter,
            fontSize,
          }}
          aria-label={`${meta.name} move to ${toSquare}`}
        >
          {classification === 'book' ? <BookGlyph /> : meta.symbol}
        </span>
      )}
      {analyzing && analyzingToSquare && analyzingGrid && (
        <span
          className="move-class-circle board-analysis-loading"
          data-square={analyzingToSquare}
          data-testid="board-branch-analyzing-marker"
          style={{
            left: (analyzingGrid.col + 1) * square - diameter - 3,
            top: (analyzingGrid.row + 1) * square - diameter - 3,
            width: diameter,
            height: diameter,
            fontSize,
          }}
          aria-label={`Analyzing branch move to ${analyzingToSquare}`}
        >
          <span className="analysis-spinner analysis-spinner-sm" aria-hidden="true" />
        </span>
      )}
    </>
  );
}
