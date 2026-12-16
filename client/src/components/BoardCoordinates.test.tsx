import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BoardCoordinates } from './BoardCoordinates';

const LIGHT = '#ebecd0';
const DARK = '#739552';

describe('BoardCoordinates', () => {
  it('centres each file label on its column in white orientation', () => {
    const markup = renderToStaticMarkup(
      <BoardCoordinates boardWidth={400} orientation="white" lightColor={LIGHT} darkColor={DARK} />,
    );
    // 400px board -> 50px squares, inset = round(50 * 0.1) = 5px.
    for (let col = 0; col < 8; col += 1) {
      const file = 'abcdefgh'[col];
      expect(markup).toContain(`left:${col * 50}px`);
      expect(markup).toContain('bottom:5px');
      expect(markup).toContain(`>${file}</span>`);
    }
  });

  it('orders ranks top-to-bottom 8..1 in white orientation and nudges them down', () => {
    const markup = renderToStaticMarkup(
      <BoardCoordinates boardWidth={400} orientation="white" lightColor={LIGHT} darkColor={DARK} />,
    );
    for (let row = 0; row < 8; row += 1) {
      const rank = String(8 - row);
      expect(markup).toContain(`top:${row * 50 + 5}px`);
      expect(markup).toContain(`>${rank}</span>`);
    }
  });

  it('reverses files and ranks for black orientation', () => {
    const markup = renderToStaticMarkup(
      <BoardCoordinates boardWidth={400} orientation="black" lightColor={LIGHT} darkColor={DARK} />,
    );
    const fileLabels = [...markup.matchAll(/board-coordinate-file[^>]*>([a-h])<\/span>/g)].map((m) => m[1]);
    expect(fileLabels).toEqual(['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a']);
    const rankLabels = [...markup.matchAll(/board-coordinate-rank[^>]*>([1-8])<\/span>/g)].map((m) => m[1]);
    expect(rankLabels).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  });
});
