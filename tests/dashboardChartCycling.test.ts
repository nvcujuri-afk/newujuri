import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DASHBOARD_CHART_TYPES,
  CyclingDashboardChart,
  getDonutInnerRadius,
  nextDashboardChartType,
} from '../src/components/ui/CyclingDashboardChart';
import { calculateChartPercentage } from '../src/components/ui/DashboardChartTooltip';

test('cycles chart types in the required order and wraps to pie', () => {
  assert.deepEqual(DASHBOARD_CHART_TYPES, ['pie', 'donut', 'bar', 'line']);
  assert.deepEqual(
    DASHBOARD_CHART_TYPES.map((type) => nextDashboardChartType(type)),
    ['donut', 'bar', 'line', 'pie']
  );
});

test('increases survey donut ring thickness by exactly 50 percent without changing its outer radius', () => {
  const outerRadius = 72;
  const originalInnerRadius = outerRadius * (13 / 18);
  const thickerInnerRadius = getDonutInnerRadius(outerRadius, 13 / 18, 1.5);

  assert.equal(outerRadius - thickerInnerRadius, (outerRadius - originalInnerRadius) * 1.5);
  assert.equal(thickerInnerRadius, 42);
});

test('renders actual pie, donut, bar, and line charts from the same data', () => {
  const sharedData = {
    categories: ['पहिलो', 'दोस्रो'],
    series: [{ name: 'नतिजा', color: '#2563eb', values: [3, 1] }],
  };
  const renderChart = (type: 'pie' | 'donut' | 'bar' | 'line') =>
    renderToStaticMarkup(React.createElement(CyclingDashboardChart, {
      ...sharedData,
      type,
      centerValue: '४',
      centerLabel: 'जम्मा',
    }));

  assert.match(renderChart('pie'), /<path/);
  assert.match(renderChart('donut'), /<circle/);
  assert.match(renderChart('donut'), /जम्मा/);
  assert.match(renderChart('bar'), /<rect/);
  assert.match(renderChart('line'), /<path/);
  for (const type of DASHBOARD_CHART_TYPES) {
    assert.match(renderChart(type), /पहिलो/);
  }
});

test('calculates chart percentages without NaN for zero or missing denominators', () => {
  assert.equal(calculateChartPercentage(25, 100), 25);
  assert.equal(calculateChartPercentage(0, 100), 0);
  assert.equal(calculateChartPercentage(0, 0), null);
  assert.equal(calculateChartPercentage(10, null), null);
  assert.equal(calculateChartPercentage(10, Number.POSITIVE_INFINITY), null);
});
