import React, { useMemo, type ReactNode } from 'react';
import { Chessboard } from 'react-chessboard';
import type { AppSettings } from '../types/chess';
import { BOARD_THEMES, pieceImageUrl } from '../constants/pieces';

type Square = string;
type Piece = string;
type SquareStyles = Record<string, Record<string, string | number>>;

export interface ChessBoardProps {
  fen: string;
  boardWidth: number;
  orientation?: 'white' | 'black';
  settings: AppSettings;
  lastMove?: [Square, Square] | null;
  squareStyles?: SquareStyles;
  onPieceDrop?: (sourceSquare: Square, targetSquare: Square, piece: Piece) => boolean;
  onSquareClick?: (square: Square) => void;
  draggable?: boolean;
  animationDuration?: number;
  /** Arrows to draw on the board: [from, to, color?] */
  customArrows?: Array<[Square, Square, string?]>;
  /** Optional overlay layer rendered above the board (badges, markers). */
  children?: ReactNode;
}

const PIECES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const;

function buildCustomPieces(settings: AppSettings): Record<string, (args: { squareWidth: number }) => React.JSX.Element> | undefined {
  if (settings.pieceSet === 'default') return undefined;

  const pieces: Record<string, (args: { squareWidth: number }) => React.JSX.Element> = {};
  for (const piece of PIECES) {
    const url = pieceImageUrl(settings, piece);
    pieces[piece] = ({ squareWidth }) => (
      <img
        src={url}
        alt={piece}
        draggable={false}
        style={{ width: squareWidth, height: squareWidth, display: 'block', pointerEvents: 'none', userSelect: 'none' }}
      />
    );
  }
  return pieces;
}

export function ChessBoard({
  fen,
  boardWidth,
  orientation = 'white',
  settings,
  lastMove,
  squareStyles,
  onPieceDrop,
  onSquareClick,
  draggable = false,
  animationDuration = 200,
  customArrows,
  children,
}: ChessBoardProps) {
  const theme = BOARD_THEMES[settings.boardTheme] ?? BOARD_THEMES.green;

  const customPieces = useMemo(() => buildCustomPieces(settings), [settings.pieceSet, settings.customPieceUrl]);

  const mergedStyles = useMemo<SquareStyles>(() => {
    const merged: SquareStyles = { ...(squareStyles ?? {}) };
    if (lastMove) {
      const highlight = { boxShadow: 'inset 0 0 0 999px rgba(255, 214, 0, 0.32)' };
      merged[lastMove[0]] = { ...(merged[lastMove[0]] ?? {}), ...highlight };
      merged[lastMove[1]] = { ...(merged[lastMove[1]] ?? {}), ...highlight };
    }
    return merged;
  }, [squareStyles, lastMove]);

  // Clear, high-contrast board notation (a-h, 1-8) so coordinates are easy to read.
  const notationStyle = useMemo<Record<string, string | number>>(() => ({
    fontSize: '13px',
    fontWeight: 900,
    color: '#e8e2d8',
    letterSpacing: '0.5px',
  }), []);

  // react-chessboard v4 prop names
  return (
    <div className="board-surface" style={{ width: boardWidth }}>
      <Chessboard
        position={fen}
        boardOrientation={orientation}
        boardWidth={boardWidth}
        arePiecesDraggable={draggable}
        onPieceDrop={onPieceDrop as any}
        onSquareClick={onSquareClick as any}
        customLightSquareStyle={{ backgroundColor: theme.light }}
        customDarkSquareStyle={{ backgroundColor: theme.dark }}
        customBoardStyle={{ borderRadius: '8px' }}
        customSquareStyles={mergedStyles as any}
        customPieces={customPieces as any}
        customArrows={customArrows as any}
        customNotationStyle={notationStyle}
        animationDuration={animationDuration}
        showBoardNotation
      />
      {children ? <div className="board-overlay">{children}</div> : null}
    </div>
  );
}

export default ChessBoard;
