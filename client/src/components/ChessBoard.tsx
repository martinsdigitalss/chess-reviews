import React, { useMemo, type ReactNode } from 'react';
import { Chessboard } from 'react-chessboard';
import type { AppSettings } from '../types/chess';
import { BOARD_THEMES, pieceImageUrl } from '../constants/pieces';
import { BOARD_COORDINATE_GUTTER } from '../constants/board';
import { BoardCoordinates } from './BoardCoordinates';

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
  /** True while the board input is locked (e.g. an engine review is running). */
  locked?: boolean;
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
  locked = false,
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

  // react-chessboard v4 prop names. The outer surface reserves left/bottom
  // gutters; only board-grid contains playable squares and overlays.
  return (
    <div
      className="board-surface"
      style={{
        width: boardWidth + BOARD_COORDINATE_GUTTER,
        paddingLeft: BOARD_COORDINATE_GUTTER,
        paddingBottom: BOARD_COORDINATE_GUTTER,
      }}
    >
      <div
        className={`board-grid ${locked ? 'is-locked' : ''}`}
        style={{ width: boardWidth, height: boardWidth }}
        aria-busy={locked || undefined}
      >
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
          animationDuration={animationDuration}
          showBoardNotation={false}
        />
        <BoardCoordinates boardWidth={boardWidth} orientation={orientation} />
        {children ? <div className="board-overlay">{children}</div> : null}
      </div>
    </div>
  );
}

export default ChessBoard;
