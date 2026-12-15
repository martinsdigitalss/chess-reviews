import { getConfidenceLabel, getOpeningInfo } from '../utils/openingBook';

interface OpeningBadgeProps {
  eco?: string;
  ecoUrl?: string;
  /** Number of plies currently on the board. */
  movesPlayed: number;
}

/** Progressive opening badge shown above the move list. */
export function OpeningBadge({ eco, ecoUrl, movesPlayed }: OpeningBadgeProps) {
  const opening = getOpeningInfo(eco, movesPlayed, ecoUrl);
  const label = getConfidenceLabel(opening.confidence);

  return (
    <div className="opening-panel" data-confidence={opening.confidence}>
      <div className="opening-head">
        <span className="opening-kicker">Opening</span>
        <span className="opening-meta">
          <span className="opening-confidence">{label}</span>
          {opening.eco && <span className="opening-eco">{opening.eco}</span>}
        </span>
      </div>
      <div className="opening-name" title={opening.name}>{opening.name}</div>
    </div>
  );
}

export default OpeningBadge;
