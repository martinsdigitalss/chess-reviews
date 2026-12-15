import type { AppSettings } from '../types/chess';

export interface PieceSetOption {
  id: string;
  label: string;
  urlTemplate?: string;
}

/**
 * Piece sets rendered from the Lichess piece CDN (SVG, no CORS needed for <img>).
 * `default` uses react-chessboard's built-in pieces.
 */
export const PIECE_SETS: PieceSetOption[] = [
  { id: 'default', label: 'Classic' },
  { id: 'cburnett', label: 'Cburnett', urlTemplate: 'https://lichess1.org/assets/piece/cburnett/{piece}.svg' },
  { id: 'maestro', label: 'Maestro', urlTemplate: 'https://lichess1.org/assets/piece/maestro/{piece}.svg' },
  { id: 'merida', label: 'Merida', urlTemplate: 'https://lichess1.org/assets/piece/merida/{piece}.svg' },
  { id: 'alpha', label: 'Alpha', urlTemplate: 'https://lichess1.org/assets/piece/alpha/{piece}.svg' },
  { id: 'fantasy', label: 'Fantasy', urlTemplate: 'https://lichess1.org/assets/piece/fantasy/{piece}.svg' },
  { id: 'california', label: 'California', urlTemplate: 'https://lichess1.org/assets/piece/california/{piece}.svg' },
  { id: 'staunty', label: 'Staunty', urlTemplate: 'https://lichess1.org/assets/piece/staunty/{piece}.svg' },
];

export const BOARD_THEMES: Record<
  AppSettings['boardTheme'],
  { label: string; light: string; dark: string }
> = {
  green: { label: 'Green', light: '#ebecd0', dark: '#739552' },
  brown: { label: 'Brown', light: '#f0d9b5', dark: '#b58863' },
  blue: { label: 'Blue', light: '#dee3e6', dark: '#8ca2ad' },
  slate: { label: 'Slate', light: '#cfd6dd', dark: '#6d7f8f' },
};

export function pieceImageUrl(settings: Pick<AppSettings, 'pieceSet' | 'customPieceUrl'>, piece: string): string {
  if (settings.pieceSet === 'custom') {
    return settings.customPieceUrl.replace(/\{piece\}/g, piece);
  }
  const set = PIECE_SETS.find((option) => option.id === settings.pieceSet);
  if (!set?.urlTemplate) return '';
  return set.urlTemplate.replace(/\{piece\}/g, piece);
}
