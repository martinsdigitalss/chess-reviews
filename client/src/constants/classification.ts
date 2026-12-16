import type { MoveClassification } from '../types/chess';

export interface ClassificationMeta {
  id: MoveClassification;
  /** Headline used on the board badge, e.g. "Brilliant!" or "Book". */
  label: string;
  /** Short noun used in lists and tables, e.g. "Brilliant". */
  name: string;
  /** Compact glyph shown in move lists and summary pills. */
  symbol: string;
  /** Accent color for badges, icons and markers. */
  color: string;
  /** Short human explanation shown in tooltips. */
  description: string;
}

/** Display order from strongest praise to worst result. */
export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export const CLASSIFICATIONS: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    id: 'brilliant',
    label: 'Brilliant!',
    name: 'Brilliant',
    symbol: '!!',
    color: '#1baca6',
    description: 'A sound piece sacrifice that forces mate, keeps a winning edge, or saves a losing position.',
  },
  great: {
    id: 'great',
    label: 'Great!',
    name: 'Great',
    symbol: '!',
    color: '#5c8bb0',
    description: 'A critical move that seizes or keeps a decisive advantage.',
  },
  best: {
    id: 'best',
    label: 'Best',
    name: 'Best',
    symbol: '★',
    color: '#81b64c',
    description: "The engine's top choice.",
  },
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    name: 'Excellent',
    symbol: '✓',
    color: '#96bc4b',
    description: 'A strong move that keeps the evaluation almost unchanged.',
  },
  good: {
    id: 'good',
    label: 'Good',
    name: 'Good',
    symbol: '✓',
    color: '#96af8b',
    description: 'A solid move with only a small drop in evaluation.',
  },
  book: {
    id: 'book',
    label: 'Book',
    name: 'Book',
    symbol: '📖',
    color: '#b58863',
    description: 'A known opening move from theory.',
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Inaccuracy',
    name: 'Inaccuracy',
    symbol: '?!',
    color: '#f0c15c',
    description: 'A slightly imprecise move that gives away some of the advantage.',
  },
  mistake: {
    id: 'mistake',
    label: 'Mistake',
    name: 'Mistake',
    symbol: '?',
    color: '#e6912c',
    description: 'A move that noticeably worsens the position.',
  },
  miss: {
    id: 'miss',
    label: 'Miss',
    name: 'Miss',
    symbol: '×',
    color: '#e77aae',
    description: "A missed chance to punish the opponent's blunder, or a win thrown away for a stalemate draw.",
  },
  blunder: {
    id: 'blunder',
    label: 'Blunder!',
    name: 'Blunder',
    symbol: '??',
    color: '#ca3431',
    description: 'A serious error that changes the outcome of the game.',
  },
};

export function classificationMeta(classification: MoveClassification): ClassificationMeta {
  return CLASSIFICATIONS[classification] ?? CLASSIFICATIONS.good;
}

/** CSS class used to color icons/badges for a classification. */
export function classificationClass(classification: MoveClassification): string {
  return `class-${classification}`;
}
