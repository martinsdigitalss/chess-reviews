import type { CSSProperties } from 'react';
import type { PieceColor } from '../types/chess';
import { BOARD_COORDINATE_GAP, BOARD_COORDINATE_GUTTER } from '../constants/board';

interface BoardCoordinatesProps {
  boardWidth: number;
  orientation: PieceColor;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'];

/**
 * Rank (1-8) and file (a-h) labels in the reserved gutters outside the board.
 * Every label is centred on its file/rank, works in either orientation, and
 * cannot intercept pointer input or cover any part of a playable square.
 */
export function BoardCoordinates({ boardWidth, orientation }: BoardCoordinatesProps) {
  const square = boardWidth / 8;
  const isWhite = orientation === 'white';
  const orderedFiles = isWhite ? FILES : [...FILES].reverse();
  const orderedRanks = isWhite ? [...RANKS].reverse() : RANKS;

  const fontSize = Math.max(10, Math.min(13, Math.round(square * 0.22)));
  const labelExtent = BOARD_COORDINATE_GUTTER - BOARD_COORDINATE_GAP;
  const baseStyle: CSSProperties = {
    position: 'absolute',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#c9c6bd',
    fontSize,
    fontWeight: 800,
    lineHeight: 1,
    letterSpacing: '0.02em',
    fontVariantNumeric: 'tabular-nums',
    userSelect: 'none',
  };

  return (
    <div
      className="board-coordinates"
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'visible',
        pointerEvents: 'none',
        zIndex: 1,
      }}
    >
      {orderedFiles.map((file, col) => (
        <span
          key={`file-${file}`}
          className="board-coordinate board-coordinate-file"
          data-file={file}
          style={{
            ...baseStyle,
            left: `${col * square}px`,
            top: `${boardWidth + BOARD_COORDINATE_GAP}px`,
            width: `${square}px`,
            height: `${labelExtent}px`,
          }}
        >
          {file}
        </span>
      ))}

      {orderedRanks.map((rank, row) => (
        <span
          key={`rank-${rank}`}
          className="board-coordinate board-coordinate-rank"
          data-rank={rank}
          style={{
            ...baseStyle,
            left: `-${BOARD_COORDINATE_GUTTER}px`,
            top: `${row * square}px`,
            width: `${labelExtent}px`,
            height: `${square}px`,
          }}
        >
          {rank}
        </span>
      ))}
    </div>
  );
}

export default BoardCoordinates;
