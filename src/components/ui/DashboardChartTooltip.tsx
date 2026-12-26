import React from 'react';
import { latinToDevanagari } from '../../utils/nepaliCalendar';

export interface DashboardChartTooltipData {
  label: string;
  count: number;
  denominator: number | null;
  description?: string;
}

export function calculateChartPercentage(
  count: number,
  denominator: number | null
): number | null {
  if (
    !Number.isFinite(count) ||
    denominator === null ||
    !Number.isFinite(denominator) ||
    denominator <= 0
  ) return null;
  return (count / denominator) * 100;
}

export function DashboardChartTooltip({
  data,
  position,
  className,
}: {
  data: DashboardChartTooltipData;
  position?: { x: number; y: number };
  className?: string;
}) {
  const percentage = calculateChartPercentage(data.count, data.denominator);
  const countLabel = latinToDevanagari(data.count);
  const denominatorLabel =
    data.denominator !== null && Number.isFinite(data.denominator)
      ? latinToDevanagari(data.denominator)
      : 'डाटा उपलब्ध छैन';

  return (
    <div
      role="tooltip"
      className={`pointer-events-none z-50 min-w-44 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white shadow-xl dark:border-slate-600 dark:bg-slate-800 ${className || ''}`}
      style={
        position
          ? {
              position: 'fixed',
              left: position.x,
              top: position.y,
              transform: 'translate(10px, 10px)',
            }
          : undefined
      }
    >
      <strong className="block font-semibold">{data.label}</strong>
      {data.description && (
        <span className="mt-0.5 block text-[10px] text-slate-300">{data.description}</span>
      )}
      <span className="mt-1 block tabular-nums">
        संख्या: {countLabel}
      </span>
      <span className="block tabular-nums">
        कुल/आधार: {denominatorLabel}
      </span>
      <span className="block tabular-nums">
        प्रतिशत:{' '}
        {percentage === null
          ? 'डाटा उपलब्ध छैन'
          : `${latinToDevanagari(percentage.toFixed(1))}%`}
      </span>
    </div>
  );
}
