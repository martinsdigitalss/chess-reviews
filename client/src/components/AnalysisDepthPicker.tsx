import { ANALYSIS_DEPTHS, type AnalysisDepth } from '../types/chess';

interface AnalysisDepthPickerProps {
  value: AnalysisDepth;
  onChange: (depth: AnalysisDepth) => void;
  disabled?: boolean;
}

/**
 * Engine depth selector shown before a game is analysed. The chosen depth is
 * carried into the analysis session so the review runs at that strength.
 */
export function AnalysisDepthPicker({ value, onChange, disabled = false }: AnalysisDepthPickerProps) {
  const option = ANALYSIS_DEPTHS[value];

  return (
    <label className="analysis-depth-picker">
      <span className="analysis-depth-label">Analysis depth</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as AnalysisDepth)}
        aria-label="Analysis depth"
        title={`${option.label} · depth ${option.depth} — ${option.hint}`}
      >
        {(Object.keys(ANALYSIS_DEPTHS) as AnalysisDepth[]).map((depthKey) => {
          const item = ANALYSIS_DEPTHS[depthKey];
          return (
            <option key={depthKey} value={depthKey}>
              {item.label} · depth {item.depth}
            </option>
          );
        })}
      </select>
      <span className="muted small analysis-depth-hint">{option.hint}</span>
    </label>
  );
}

export default AnalysisDepthPicker;
