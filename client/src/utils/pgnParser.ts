import { Chess } from 'chess.js';
import type { ChessComGame, GameResult } from '../types/chess';

export interface ParsedGame {
  headers: Record<string, string>;
  moves: string[];
  fen: string;
  result: GameResult;
  chess: Chess;
}

export function parsePGN(pgn: string): ParsedGame | null {
  const chess = new Chess();
  const lines = pgn.split('\n');
  const headers: Record<string, string> = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      const match = trimmed.match(/^\[(\w+)\s+"(.*)"\]$/);
      if (match) {
        headers[match[1]] = match[2];
      }
    }
  }

  // Parse moves from the PGN
  const movesText = lines.filter(l => !l.trim().startsWith('[') && l.trim()).join(' ');
  const moveRegex = /(\d+\.\s*)?([NBRQK]?[a-h]?[1-8]?x?[a-h][1-8](?:=[NBRQ])?[+#]?|O-O-O|O-O)[+#]?/g;
  const moves: string[] = [];
  let match;
  
  while ((match = moveRegex.exec(movesText)) !== null) {
    const move = match[2];
    try {
      chess.move(move);
      moves.push(move);
    } catch {
      // Try SAN parsing
      try {
        const moveObj = chess.move(move);
        if (moveObj) moves.push(move);
      } catch {
        console.warn('Failed to parse move:', move);
      }
    }
  }

  return {
    headers,
    moves,
    fen: chess.fen(),
    result: headers.Result as GameResult || '*',
    chess
  };
}

export function parseChessComGame(game: ChessComGame): ParsedGame | null {
  return parsePGN(game.pgn);
}

export function getPlayerColor(game: ChessComGame, username: string): 'white' | 'black' {
  return game.white.username.toLowerCase() === username.toLowerCase() ? 'white' : 'black';
}

export function getPlayerResult(game: ChessComGame, username: string): 'win' | 'loss' | 'draw' | 'ongoing' {
  const color = getPlayerColor(game, username);
  const result = game.white.result;
  
  if (result === 'win') return color === 'white' ? 'win' : 'loss';
  if (result === 'lose' || result === 'resigned' || result === 'checkmated' || result === 'timeout' || result === 'abandoned') 
    return color === 'white' ? 'loss' : 'win';
  if (result === 'draw' || result === 'stalemate' || result === 'insufficient' || result === '50move' || result === 'repetition' || result === 'agreed' || result === 'timevsinsufficient')
    return 'draw';
  return 'ongoing';
}

export function formatTimeControl(timeControl: string): string {
  // e.g., "600+5" -> "10|5"
  const parts = timeControl.split('+');
  if (parts.length === 2) {
    const base = Math.floor(parseInt(parts[0]) / 60);
    const inc = parts[1];
    return `${base}|${inc}`;
  }
  return timeControl;
}

export function formatDate(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}