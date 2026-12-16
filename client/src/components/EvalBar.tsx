import type { EvalSnapshot } from '../types/chess';
import { formatEvaluation, whiteWinProbability } from '../utils/evalMath';

interface EvalBarProps {
  evaluation: EvalSnapshot | null;
  height: number;
  orientation?: 'white' | 'black';
  thinking?: boolean;
}

/**
 * Chess.com-style evaluation bar driven by White's expected win probability.
 * White's share always grows from White's side of the board: from the bottom
 * when playing as White and from the top when the board is flipped for Black.
 * The numeric label stays a concise White-POV eval ("+1.3", "M3", "-M2").
 */
export function EvalBar({ evaluation, height, orientation = 'white', thinking = false }: EvalBarProps) {
  const whitePercent = evaluation ? whiteWinProbability(evaluation) : 50;
  const whiteAtBottom = orientation === 'white';
  const label = formatEvaluation(evaluation);
  const roundedWhite = Math.round(whitePercent);
  const description = evaluation
    ? `Evaluation ${label}: White ${roundedWhite}%, Black ${100 - roundedWhite}%`
    : 'Evaluation pending';

  return (
    <div className="eval-bar-wrap" style={{ height }} title={description}>
      <span className={`eval-bar-score ${thinking ? 'is-thinking' : ''}`}>{thinking ? '…' : label}</span>
      <div
        className={`eval-bar ${thinking ? 'eval-bar-thinking' : ''}`}
        role="img"
        aria-label={description}
        data-testid="eval-bar"
        data-orientation={orientation}
      >
        <div
          className="eval-bar-white"
          data-testid="eval-bar-white"
          data-white-win={evaluation ? roundedWhite : ''}
          style={{
            height: `${whitePercent}%`,
            bottom: whiteAtBottom ? 0 : undefined,
            top: whiteAtBottom ? undefined : 0,
            borderRadius: whiteAtBottom ? '0 0 4px 4px' : '4px 4px 0 0',
          }}
        />
      </div>
    </div>
  );
}

export default EvalBar;
