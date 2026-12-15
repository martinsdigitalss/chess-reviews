import type { Chess } from 'chess.js';
import type { BotProfile } from '../constants/bots';
import type { EvalSnapshot } from '../types/chess';
import type { StockfishEngine } from '../services/stockfish';

export interface BotMoveChoice {
  from: string;
  to: string;
  promotion?: string;
  /** Engine evaluation of the position the bot moved in, when it searched. */
  evaluation?: EvalSnapshot;
}

/**
 * Pick a move for a bot: either a random legal move (for the weakest bots) or
 * the engine's choice searched with the bot's Elo-derived skill and depth.
 */
export async function chooseBotMove(
  game: Chess,
  bot: BotProfile,
  engine: StockfishEngine,
): Promise<BotMoveChoice | null> {
  const legal = game.moves({ verbose: true }) as { from: string; to: string; promotion?: string }[];
  if (legal.length === 0) return null;

  if (bot.randomChance > 0 && Math.random() < bot.randomChance) {
    const pick = legal[Math.floor(Math.random() * legal.length)];
    return { from: pick.from, to: pick.to, promotion: pick.promotion };
  }

  try {
    const result = await engine.search(game.fen(), {
      skill: bot.skill,
      depth: bot.depth,
      timeoutMs: 8000,
    });
    const best = result.bestMove;
    if (best && best.length >= 4) {
      const { bestMove: _bestMove, ...evaluation } = result;
      return {
        from: best.slice(0, 2),
        to: best.slice(2, 4),
        promotion: best.length > 4 ? best[4] : undefined,
        evaluation,
      };
    }
  } catch {
    /* fall back to a legal random move */
  }

  const pick = legal[Math.floor(Math.random() * legal.length)];
  return { from: pick.from, to: pick.to, promotion: pick.promotion };
}
