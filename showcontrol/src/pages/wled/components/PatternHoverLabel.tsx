import { memo } from 'react';
import type { PatternId } from '@/stores/wledControlStore';
import { getWledPatternOption, getWledPatternUIConfig } from '../patternMeta';

function patternControlSummary(patternId: PatternId): string {
  const config = getWledPatternUIConfig(patternId);
  const controls: string[] = [];
  if (config.showSpeed) controls.push('Speed');
  if (config.showIntensity) controls.push('Intensity');
  if (config.showReverse) controls.push('Reverse');
  if (config.showDecay) controls.push(config.decayLabel ?? 'Decay');
  if (config.showBrightnessRange) controls.push('Brightness Range');
  return controls.length > 0 ? controls.join(', ') : 'No extra controls';
}

interface PatternHoverLabelProps {
  pattern: PatternId;
}

export const PatternHoverLabel = memo(function PatternHoverLabel({ pattern }: PatternHoverLabelProps) {
  const meta = getWledPatternOption(pattern);
  if (!meta) return <span>{pattern}</span>;
  const controls = patternControlSummary(pattern);
  return (
    <span
      className="cursor-help rounded-sm underline decoration-dotted underline-offset-2"
      title={`${meta.name}\n${meta.details}\nControls: ${controls}`}
    >
      {meta.name}
    </span>
  );
});
