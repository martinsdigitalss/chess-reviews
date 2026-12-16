import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AnalysisResult, EvalSnapshot, MoveClassification } from '../types/chess';
import type { ActiveVariation, GameTimeline, TimelineMove } from '../utils/gameTimeline';
import { AnalysisMoveList, buildBranchRows } from './AnalysisMoveList';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function move(san: string, uci: string, color: 'white' | 'black'): TimelineMove {
  return {
    san,
    uci,
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    color,
  };
}

const MAIN_MOVES: TimelineMove[] = [
  move('e4', 'e2e4', 'white'),
  move('e5', 'e7e5', 'black'),
  move('Nf3', 'g1f3', 'white'),
  move('Nc6', 'b8c6', 'black'),
  move('Bb5', 'f1b5', 'white'),
  move('a6', 'a7a6', 'black'),
];

const TIMELINE: GameTimeline = {
  positions: Array.from({ length: MAIN_MOVES.length + 1 }, () => START_FEN),
  moves: MAIN_MOVES,
};

function snapshot(cp: number): EvalSnapshot {
  return { cp, mate: null, depth: 12, pv: [] };
}

function result(ply: number, san: string, color: 'white' | 'black', classification: MoveClassification): AnalysisResult {
  return {
    ply,
    moveNumber: Math.floor(ply / 2) + 1,
    san,
    uci: 'a2a3',
    color,
    classification,
    evalBefore: snapshot(20),
    evalAfter: snapshot(20),
    winProbLoss: 0,
    centipawnLoss: 0,
    accuracy: 100,
    isBestMove: classification === 'best',
    isBookMove: classification === 'book',
  };
}

const MAIN_RESULTS: AnalysisResult[] = MAIN_MOVES.map((item, index) =>
  result(index, item.san, item.color, 'best'),
);

/** Ordered marker sequence of main/branch move cells and inline branch blocks. */
function markerSequence(markup: string): string[] {
  const sequence: string[] = [];
  const pattern = /data-testid="branch-block"|data-ply="(\d+)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(markup)) !== null) {
    sequence.push(match[1] ? `ply:${match[1]}` : 'branch-block');
  }
  return sequence;
}

function buttonWithPly(markup: string, ply: number, branch: boolean): string {
  const tags = markup.match(/<button[^>]*>/g) ?? [];
  return tags.find((tag) => tag.includes(`data-ply="${ply}"`) && tag.includes('data-branch="true"') === branch) ?? '';
}

