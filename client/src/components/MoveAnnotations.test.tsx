import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CLASSIFICATION_ORDER } from '../constants/classification';
import { BoardAnnotations } from './MoveAnnotations';

describe('BoardAnnotations', () => {
  it('places a colored circle at the destination square for every classification', () => {
    for (const classification of CLASSIFICATION_ORDER) {
      const markup = renderToStaticMarkup(
        <BoardAnnotations
          boardWidth={400}
          orientation="white"
          classification={classification}
          toSquare="a5"
        />,
      );
      expect(markup).toContain('move-class-circle');
      expect(markup).toContain(`data-square="a5"`);
      expect(markup).toContain(`data-classification="${classification}"`);
      expect(markup).toContain('left:31px');
      expect(markup).toContain('top:181px');
    }
  });

  it('clears the destination marker when there is no current move', () => {
    const markup = renderToStaticMarkup(
      <BoardAnnotations boardWidth={400} orientation="white" classification={null} toSquare={null} />,
    );
    expect(markup).not.toContain('move-class-circle');
    expect(markup).not.toContain('board-class-chip');
  });
});
