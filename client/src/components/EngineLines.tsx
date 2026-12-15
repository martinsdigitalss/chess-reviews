import type { MoveClassification } from '../types/chess';
import type { GameTimeline } from '../utils/gameTimeline';
import { ClassificationBadge } from './MoveAnnotations';

interface EngineLinesProps {
  classification: MoveClassification;
  playedSan: string;
  line: GameTimeline;
  activeIndex: number | null;
  onStep: (index: number | null) => void;
}

/** Step-through principal variation for moves where a stronger continuation existed. */
export function EngineLines({ classification, playedSan, line, activeIndex, onStep }: EngineLinesProps) {
  if (line.moves.length === 0) return null;
  const previewing = activeIndex !== null;
  const currentIndex = activeIndex ?? -1;

  return (
    <section className="side-card engine-lines-card" aria-label="Recommended engine line">
      <div className="engine-lines-heading">
        <div>
          <h3>{classification === 'miss' ? 'Missed opportunity' : 'Engine line'}</h3>
          <p className="muted small">
            Instead of <strong>{playedSan}</strong>, Stockfish recommended <strong>{line.moves[0].san}</strong>.
          </p>
        </div>
        <ClassificationBadge classification={classification} size="sm" />
      </div>

      <div className="engine-line-moves" aria-label="Engine continuation">
        {line.moves.slice(0, 8).map((move, index) => (
          <button
            type="button"
            key={`${move.uci}-${index}`}
            className={currentIndex === index ? 'active' : ''}
            onClick={() => onStep(index)}
            aria-pressed={currentIndex === index}
          >
            {move.san}
          </button>
        ))}
      </div>

      <div className="engine-line-controls">
        {previewing ? (
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onStep(null)}>
              Exit line
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onStep(currentIndex <= 0 ? null : currentIndex - 1)}
            >
              ← Previous
            </button>
            <span className="muted small mono">{currentIndex + 1}/{Math.min(8, line.moves.length)}</span>
            <button
              type="button"
              className="btn btn-green btn-sm"
              disabled={currentIndex >= Math.min(8, line.moves.length) - 1}
              onClick={() => onStep(Math.min(7, currentIndex + 1))}
            >
              Next →
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-green btn-sm" onClick={() => onStep(0)}>
            Show best line
          </button>
        )}
      </div>
    </section>
  );
}

export default EngineLines;