describe('AnalysisMoveList inline branches', () => {
  const branchMove = (
    id: number,
    startPly: number,
    moves: TimelineMove[],
    results: (AnalysisResult | null)[],
  ): ActiveVariation => ({
    id,
    startPly,
    moves,
    positions: moves.map(() => START_FEN),
    results,
  });

  it('inserts a branch after the branch-point move and resumes the main line underneath', () => {
    // Branch after 2. Nf3 (startPly = 3): 2... d6 3. d4 exd4
    const variation = branchMove(
      1,
      3,
      [move('d6', 'd7d6', 'black'), move('d4', 'd2d4', 'white'), move('exd4', 'e5d4', 'black')],
      [
        result(3, 'd6', 'black', 'best'),
        result(4, 'd4', 'white', 'best'),
        result(5, 'exd4', 'black', 'best'),
      ],
    );
    const markup = renderToStaticMarkup(
      <AnalysisMoveList
        timeline={TIMELINE}
        results={MAIN_RESULTS}
        variation={variation}
        activePly={4}
        greatPlies={new Set<number>()}
        showcasePlies={new Set<number>()}
        branchAnalyzing={false}
        onSeekMain={() => {}}
        onSeekBranch={() => {}}
        onReturnToMain={() => {}}
      />,
    );

    expect(markerSequence(markup)).toEqual([
      'ply:1', 'ply:2', 'ply:3',
      'branch-block',
      'ply:4', 'ply:5', 'ply:6',
      'ply:4', 'ply:5', 'ply:6',
    ]);
    // The branch is right after 2. Nf3, before the main 2... Nc6 resumes.
    expect(markup.indexOf('data-testid="branch-block"')).toBeLessThan(
      markup.lastIndexOf('data-ply="4"'),
    );
    expect(markup).toContain('Branch after 2. Nf3');
    expect(markup).toContain('2...');
    expect(markup).toContain('data-testid="return-to-main"');
    expect(markup).toContain('Return to main game');

    // Branch moves are marked and the active branch move is highlighted, while
    // the main move with the same ply stays inactive.
    const activeBranch = buttonWithPly(markup, 4, true);
    expect(activeBranch).toContain('data-active="true"');
    expect(activeBranch).toContain('is-branch');
    expect(activeBranch).toContain(' active ');
    const mainCell = buttonWithPly(markup, 4, false);
    expect(mainCell).toContain('data-active="false"');
    expect(mainCell).not.toContain('data-branch');
  });

  it('inserts a branch before the first move and between rows for White branch points', () => {
    const fromStart = branchMove(2, 0, [move('d4', 'd2d4', 'white')], [result(0, 'd4', 'white', 'best')]);
    const startMarkup = renderToStaticMarkup(
      <AnalysisMoveList
        timeline={TIMELINE}
        results={MAIN_RESULTS}
        variation={fromStart}
        activePly={1}
        greatPlies={new Set<number>()}
        showcasePlies={new Set<number>()}
        branchAnalyzing={false}
        onSeekMain={() => {}}
        onSeekBranch={() => {}}
        onReturnToMain={() => {}}
      />,
    );
    expect(markerSequence(startMarkup).slice(0, 4)).toEqual(['branch-block', 'ply:1', 'ply:1', 'ply:2']);

    // Branch after 1... e5 (startPly = 2): 2. d4 exd4
    const evenBranch = branchMove(
      3,
      2,
      [move('d4', 'd2d4', 'white'), move('exd4', 'e5d4', 'black')],
      [result(2, 'd4', 'white', 'best'), result(3, 'exd4', 'black', 'best')],
    );
    const evenMarkup = renderToStaticMarkup(
      <AnalysisMoveList
        timeline={TIMELINE}
        results={MAIN_RESULTS}
        variation={evenBranch}
        activePly={3}
        greatPlies={new Set<number>()}
        showcasePlies={new Set<number>()}
        branchAnalyzing={false}
        onSeekMain={() => {}}
        onSeekBranch={() => {}}
        onReturnToMain={() => {}}
      />,
    );
    expect(markerSequence(evenMarkup)).toEqual([
      'ply:1', 'ply:2',
      'branch-block',
      'ply:3', 'ply:4',
      'ply:3', 'ply:4', 'ply:5', 'ply:6',
    ]);
    expect(evenMarkup).toContain('Branch after 1... e5');
  });

  it('shows a clear Analyzing… spinner in the branch block and on the pending move, then clears it', () => {
    const variation = branchMove(
      4,
      3,
      [move('d6', 'd7d6', 'black')],
      [null],
    );
    const analyzingMarkup = renderToStaticMarkup(
      <AnalysisMoveList
        timeline={TIMELINE}
        results={MAIN_RESULTS}
        variation={variation}
        activePly={4}
        greatPlies={new Set<number>()}
        showcasePlies={new Set<number>()}
        branchAnalyzing
        onSeekMain={() => {}}
        onSeekBranch={() => {}}
        onReturnToMain={() => {}}
      />,
    );
    expect(analyzingMarkup).toContain('data-testid="branch-analyzing"');
    expect(analyzingMarkup).toContain('role="status"');
    expect(analyzingMarkup).toContain('Analyzing…');
    expect(analyzingMarkup).toContain('data-testid="branch-cell-spinner"');
    expect(analyzingMarkup).toContain('data-analyzing="true"');
    expect(analyzingMarkup).toContain('analysis-spinner');

    const readyVariation = branchMove(
      4,
      3,
      [move('d6', 'd7d6', 'black')],
      [result(3, 'd6', 'black', 'inaccuracy')],
    );
    const readyMarkup = renderToStaticMarkup(
      <AnalysisMoveList
        timeline={TIMELINE}
        results={MAIN_RESULTS}
        variation={readyVariation}
        activePly={4}
        greatPlies={new Set<number>()}
        showcasePlies={new Set<number>()}
        branchAnalyzing={false}
        onSeekMain={() => {}}
        onSeekBranch={() => {}}
        onReturnToMain={() => {}}
      />,
    );
    expect(readyMarkup).not.toContain('data-testid="branch-analyzing"');
    expect(readyMarkup).not.toContain('data-testid="branch-cell-spinner"');
    expect(readyMarkup).not.toContain('Analyzing…');
    expect(buttonWithPly(readyMarkup, 4, true)).toContain('data-classification="inaccuracy"');
  });

  it('keeps the main move highlighted when the board is on the main-line prefix of a branch', () => {
    const variation = branchMove(5, 3, [move('d6', 'd7d6', 'black')], [null]);
    const markup = renderToStaticMarkup(
      <AnalysisMoveList
        timeline={TIMELINE}
        results={MAIN_RESULTS}
        variation={variation}
        activePly={3}
        greatPlies={new Set<number>()}
        showcasePlies={new Set<number>()}
        branchAnalyzing={false}
        onSeekMain={() => {}}
        onSeekBranch={() => {}}
        onReturnToMain={() => {}}
      />,
    );
    expect(buttonWithPly(markup, 3, false)).toContain('data-active="true"');
    expect(buttonWithPly(markup, 4, true)).toContain('data-active="false"');
  });

  it('groups branch moves into numbered rows, including Black-to-move starts', () => {
    expect(buildBranchRows(3, 3)).toEqual([
      { number: 2, whiteIndex: null, blackIndex: 0 },
      { number: 3, whiteIndex: 1, blackIndex: 2 },
    ]);
    expect(buildBranchRows(2, 3)).toEqual([
      { number: 2, whiteIndex: 0, blackIndex: 1 },
      { number: 3, whiteIndex: 2, blackIndex: null },
    ]);
  });
});
