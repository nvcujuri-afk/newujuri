import React from 'react';

export type DashboardChartType = 'pie' | 'donut' | 'bar' | 'line';

export const DASHBOARD_CHART_TYPES: DashboardChartType[] = ['pie', 'donut', 'bar', 'line'];

export function nextDashboardChartType(current: DashboardChartType): DashboardChartType {
  const currentIndex = DASHBOARD_CHART_TYPES.indexOf(current);
  return DASHBOARD_CHART_TYPES[(currentIndex + 1) % DASHBOARD_CHART_TYPES.length];
}

export function getDonutInnerRadius(
  outerRadius: number,
  currentInnerRadiusRatio: number,
  thicknessMultiplier = 1
): number {
  const currentThickness = outerRadius * (1 - currentInnerRadiusRatio);
  return Math.max(0, outerRadius - currentThickness * thicknessMultiplier);
}

interface DashboardChartSeries {
  name: string;
  color: string;
  values: number[];
  colors?: string[];
}

interface CyclingDashboardChartProps {
  categories: string[];
  series: DashboardChartSeries[];
  type: DashboardChartType;
  chartSizeClassName?: string;
  centerValue?: string;
  centerLabel?: string;
  centerValueFontSize?: number;
  centerLabelFontSize?: number;
  donutInnerRadiusRatio?: number;
  donutThicknessMultiplier?: number;
  plotSizeClassName?: string;
  stacked?: boolean;
  formatValue?: (value: number) => string;
  onCategoryClick?: (index: number) => void;
}

const CENTER = 100;
const OUTER_RADIUS = 99.5;

function chartColor(series: DashboardChartSeries, categoryIndex: number): string {
  return series.colors?.[categoryIndex] || series.color;
}

function shortCategoryLabel(label: string, limit: number): string {
  const normalized = label.replace(/\s*प्रदेश$/, '').trim();
  return normalized.length > limit ? `${normalized.slice(0, limit - 1)}…` : normalized;
}

