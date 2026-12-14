
import type { EvalSnapshot } from '../types/chess';
import { formatEvaluation, whiteWinProbability } from '../utils/evalMath';

interface EvalBarProps {
  evaluation: EvalSnapshot | null;
  height: number;
  orientation?: 'white' | 'black';
  thinking?: boolean;
}

/**
 * Chess.com-style evaluation bar driven by win probability, not raw centipawns,
 * so +1.0 does not visually look like "equal". White portion grows from the
 * bottom when playing as White (and flips with the board).
 */
export function EvalBar({ evaluation, height, orientation = 'white', thinking = false }: EvalBarProps) {
  const whitePercent = evaluation ? whiteWinProbability(evaluation) : 50;
  const whiteAtBottom = orientation === 'white';
  const label = formatEvaluation(evaluation);
  const labelColor = whitePercent >= 50 ? '#f0f0f0' : '#b9b7b4';

  return (
    <div className="eval-bar-wrap" style={{ height }} title="Stockfish evaluation">
      <span className="eval-bar-score" style={{ color: labelColor }}>
        {thinking ? '...' : label}
      </span>
      <div className={`eval-bar ${thinking ? 'eval-bar-thinking' : ''}`} role="img" aria-label={`Evaluation ${label}`}>
        <div
          className="eval-bar-white"
          style={{
            height: `${whitePercent}%`,
            bottom: whiteAtBottom ? 0 : undefined,
            top: whiteAtBottom ? undefined : 0,
          }}
        />
      </div>
    </div>
  );
}

export default EvalBar;

