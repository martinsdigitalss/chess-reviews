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

  it('shows the loading state where the classification badge normally appears', () => {
    const markup = renderToStaticMarkup(
      <BoardAnnotations
        boardWidth={400}
        orientation="white"
        classification={null}
        toSquare="e4"
        analyzing
        analyzingToSquare="e4"
      />,
    );
    expect(markup).toContain('data-testid="board-branch-analyzing"');
    expect(markup).toContain('role="status"');
    expect(markup).toContain('Analyzing');
    expect(markup).toContain('analysis-spinner');
    // The marker sits on the analyzed destination square, like a badge would.
    expect(markup).toContain('data-testid="board-branch-analyzing-marker"');
    expect(markup).toContain('data-square="e4"');
    expect(markup).not.toContain('data-classification=');
  });

  it('replaces the loading state with the classification once the review is done', () => {
    const markup = renderToStaticMarkup(
      <BoardAnnotations
        boardWidth={400}
        orientation="white"
        classification="excellent"
        toSquare="e4"
      />,
    );
    expect(markup).not.toContain('board-branch-analyzing');
    expect(markup).not.toContain('Analyzing');
    expect(markup).toContain('data-classification="excellent"');
    expect(markup).toContain('board-class-chip');
  });
});
