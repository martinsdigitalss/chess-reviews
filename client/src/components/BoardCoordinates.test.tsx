import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BOARD_COORDINATE_GAP, BOARD_COORDINATE_GUTTER } from '../constants/board';
import { BoardCoordinates } from './BoardCoordinates';

const GUTTER_LABEL = BOARD_COORDINATE_GUTTER - BOARD_COORDINATE_GAP;

describe('BoardCoordinates', () => {
  it('centres file labels below the board without covering the bottom rank', () => {
    const markup = renderToStaticMarkup(
      <BoardCoordinates boardWidth={400} orientation="white" />,
    );
    for (let col = 0; col < 8; col += 1) {
      const file = 'abcdefgh'[col];
      expect(markup).toContain(`data-file="${file}"`);
      expect(markup).toContain(`left:${col * 50}px`);
    }
    // The board ends at y=400; labels begin 3px below it in reserved space.
    expect(markup).toContain(`top:${400 + BOARD_COORDINATE_GAP}px`);
    expect(markup).toContain(`height:${GUTTER_LABEL}px`);
    expect(markup).not.toContain('bottom:');
  });

  it('centres rank labels in the left gutter outside the playable squares', () => {
    const markup = renderToStaticMarkup(
      <BoardCoordinates boardWidth={400} orientation="white" />,
    );
    for (let row = 0; row < 8; row += 1) {
      const rank = String(8 - row);
      expect(markup).toContain(`data-rank="${rank}"`);
      expect(markup).toContain(`top:${row * 50}px`);
    }
    expect(markup).toContain(`left:-${BOARD_COORDINATE_GUTTER}px`);
    expect(markup).toContain(`width:${GUTTER_LABEL}px`);
    expect(markup).toContain('height:50px');
    expect(markup).toContain('pointer-events:none');
  });

  it('reverses files and ranks for black orientation', () => {
    const markup = renderToStaticMarkup(
      <BoardCoordinates boardWidth={400} orientation="black" />,
    );
    const fileLabels = [...markup.matchAll(/data-file="([a-h])"/g)].map((m) => m[1]);
    expect(fileLabels).toEqual(['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a']);
    const rankLabels = [...markup.matchAll(/data-rank="([1-8])"/g)].map((m) => m[1]);
    expect(rankLabels).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  });
});
