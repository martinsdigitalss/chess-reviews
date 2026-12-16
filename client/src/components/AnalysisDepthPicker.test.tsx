import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AnalysisDepthPicker } from './AnalysisDepthPicker';

describe('AnalysisDepthPicker', () => {
  it('offers every engine depth and marks the current selection', () => {
    const markup = renderToStaticMarkup(
      <AnalysisDepthPicker value="deep" onChange={() => {}} />,
    );
    expect(markup).toContain('aria-label="Analysis depth"');
    expect(markup).toContain('Fast · depth 8');
    expect(markup).toContain('Standard · depth 12');
    expect(markup).toContain('Deep · depth 15');
    expect(markup).toMatch(/<option value="deep" selected="">Deep · depth 15<\/option>/);
    expect(markup).toContain('Slower, more accurate');
  });

  it('can be disabled while the engine is busy', () => {
    const markup = renderToStaticMarkup(
      <AnalysisDepthPicker value="standard" onChange={() => {}} disabled />,
    );
    expect(markup).toContain('disabled');
  });
});