function arcPath(
  startAngle: number,
  endAngle: number,
  outerRadius: number,
  innerRadius: number
): string {
  const point = (radius: number, angle: number) => ({
    x: CENTER + radius * Math.cos(angle),
    y: CENTER + radius * Math.sin(angle),
  });
  const startOuter = point(outerRadius, startAngle);
  const endOuter = point(outerRadius, endAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;

  if (!innerRadius) {
    return `M ${CENTER} ${CENTER} L ${startOuter.x} ${startOuter.y} A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${endOuter.x} ${endOuter.y} Z`;
  }

  const endInner = point(innerRadius, endAngle);
  const startInner = point(innerRadius, startAngle);
  return `M ${startOuter.x} ${startOuter.y} A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${endOuter.x} ${endOuter.y} L ${endInner.x} ${endInner.y} A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${startInner.x} ${startInner.y} Z`;
}

export function CyclingDashboardChart({
  categories,
  series,
  type,
  chartSizeClassName = 'h-48 w-48',
  centerValue,
  centerLabel,
  centerValueFontSize = 24,
  centerLabelFontSize = 12,
  donutInnerRadiusRatio = 7 / 12,
  donutThicknessMultiplier = 1,
  plotSizeClassName = 'h-[230px] w-full',
  stacked = false,
  formatValue = (value) => String(value),
  onCategoryClick,
}: CyclingDashboardChartProps) {
  const values = series.flatMap((item) => item.values.map((value) => Math.max(0, value)));
  const maxValue = Math.max(
    1,
    ...(type === 'bar' && stacked
      ? categories.map((_, categoryIndex) =>
          series.reduce((sum, item) => sum + Math.max(0, item.values[categoryIndex] || 0), 0)
        )
      : values)
  );
  const total = values.reduce((sum, value) => sum + value, 0);
  const chartLabel = `${type === 'pie' ? 'पाई' : type === 'donut' ? 'डोनट' : type === 'bar' ? 'बार' : 'लाइन'} चार्ट`;

  if (type === 'pie' || type === 'donut') {
    const innerRadius = type === 'donut'
      ? getDonutInnerRadius(OUTER_RADIUS, donutInnerRadiusRatio, donutThicknessMultiplier)
      : 0;
    const slices = series.flatMap((item, seriesIndex) =>
      categories.map((category, categoryIndex) => ({
        categoryIndex,
        seriesIndex,
        label: series.length > 1 ? `${category} — ${item.name}` : category,
        value: Math.max(0, item.values[categoryIndex] || 0),
        color: chartColor(item, categoryIndex),
      }))
    ).filter((slice) => slice.value > 0);
    let startAngle = -Math.PI / 2;

    return (
      <svg
        viewBox="0 0 200 200"
        className={chartSizeClassName}
        role="group"
        aria-label={chartLabel}
      >
        {total > 0 && slices.length === 1 ? (
          <circle
            cx={CENTER}
            cy={CENTER}
            r={OUTER_RADIUS}
            fill={slices[0].color}
            stroke="white"
            strokeWidth={1}
            role={onCategoryClick ? 'button' : undefined}
            tabIndex={onCategoryClick ? 0 : undefined}
            onClick={onCategoryClick ? () => onCategoryClick(slices[0].categoryIndex) : undefined}
            onKeyDown={onCategoryClick ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onCategoryClick(slices[0].categoryIndex);
              }
            } : undefined}
          >
            <title>{`${slices[0].label}: ${formatValue(slices[0].value)}`}</title>
          </circle>
        ) : total > 0 ? slices.map((slice) => {
          const endAngle = startAngle + (slice.value / total) * Math.PI * 2;
          const path = arcPath(startAngle, endAngle, OUTER_RADIUS, innerRadius);
          startAngle = endAngle;
          const commonProps = {
            fill: slice.color,
            stroke: 'white',
            strokeWidth: 1,
            role: onCategoryClick ? 'button' : undefined,
            tabIndex: onCategoryClick ? 0 : undefined,
            onClick: onCategoryClick ? () => onCategoryClick(slice.categoryIndex) : undefined,
            onKeyDown: onCategoryClick
              ? (event: React.KeyboardEvent<SVGPathElement>) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onCategoryClick(slice.categoryIndex);
                  }
                }
              : undefined,
          };
          return (
            <path key={`${slice.seriesIndex}-${slice.categoryIndex}`} d={path} {...commonProps}>
              <title>{`${slice.label}: ${formatValue(slice.value)}`}</title>
            </path>
          );
        }) : (
          <circle cx={CENTER} cy={CENTER} r={OUTER_RADIUS} fill="#e2e8f0">
            <title>डाटा उपलब्ध छैन</title>
          </circle>
        )}
        {type === 'donut' && (
          <>
            <circle
              cx={CENTER}
              cy={CENTER}
              r={innerRadius}
              className="fill-white dark:fill-slate-900"
            />
            {centerValue !== undefined && (
              <>
                <text
                  x={CENTER}
                  y={centerLabel ? 92 : 104}
                  textAnchor="middle"
                  fontSize={centerValueFontSize}
                  className="fill-slate-900 font-bold dark:fill-slate-100"
                >
                  {centerValue}
                </text>
                {centerLabel && (
                  <text
                    x={CENTER}
                    y={121}
                    textAnchor="middle"
                    fontSize={centerLabelFontSize}
                    className="fill-slate-500 dark:fill-slate-400"
                  >
                    {centerLabel}
                  </text>
                )}
              </>
            )}
          </>
        )}
      </svg>
    );
  }

  const width = 360;
  const height = 220;
  const left = 20;
  const right = 12;
  const top = 16;
  const bottom = 48;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const baseline = top + plotHeight;
  const groupWidth = plotWidth / Math.max(1, categories.length);
  const valueY = (value: number) => baseline - (Math.max(0, value) / maxValue) * plotHeight;
  const labelLimit = categories.length > 5 ? 7 : 12;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={plotSizeClassName}
      role="group"
      aria-label={chartLabel}
    >
      {[0, 0.5, 1].map((fraction) => {
        const y = top + plotHeight * fraction;
        return (
          <line
            key={fraction}
            x1={left}
            x2={width - right}
            y1={y}
            y2={y}
            className="stroke-slate-100 dark:stroke-slate-800"
          />
        );
      })}
      {type === 'bar' ? (
        stacked ? categories.map((category, categoryIndex) => {
          const barWidth = Math.min(28, groupWidth * 0.62);
          const x = left + categoryIndex * groupWidth + (groupWidth - barWidth) / 2;
          const categoryTotal = series.reduce(
            (sum, item) => sum + Math.max(0, item.values[categoryIndex] || 0),
            0
          );
          let previousValue = 0;
          return (
            <g
              key={category}
              role={onCategoryClick ? 'button' : undefined}
              tabIndex={onCategoryClick ? 0 : undefined}
              onClick={onCategoryClick ? () => onCategoryClick(categoryIndex) : undefined}
              onKeyDown={onCategoryClick ? (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onCategoryClick(categoryIndex);
                }
              } : undefined}
            >
              {series.map((item, seriesIndex) => {
                const value = Math.max(0, item.values[categoryIndex] || 0);
                const y = valueY(previousValue + value);
                const segmentHeight = valueY(previousValue) - y;
                previousValue += value;
                return (
                  <rect
                    key={seriesIndex}
                    x={x}
                    y={y}
                    width={barWidth}
                    height={Math.max(0, segmentHeight)}
                    fill={item.color}
                  >
                    <title>{`${category} — ${item.name}: ${formatValue(value)}`}</title>
                  </rect>
                );
              })}
              {categoryTotal > 0 && (
                <text
                  x={x + barWidth / 2}
                  y={Math.max(top + 9, valueY(categoryTotal) - 4)}
                  textAnchor="middle"
                  className="fill-slate-700 text-[12px] font-semibold dark:fill-slate-300"
                >
                  {formatValue(categoryTotal)}
                </text>
              )}
              <title>{`${category}: ${formatValue(categoryTotal)}`}</title>
            </g>
          );
        }) : series.flatMap((item, seriesIndex) =>
          categories.map((category, categoryIndex) => {
            const value = Math.max(0, item.values[categoryIndex] || 0);
            const barWidth = Math.min(28, groupWidth * 0.62 / Math.max(1, series.length));
            const groupContentWidth = barWidth * series.length;
            const x = left + categoryIndex * groupWidth +
              (groupWidth - groupContentWidth) / 2 + seriesIndex * barWidth;
            const y = valueY(value);
            return (
              <g
                key={`${seriesIndex}-${categoryIndex}`}
                role={onCategoryClick ? 'button' : undefined}
                tabIndex={onCategoryClick ? 0 : undefined}
                onClick={onCategoryClick ? () => onCategoryClick(categoryIndex) : undefined}
                onKeyDown={onCategoryClick ? (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onCategoryClick(categoryIndex);
                  }
                } : undefined}
              >
                <rect
                  x={x}
                  y={value ? y : baseline - 1}
                  width={barWidth}
                  height={value ? Math.max(1, baseline - y) : 1}
                  rx={3}
                  fill={series.length === 1 ? chartColor(item, categoryIndex) : item.color}
                />
                {value > 0 && (
                  <text
                    x={x + barWidth / 2}
                    y={Math.max(top + 9, y - 4)}
                    textAnchor="middle"
                    className="fill-slate-700 text-[12px] font-semibold dark:fill-slate-300"
                  >
                    {formatValue(value)}
                  </text>
                )}
                <title>{`${category}${series.length > 1 ? ` — ${item.name}` : ''}: ${formatValue(value)}`}</title>
              </g>
            );
          })
        )
      ) : series.map((item, seriesIndex) => {
        const points = categories.map((category, categoryIndex) => ({
          categoryIndex,
          category,
          value: Math.max(0, item.values[categoryIndex] || 0),
          x: left + (categories.length === 1
            ? plotWidth / 2
            : categoryIndex * plotWidth / (categories.length - 1)),
        }));
        const path = points.map((point, index) =>
          `${index === 0 ? 'M' : 'L'} ${point.x} ${valueY(point.value)}`
        ).join(' ');
        return (
          <g key={seriesIndex}>
            <path d={path} fill="none" stroke={item.color} strokeWidth={3} strokeLinejoin="round" />
            {points.map((point) => (
              <g
                key={point.categoryIndex}
                role={onCategoryClick ? 'button' : undefined}
                tabIndex={onCategoryClick ? 0 : undefined}
                onClick={onCategoryClick ? () => onCategoryClick(point.categoryIndex) : undefined}
                onKeyDown={onCategoryClick ? (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onCategoryClick(point.categoryIndex);
                  }
                } : undefined}
              >
                <circle cx={point.x} cy={valueY(point.value)} r={4} fill={item.color} />
                <title>{`${point.category}${series.length > 1 ? ` — ${item.name}` : ''}: ${formatValue(point.value)}`}</title>
              </g>
            ))}
          </g>
        );
      })}
      {categories.map((category, index) => {
        const x = type === 'line'
          ? left + (categories.length === 1 ? plotWidth / 2 : index * plotWidth / (categories.length - 1))
          : left + index * groupWidth + groupWidth / 2;
        return (
          <text
            key={category}
            x={x}
            y={height - 14}
            textAnchor="middle"
            className="fill-slate-500 text-[10px] dark:fill-slate-400"
          >
            <title>{category}</title>
            {shortCategoryLabel(category, labelLimit)}
          </text>
        );
      })}
    </svg>
  );
}
