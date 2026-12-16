import type { CSSProperties } from 'react';
import type { PieceColor } from '../types/chess';

interface BoardCoordinatesProps {
  boardWidth: number;
  orientation: PieceColor;
  /** Board square colours, used to pick a legible coordinate ink. */
  lightColor: string;
  darkColor: string;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'];

function channelLuminance(value: number): number {
  const channel = value / 255;
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!match) return 0.5;
  return (
    0.2126 * channelLuminance(parseInt(match[1], 16)) +
    0.7152 * channelLuminance(parseInt(match[2], 16)) +
    0.0722 * channelLuminance(parseInt(match[3], 16))
  );
}

/** Pick whichever ink (near-black or near-white) has better contrast on `background`. */
function inkFor(background: string): string {
  const bg = relativeLuminance(background);
  const dark = '#1e1c19';
  const light = '#fbf7ee';
  const darkContrast = (bg + 0.05) / (relativeLuminance(dark) + 0.05);
  const lightContrast = (relativeLuminance(light) + 0.05) / (bg + 0.05);
  return darkContrast >= lightContrast ? dark : light;
}

/**
 * Rank (1-8) and file (a-h) labels drawn on the board edges.
 *
 * Geometry is computed per square so every label is centred on its own
 * file/rank regardless of board size or orientation:
 *  - file labels sit in the bottom row, nudged up from the bottom edge;
 *  - rank labels sit in the left column, nudged down from the top edge;
 *  - ink colour is chosen per square for maximum contrast.
 */
export function BoardCoordinates({ boardWidth, orientation, lightColor, darkColor }: BoardCoordinatesProps) {
  const square = boardWidth / 8;
  const isWhite = orientation === 'white';
  const orderedFiles = isWhite ? FILES : [...FILES].reverse();
  const orderedRanks = isWhite ? [...RANKS].reverse() : RANKS;

  const fontSize = Math.max(9, Math.min(13, Math.round(square * 0.24)));
  const inset = Math.max(3, Math.round(square * 0.1));

  const baseStyle: CSSProperties = {
    position: 'absolute',
    fontSize,
    fontWeight: 900,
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
        pointerEvents: 'none',
        zIndex: 1,
      }}
    >
      {orderedFiles.map((file, col) => {
        const background = (7 + col) % 2 === 0 ? lightColor : darkColor;
        return (
          <span
            key={`file-${file}`}
            className="board-coordinate board-coordinate-file"
            style={{
              ...baseStyle,
              left: `${col * square}px`,
              bottom: `${inset}px`,
              width: `${square}px`,
              textAlign: 'center',
              color: inkFor(background),
              textShadow: '0 1px 1px rgba(0, 0, 0, 0.18)',
            }}
          >
            {file}
          </span>
        );
      })}

      {orderedRanks.map((rank, row) => {
        const background = row % 2 === 0 ? lightColor : darkColor;
        return (
          <span
            key={`rank-${rank}`}
            className="board-coordinate board-coordinate-rank"
            style={{
              ...baseStyle,
              left: `${inset}px`,
              top: `${row * square + inset}px`,
              color: inkFor(background),
              textShadow: '0 1px 1px rgba(0, 0, 0, 0.18)',
            }}
          >
            {rank}
          </span>
        );
      })}
    </div>
  );
}

export default BoardCoordinates;
