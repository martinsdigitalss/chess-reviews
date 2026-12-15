import type { PieceColor } from '../types/chess';

interface BoardCoordinatesProps {
  boardWidth: number;
  orientation: PieceColor;
}

/** Renders rank/file labels outside the board squares with independent
 *  vertical nudges so they never collide with pieces or board edges. */
export function BoardCoordinates({ boardWidth, orientation }: BoardCoordinatesProps) {
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['1', '2', '3', '4', '5', '6', '7', '8'];
  const square = boardWidth / 8;
  const isWhite = orientation === 'white';
  const orderedFiles = isWhite ? files : [...files].reverse();
  const orderedRanks = isWhite ? ranks : [...ranks].reverse();

  return (
    <div
      className="board-coordinates"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 1,
      }}
    >
      {/* File labels (a-h) — pushed up a bit from the bottom edge. */}
      <div
        style={{
          position: 'absolute',
          top: isWhite ? 'auto' : 6,
          bottom: isWhite ? 6 : 'auto',
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'space-between',
          padding: `0 ${square / 2}px`,
          boxSizing: 'border-box',
          width: '100%',
          fontSize: 12,
          fontWeight: 900,
          color: '#e8e2d8',
          letterSpacing: '0.5px',
        }}
      >
        {orderedFiles.map((f) => (
          <span key={f} style={{ textAlign: 'center', width: `${square}px` }}>
            {f}
          </span>
        ))}
      </div>

      {/* Rank labels (1-8) — brought down a bit from the top edge. */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: isWhite ? 6 : 'auto',
          right: isWhite ? 'auto' : 6,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: `${square / 2}px 0`,
          boxSizing: 'border-box',
          height: '100%',
          fontSize: 12,
          fontWeight: 900,
          color: '#e8e2d8',
          letterSpacing: '0.5px',
        }}
      >
        {orderedRanks.map((r) => (
          <span
            key={r}
            style={{ textAlign: 'center', width: `${square}px`, lineHeight: `${square}px` }}
          >
            {r}
          </span>
        ))}
      </div>
    </div>
  );
}

export default BoardCoordinates;
