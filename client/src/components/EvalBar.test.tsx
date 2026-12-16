import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { EvalSnapshot } from '../types/chess';
import { EvalBar } from './EvalBar';
import { formatEvaluation, whiteWinProbability } from '../utils/evalMath';

function snapshot(partial: Partial<EvalSnapshot>): EvalSnapshot {
  return { cp: 0, mate: null, depth: 12, pv: [], ...partial };
}

describe('EvalBar', () => {
  it('shows a White advantage growing from the bottom with a concise + label', () => {
    const markup = renderToStaticMarkup(
      <EvalBar evaluation={snapshot({ cp: 300 })} height={400} orientation="white" />,
    );
    expect(markup).toContain('+3.0');
    expect(markup).toContain('bottom:0');
    expect(markup).not.toContain('top:0');
    expect(markup).toContain('data-orientation="white"');
    // White is clearly winning: fill is well above half.
    const percent = whiteWinProbability(snapshot({ cp: 300 }));
    expect(percent).toBeGreaterThan(70);
    expect(markup).toContain(`height:${percent}%`);
  });

  it('shows a Black advantage as a short bar from the top when the board is flipped', () => {
    const evaluation = snapshot({ cp: -300 });
    const markup = renderToStaticMarkup(
      <EvalBar evaluation={evaluation} height={400} orientation="black" />,
    );
    expect(markup).toContain('-3.0');
    expect(markup).toContain('top:0');
    expect(markup).not.toContain('bottom:0');
    expect(markup).toContain('data-orientation="black"');
    const percent = whiteWinProbability(evaluation);
    expect(percent).toBeLessThan(30);
    expect(markup).toContain(`height:${percent}%`);
    expect(markup).toContain(`data-white-win="${Math.round(percent)}"`);
  });

  it('renders terminal mates as a full or empty bar with M labels', () => {
    const whiteWins = renderToStaticMarkup(
      <EvalBar evaluation={snapshot({ cp: null, mate: 2 })} height={400} />,
    );
    expect(whiteWins).toContain('M2');
    expect(whiteWins).toContain('height:100%');
    expect(whiteWins).toContain('White 100%, Black 0%');

    const blackWins = renderToStaticMarkup(
      <EvalBar evaluation={snapshot({ cp: null, mate: -1 })} height={400} orientation="black" />,
    );
    expect(blackWins).toContain('-M1');
    expect(blackWins).toContain('height:0%');
    expect(blackWins).toContain('White 0%, Black 100%');
  });

  it('shows a neutral pending bar and a thinking label before an evaluation exists', () => {
    const markup = renderToStaticMarkup(<EvalBar evaluation={null} height={400} thinking />);
    expect(markup).toContain('height:50%');
    expect(markup).toContain('Evaluation pending');
    expect(markup).toContain('is-thinking');
    expect(markup).toContain('…');
  });

  it('formats evaluations concisely from White point of view', () => {
    expect(formatEvaluation(snapshot({ cp: 0 }))).toBe('0.0');
    expect(formatEvaluation(snapshot({ cp: 134 }))).toBe('+1.3');
    expect(formatEvaluation(snapshot({ cp: -47 }))).toBe('-0.5');
    expect(formatEvaluation(snapshot({ cp: null, mate: 4 }))).toBe('M4');
    expect(formatEvaluation(snapshot({ cp: null, mate: -3 }))).toBe('-M3');
  });
});
