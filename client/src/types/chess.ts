export interface ChessComPlayer {
  username: string;
  user_id?: number;
  player_id?: number;
  title?: string;
  status?: string;
  name?: string;
  avatar?: string;
  location?: string;
  joined: number;
  last_online?: number;
  followers?: number;
  country?: string;
  is_streamer?: boolean;
  twitch_url?: string;
  verified?: boolean;
  league?: string;
  chess_rapid?: ChessComRating;
  chess_blitz?: ChessComRating;
  chess_bullet?: ChessComRating;
  chess_daily?: ChessComRating;
}

export interface ChessComRating {
  current?: number;
  last?: { rating: number; date: number; rd?: number };
  best?: { rating: number; date: number; game?: string };
  record?: { win: number; loss: number; draw: number };
}

export interface ChessComGame {
  pgn: string;
  url: string;
  time_class: string;
  time_control: string;
  end_time: number;
  rated: boolean;
  tcn?: string;
  uuid?: string;
  initial_setup?: string;
  fen?: string;
  white: ChessComPlayerResult;
  black: ChessComPlayerResult;
  eco?: string;
  tournament?: string;
  match?: string;
  rules?: string;
}

export interface ChessComPlayerResult {
  rating: number;
  result: string;
  username: string;
  user_id?: number;
  "@id"?: string;
  title?: string;
}

export interface GameWithMeta extends ChessComGame {
  archiveUrl: string;
  month: string;
  year: string;
}

export type PieceColor = 'white' | 'black';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

/**
 * Engine evaluation from WHITE's point of view.
 * `cp` is centipawns (positive = white is better), `mate` is mate-in-N
 * (positive = white delivers mate, negative = white gets mated).
 */
export interface EngineLine {
  cp: number | null;
  mate: number | null;
  depth: number;
  bestMove?: string;
  pv: string[];
}

export interface EvalSnapshot extends EngineLine {
  /** Lower-ranked MultiPV lines, used to measure how critical a best move was. */
  alternatives?: EngineLine[];
}

export interface AnalysisResult {
  ply: number;
  moveNumber: number;
  san: string;
  uci: string;
  color: PieceColor;
  classification: MoveClassification;
  evalBefore: EvalSnapshot;
  evalAfter: EvalSnapshot;
  /** Win probability (0-100) that the mover lost with this move. */
  winProbLoss: number;
  /** Centipawns lost from the mover's point of view; mate scores are bounded. */
  centipawnLoss: number;
  /** Win-probability-based accuracy of this move, 0-100. */
  accuracy: number;
  isBestMove: boolean;
  /** True when the move follows a known line from the opening book. */
  isBookMove: boolean;
}

export interface GameAnalysis {
  results: AnalysisResult[];
  /** Engine evaluation of the position after each ply; index 0 = start position. */
  snapshots: EvalSnapshot[];
  /** Per-player game accuracy on the compressed 50-95 scale. */
  whiteAccuracy: number;
  blackAccuracy: number;
  depth: number;
}

export type AnalysisDepth = 'fast' | 'standard' | 'deep';

export const ANALYSIS_DEPTHS: Record<AnalysisDepth, { label: string; depth: number; hint: string }> = {
  fast: { label: 'Fast', depth: 8, hint: 'Quick review' },
  standard: { label: 'Standard', depth: 12, hint: 'Recommended' },
  deep: { label: 'Deep', depth: 15, hint: 'Slower, more accurate' },
};

export interface AppSettings {
  pieceSet: string;
  customPieceUrl: string;
  boardTheme: 'green' | 'brown' | 'blue' | 'slate';
  analysisDepth: AnalysisDepth;
}

export const DEFAULT_SETTINGS: AppSettings = {
  pieceSet: 'default',
  customPieceUrl: 'https://example.com/pieces/{piece}.png',
  boardTheme: 'green',
  analysisDepth: 'standard',
};

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface AnalysisPlayerInfo {
  username: string;
  rating: number;
}

/** Game snapshot handed from the review page to the dedicated analysis page. */
export interface AnalysisSession {
  gameUrl: string;
  pgn: string;
  white: AnalysisPlayerInfo;
  black: AnalysisPlayerInfo;
  /** Board orientation: the reviewed player's color. */
  playerColor: PieceColor;
  /** Engine depth chosen before the analysis started. */
  analysisDepth?: AnalysisDepth;
  timeClass?: string;
  timeControl?: string;
  endTime?: number;
  eco?: string;
  ecoUrl?: string;
}

export const ANALYSIS_SESSION_KEY = 'chess-review-analysis-session-v1';
