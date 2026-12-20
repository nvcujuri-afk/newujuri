import html2canvas from 'html2canvas';
import PptxGenJS from 'pptxgenjs';
import { normalizePptxColor, normalizePptxCssValue } from './pptxColors';

const SLIDE_WIDTH = 13.333;
const SLIDE_HEIGHT = 7.5;
const FONT_FACE = 'Noto Sans Devanagari';
const NAVY = normalizePptxColor('#12315A');
const BLUE = normalizePptxColor('#2457A7');
const TEAL = normalizePptxColor('#078A9B');
const RED = normalizePptxColor('#C63842');
const GREEN = normalizePptxColor('#23834A');
const INK = normalizePptxColor('#172B45');
const MUTED = normalizePptxColor('#5F6F82');
const GRID = normalizePptxColor('#D9E1EA');
const PALE = normalizePptxColor('#F3F6FA');
const WHITE = normalizePptxColor('#FFFFFF');
const AMBER = normalizePptxColor('#D98E04');
const PURPLE = normalizePptxColor('#7957A5');

const CAPTURE_COLOR_PROPERTIES = [
  'color',
  'background-color',
  'background-image',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'outline-color',
  'text-decoration-color',
  '-webkit-text-stroke-color',
  'column-rule-color',
  'box-shadow',
  'text-shadow',
  'fill',
  'stroke',
  'stop-color',
  'flood-color',
  'lighting-color',
  'caret-color',
  'filter',
  'mask-image',
  'border-image-source',
] as const;
const SVG_COLOR_ATTRIBUTES = [
  'color',
  'fill',
  'stroke',
  'stop-color',
  'flood-color',
  'lighting-color',
] as const;

let captureId = 0;

export interface ReportMetric {
  label: string;
  value: string | number;
  hint?: string;
}

export interface ReportChartOption {
  key: string;
  label: string;
  count: number;
  percent: number | null;
}

export interface ReportAnalysisSection {
  key: string;
  title: string;
  total: number;
  denominatorLabel?: string;
  note?: string;
  options: readonly ReportChartOption[];
}

export interface ReportTable {
  title: string;
  columns: readonly string[];
  columnWidths?: readonly number[];
  rows: readonly (readonly string[])[];
  rowsPerSlide?: number;
}

export interface ReportCoverageCheck {
  selector: string;
  availableOptions: readonly { key: string; label: string }[];
  generatedOptions: readonly { key: string; label: string }[];
}

export interface DashboardReportDefinition {
  title: string;
  subtitle: string;
  reportDate: string;
  filters: string;
  metrics: readonly ReportMetric[];
  geographicTitle?: string;
  geographicItems?: readonly ReportChartOption[];
  mapImage?: { data: string; width: number; height: number };
  insights?: readonly string[];
  sections: readonly ReportAnalysisSection[];
  tables?: readonly ReportTable[];
  coverage: readonly ReportCoverageCheck[];
}

export interface OptionCoverageResult {
  selector: string;
  availableCount: number;
  generatedCount: number;
  missing: string[];
  duplicates: string[];
  unexpected: string[];
}

export interface LayoutBox {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function getLayoutIssues(
  boxes: readonly LayoutBox[],
  width = SLIDE_WIDTH,
  height = SLIDE_HEIGHT
): string[] {
  const issues: string[] = [];
  boxes.forEach((box, index) => {
    if (
      box.w <= 0 ||
      box.h <= 0 ||
      box.x < 0 ||
      box.y < 0 ||
      box.x + box.w > width + 0.001 ||
      box.y + box.h > height + 0.001
    ) {
      issues.push(`${box.name} is outside the slide boundary`);
    }
    boxes.slice(index + 1).forEach((other) => {
      const intersects =
        box.x < other.x + other.w &&
        box.x + box.w > other.x &&
        box.y < other.y + other.h &&
        box.y + box.h > other.y;
      if (intersects) issues.push(`${box.name} overlaps ${other.name}`);
    });
  });
  return issues;
}

export function assertLayoutBoxes(boxes: readonly LayoutBox[]): void {
  const issues = getLayoutIssues(boxes);
  if (issues.length) throw new Error(`PPTX layout validation failed: ${issues.join('; ')}`);
}

export function validateOptionCoverage(
  selector: string,
  availableOptions: readonly { key: string; label: string }[],
  generatedOptions: readonly { key: string; label: string }[]
): OptionCoverageResult {
  const availableKeys = new Set(availableOptions.map((option) => option.key));
  const generatedCounts = new Map<string, number>();
  generatedOptions.forEach((option) =>
    generatedCounts.set(option.key, (generatedCounts.get(option.key) || 0) + 1)
  );
  const missing = availableOptions
    .filter((option) => !generatedCounts.has(option.key))
    .map((option) => option.label);
  const duplicates = generatedOptions
    .filter((option, index) => generatedOptions.findIndex((item) => item.key === option.key) !== index)
    .map((option) => option.label);
  const unexpected = generatedOptions
    .filter((option) => !availableKeys.has(option.key))
    .map((option) => option.label);
  const result = {
    selector,
    availableCount: availableOptions.length,
    generatedCount: generatedOptions.length,
    missing,
    duplicates,
    unexpected,
  };
  if (missing.length || duplicates.length || unexpected.length || availableOptions.length !== generatedOptions.length) {
    throw new Error(
      `${selector} analysis coverage incomplete: available ${availableOptions.length}, generated ${generatedOptions.length}; ` +
      `missing: ${missing.join(', ') || 'none'}; duplicates: ${duplicates.join(', ') || 'none'}; ` +
      `unexpected: ${unexpected.join(', ') || 'none'}.`
    );
  }
  return result;
}

export async function captureDashboardMap(
  element: HTMLElement | null
): Promise<{ data: string; width: number; height: number } | undefined> {
  if (!element || !element.querySelector('svg')) return undefined;
  const markerName = 'data-pptx-color-normalization';
  const previousMarker = element.getAttribute(markerName);
  const markerValue = `capture-${++captureId}`;
  element.setAttribute(markerName, markerValue);
  try {
    const canvas = await html2canvas(element, {
      backgroundColor: normalizePptxCssValue('#FFFFFF'),
      logging: false,
      scale: 1.5,
      useCORS: true,
      onclone: (clonedDocument) => {
        const cloneRoot = clonedDocument.querySelector(`[${markerName}="${markerValue}"]`);
        if (!cloneRoot) throw new Error('Dashboard map color-safe clone could not be located.');
        const sourceAncestors: Element[] = [];
        const clonedAncestors: Element[] = [];
        let sourceParent = element.parentElement;
        let clonedParent = cloneRoot.parentElement;
        while (sourceParent && clonedParent) {
          sourceAncestors.unshift(sourceParent);
          clonedAncestors.unshift(clonedParent);
          sourceParent = sourceParent.parentElement;
          clonedParent = clonedParent.parentElement;
        }
        if (sourceParent || clonedParent) {
          throw new Error('Dashboard map ancestor structure changed during color normalization.');
        }
        const sourceElements = [
          ...sourceAncestors,
          element,
          ...Array.from(element.querySelectorAll('*')),
        ];
        const clonedElements = [
          ...clonedAncestors,
          cloneRoot,
          ...Array.from(cloneRoot.querySelectorAll('*')),
        ];
        if (sourceElements.length !== clonedElements.length) {
          throw new Error('Dashboard map clone structure changed during color normalization.');
        }
        sourceElements.forEach((source, index) => {
          const clone = clonedElements[index];
          if (!('style' in source) || !('style' in clone)) return;
          const sourceStyle = getComputedStyle(source);
          const cloneStyle = clone.style as CSSStyleDeclaration;
          const resolveVariable = (name: string) => sourceStyle.getPropertyValue(name).trim() || undefined;
          CAPTURE_COLOR_PROPERTIES.forEach((property) => {
            const value = sourceStyle.getPropertyValue(property);
            if (!value) return;
            cloneStyle.setProperty(
              property,
              normalizePptxCssValue(value, resolveVariable),
              'important'
            );
          });
          SVG_COLOR_ATTRIBUTES.forEach((attribute) => {
            const value = source.getAttribute(attribute);
            if (value === null) return;
            const colorValue = value.toLowerCase() === 'currentcolor'
              ? sourceStyle.getPropertyValue(attribute)
              : value;
            clone.setAttribute(attribute, normalizePptxCssValue(colorValue, resolveVariable));
          });
        });
      },
    });
    return {
      data: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    if (previousMarker === null) element.removeAttribute(markerName);
    else element.setAttribute(markerName, previousMarker);
  }
}

type Presentation = InstanceType<typeof PptxGenJS>;
type Slide = ReturnType<Presentation['addSlide']>;

function addAccentBar(slide: Slide, reportTitle: string): void {
  slide.addShape('rect', {
    x: 0,
    y: 0,
    w: SLIDE_WIDTH,
    h: 0.12,
    line: { color: NAVY, transparency: 100 },
    fill: { color: NAVY },
  });
  slide.addShape('rect', {
    x: 0,
    y: 0.12,
    w: 4.45,
    h: 0.035,
    line: { color: BLUE, transparency: 100 },
    fill: { color: BLUE },
  });
  slide.addShape('rect', {
    x: 4.45,
    y: 0.12,
    w: 4.45,
    h: 0.035,
    line: { color: RED, transparency: 100 },
    fill: { color: RED },
  });
  slide.addShape('rect', {
    x: 8.9,
    y: 0.12,
    w: SLIDE_WIDTH - 8.9,
    h: 0.035,
    line: { color: GREEN, transparency: 100 },
    fill: { color: GREEN },
  });
  slide.addText('राष्ट्रिय सतर्कता केन्द्र', {
    x: 0.58,
    y: 0.25,
    w: 4.6,
    h: 0.22,
    fontFace: FONT_FACE,
    fontSize: 9,
    color: MUTED,
    margin: 0,
  });
  slide.addText(reportTitle, {
    x: 0.58,
    y: 0.52,
    w: 12.15,
    h: 0.43,
    fontFace: FONT_FACE,
    fontSize: 19,
    bold: true,
    color: NAVY,
    fit: 'shrink',
    margin: 0,
    breakLine: false,
  });
}

function addFooter(slide: Slide, slideNumber: number, reportDate: string): void {
  slide.addShape('line', {
    x: 0.58,
    y: 7.12,
    w: 12.15,
    h: 0,
    line: { color: GRID, width: 0.6 },
  });
  slide.addText(`आधिकारिक विश्लेषण प्रतिवेदन · तयार मिति ${reportDate}`, {
    x: 0.6,
    y: 7.18,
    w: 10.6,
    h: 0.16,
    fontFace: FONT_FACE,
    fontSize: 7,
    color: MUTED,
    margin: 0,
  });
  slide.addText(String(slideNumber), {
    x: 11.9,
    y: 7.17,
    w: 0.8,
    h: 0.18,
    fontFace: FONT_FACE,
    fontSize: 8,
    color: MUTED,
    align: 'right',
    margin: 0,
  });
}

function addContentHeader(
  slide: Slide,
  title: string,
  subtitle: string,
  slideNumber: number,
  reportDate: string
): void {
  addAccentBar(slide, title);
  slide.addText(subtitle, {
    x: 0.6,
    y: 1.02,
    w: 12.05,
    h: 0.3,
    fontFace: FONT_FACE,
    fontSize: 9,
    color: MUTED,
    fit: 'shrink',
    margin: 0,
    breakLine: false,
  });
  addFooter(slide, slideNumber, reportDate);
}

function addCoverSlide(
  deck: Presentation,
  report: DashboardReportDefinition,
  slideNumber: number
): void {
  const slide = deck.addSlide();
  slide.background = { color: WHITE };
  addAccentBar(slide, report.title);
  slide.addShape('rect', {
    x: 0.62,
    y: 1.38,
    w: 0.09,
    h: 3.12,
    line: { color: BLUE, transparency: 100 },
    fill: { color: BLUE },
  });
  slide.addText(report.subtitle, {
    x: 1.0,
    y: 1.48,
    w: 10.9,
    h: 0.95,
    fontFace: FONT_FACE,
    fontSize: 25,
    bold: true,
    color: INK,
    fit: 'shrink',
    margin: 0,
    breakLine: false,
    valign: 'middle',
  });
  slide.addText('उजुरी व्यवस्थापन, अनुगमन तथा मूल्याङ्कनका लागि तथ्याङ्कमा आधारित प्रतिवेदन', {
    x: 1.02,
    y: 2.64,
    w: 10.7,
    h: 0.46,
    fontFace: FONT_FACE,
    fontSize: 12,
    color: MUTED,
    fit: 'shrink',
    margin: 0,
  });
  slide.addShape('roundRect', {
    x: 1.0,
    y: 3.43,
    w: 11.2,
    h: 1.45,
    rectRadius: 0.08,
    line: { color: GRID, width: 0.8 },
    fill: { color: PALE },
  });
  slide.addText(`लागू फिल्टर: ${report.filters}`, {
    x: 1.28,
    y: 3.72,
    w: 10.65,
    h: 0.68,
    fontFace: FONT_FACE,
    fontSize: 12,
    color: INK,
    fit: 'shrink',
    margin: 0,
    breakLine: false,
    valign: 'middle',
  });
  slide.addText(`प्रतिवेदन मिति: ${report.reportDate}`, {
    x: 1.02,
    y: 5.34,
    w: 6.0,
    h: 0.35,
    fontFace: FONT_FACE,
    fontSize: 11,
    color: MUTED,
    margin: 0,
  });
  addFooter(slide, slideNumber, report.reportDate);
}

function addMetricSlide(
  deck: Presentation,
  report: DashboardReportDefinition,
  slideNumber: number
): void {
  const slide = deck.addSlide();
  addContentHeader(slide, 'मुख्य सूचक तथा Dashboard सारांश', report.filters, slideNumber, report.reportDate);
  const columns = 4;
  const margin = 0.6;
  const gap = 0.18;
  const cardWidth = (SLIDE_WIDTH - margin * 2 - gap * (columns - 1)) / columns;
  const cardHeight = 1.72;
  const top = 1.62;
  const rowGap = 0.34;
  const boxes: LayoutBox[] = [];
  report.metrics.forEach((metric, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = margin + column * (cardWidth + gap);
    const y = top + row * (cardHeight + rowGap);
    const name = `metric-${index}`;
    boxes.push({ name, x, y, w: cardWidth, h: cardHeight });
    slide.addShape('roundRect', {
      x,
      y,
      w: cardWidth,
      h: cardHeight,
      rectRadius: 0.08,
      line: { color: GRID, width: 0.8 },
      fill: { color: index % 2 ? WHITE : PALE },
    });
    slide.addText(metric.label, {
      x: x + 0.18,
      y: y + 0.18,
      w: cardWidth - 0.36,
      h: 0.32,
      fontFace: FONT_FACE,
      fontSize: 9,
      color: MUTED,
      fit: 'shrink',
      margin: 0,
    });
    slide.addText(String(metric.value), {
      x: x + 0.18,
      y: y + 0.58,
      w: cardWidth - 0.36,
      h: 0.55,
      fontFace: FONT_FACE,
      fontSize: 20,
      bold: true,
      color: NAVY,
      fit: 'shrink',
      margin: 0,
    });
    if (metric.hint) {
      slide.addText(metric.hint, {
        x: x + 0.18,
        y: y + 1.22,
        w: cardWidth - 0.36,
        h: 0.32,
        fontFace: FONT_FACE,
        fontSize: 8,
        color: MUTED,
        fit: 'shrink',
        margin: 0,
      });
    }
  });
  assertLayoutBoxes(boxes);

  if (report.insights?.length) {
    const insightText = report.insights.map((item) => `• ${item}`).join('\n');
    slide.addText(insightText, {
      x: 0.72,
      y: 5.85,
      w: 11.9,
      h: 0.82,
      fontFace: FONT_FACE,
      fontSize: 9,
      color: INK,
      fit: 'shrink',
      margin: 0.08,
      breakLine: false,
      valign: 'middle',
    });
  }
}

function addChart(
  slide: Slide,
  options: readonly ReportChartOption[],
  x: number,
  y: number,
  w: number,
  h: number,
  chartType: 'bar' | 'doughnut' = 'bar'
): void {
  slide.addChart(
    chartType,
    [{ name: 'संख्या', labels: options.map((option) => option.label), values: options.map((option) => option.count) }],
    {
      x,
      y,
      w,
      h,
      showTitle: false,
      showLegend: chartType === 'doughnut',
      legendPos: 'b',
      legendFontFace: FONT_FACE,
      legendFontSize: 8,
      chartColors: [BLUE, TEAL, GREEN, RED, AMBER, PURPLE],
      showValue: true,
      dataLabelPosition: chartType === 'bar' ? 'outEnd' : 'bestFit',
      dataLabelColor: INK,
      dataLabelFormatCode: '0',
      catAxisLabelFontFace: FONT_FACE,
      catAxisLabelFontSize: 9,
      catAxisLabelColor: INK,
      catAxisLabelRotate: options.length > 8 ? -25 : 0,
      valAxisLabelFontFace: FONT_FACE,
      valAxisLabelFontSize: 8,
      valAxisLabelColor: MUTED,
      valAxisMinVal: 0,
      valGridLine: { color: GRID, size: 0.5 },
      showSerName: false,
      showPercent: false,
      ...(chartType === 'bar' ? { barDir: 'bar', catAxisLabelPos: 'low' } : {}),
    }
  );
}

function addGeographicSlide(
  deck: Presentation,
  report: DashboardReportDefinition,
  slideNumber: number
): void {
  const slide = deck.addSlide();
  addContentHeader(
    slide,
    report.geographicTitle || 'भौगोलिक विश्लेषण',
    report.filters,
    slideNumber,
    report.reportDate
  );
  const items = [...(report.geographicItems || [])].sort((a, b) => b.count - a.count);
  if (report.mapImage) {
    const mapBox = { x: 0.65, y: 1.55, w: 7.75, h: 5.2 };
    const ratio = report.mapImage.width / report.mapImage.height;
    const targetRatio = mapBox.w / mapBox.h;
    const w = ratio > targetRatio ? mapBox.w : mapBox.h * ratio;
    const h = ratio > targetRatio ? mapBox.w / ratio : mapBox.h;
    const x = mapBox.x + (mapBox.w - w) / 2;
    const y = mapBox.y + (mapBox.h - h) / 2;
    const rightBox = { name: 'geographic-summary', x: 8.72, y: 1.55, w: 4.0, h: 5.2 };
    assertLayoutBoxes([
      { name: 'map', x, y, w, h },
      rightBox,
    ]);
    slide.addImage({ data: report.mapImage.data, x, y, w, h });
    slide.addText('भौगोलिक वितरण', {
      x: rightBox.x,
      y: rightBox.y,
      w: rightBox.w,
      h: 0.34,
      fontFace: FONT_FACE,
      fontSize: 12,
      bold: true,
      color: NAVY,
      margin: 0,
    });
    if (!items.length) {
      slide.addText('चयन गरिएको फिल्टरमा भौगोलिक विवरण उपलब्ध छैन।', {
        x: rightBox.x,
        y: rightBox.y + 0.55,
        w: rightBox.w,
        h: 0.75,
        fontFace: FONT_FACE,
        fontSize: 10,
        color: MUTED,
        fit: 'shrink',
        margin: 0,
      });
    } else {
      const rows = [
        ['जिल्ला / क्षेत्र', 'संख्या', '%'],
        ...items.slice(0, 12).map((item) => [
          item.label,
          String(item.count),
          item.percent === null ? '—' : `${item.percent.toFixed(1)}%`,
        ]),
      ];
      slide.addTable(rows.map((row) => row.map((text) => ({ text }))), {
        x: rightBox.x,
        y: rightBox.y + 0.48,
        w: rightBox.w,
        h: 4.35,
        colW: [2.4, 0.75, 0.85],
        rowH: 0.34,
        fontFace: FONT_FACE,
        fontSize: 8,
        color: INK,
        border: { type: 'solid', color: GRID, pt: 0.4 },
        fill: { color: WHITE },
        margin: 0.05,
        valign: 'middle',
      });
    }
    return;
  }

  if (items.some((item) => item.count > 0)) {
    addChart(slide, items.slice(0, 18), 0.65, 1.58, 12.0, 5.25);
  } else {
    slide.addText('चयन गरिएको फिल्टरमा भौगोलिक तथ्याङ्क उपलब्ध छैन।', {
      x: 0.8,
      y: 2.25,
      w: 11.7,
      h: 0.7,
      fontFace: FONT_FACE,
      fontSize: 14,
      color: MUTED,
      align: 'center',
      margin: 0,
    });
  }
}

function addAnalysisSlide(
  deck: Presentation,
  report: DashboardReportDefinition,
  section: ReportAnalysisSection,
  slideNumber: number
): void {
  const slide = deck.addSlide();
  const denominator = section.denominatorLabel
    ? `${section.denominatorLabel}: ${section.total}`
    : `कुल उत्तर/गणना: ${section.total}`;
  addContentHeader(
    slide,
    section.title,
    `${report.filters} · ${denominator}`,
    slideNumber,
    report.reportDate
  );

  const contentHeight = section.note ? 4.45 : 5.15;
  const chartBox = { name: 'chart', x: 0.58, y: 1.55, w: 7.55, h: contentHeight };
  const tableBox = { name: 'answer-table', x: 8.45, y: 1.55, w: 4.3, h: contentHeight };
  assertLayoutBoxes([
    chartBox,
    tableBox,
    ...(section.note ? [{ name: 'analysis-note', x: 8.48, y: 6.15, w: 4.2, h: 0.46 }] : []),
  ]);
  const hasData = section.options.some((option) => option.count > 0);
  if (hasData) {
    addChart(slide, section.options, chartBox.x, chartBox.y, chartBox.w, chartBox.h);
  } else {
    slide.addText('यस विकल्पमा उपलब्ध तथ्याङ्क छैन।', {
      x: chartBox.x + 0.35,
      y: chartBox.y + 1.9,
      w: chartBox.w - 0.7,
      h: 0.65,
      fontFace: FONT_FACE,
      fontSize: 13,
      bold: true,
      color: MUTED,
      align: 'center',
      margin: 0,
    });
  }
  const rows = [
    ['उत्तर / विकल्प', 'संख्या', '%'],
    ...section.options.map((option) => [
      option.label,
      String(option.count),
      option.percent === null ? '—' : `${option.percent.toFixed(1)}%`,
    ]),
  ];
  slide.addTable(rows.map((row) => row.map((text) => ({ text }))), {
    x: tableBox.x,
    y: tableBox.y,
    w: tableBox.w,
    h: Math.min(contentHeight, Math.max(1.25, 0.42 * rows.length)),
    colW: [2.5, 0.85, 0.95],
    rowH: 0.42,
    fontFace: FONT_FACE,
    fontSize: 8,
    color: INK,
    border: { type: 'solid', color: GRID, pt: 0.45 },
    fill: { color: WHITE },
    margin: 0.06,
    valign: 'middle',
  });
  if (section.note) {
    slide.addText(section.note, {
      x: 8.48,
      y: 6.15,
      w: 4.2,
      h: 0.46,
      fontFace: FONT_FACE,
      fontSize: 7,
      color: MUTED,
      fit: 'shrink',
      margin: 0,
    });
  }
}

function addTableSlides(
  deck: Presentation,
  report: DashboardReportDefinition,
  table: ReportTable,
  slideNumber: number
): number {
  if (!table.rows.length) return slideNumber;
  const columnWidths = table.columnWidths || table.columns.map(() => 12.15 / table.columns.length);
  if (
    columnWidths.length !== table.columns.length ||
    columnWidths.some((width) => width <= 0) ||
    Math.abs(columnWidths.reduce((sum, width) => sum + width, 0) - 12.15) > 0.01
  ) {
    throw new Error(`Invalid column widths for report table: ${table.title}.`);
  }
  const rowsPerSlide = Math.max(1, table.rowsPerSlide || 12);
  for (let start = 0; start < table.rows.length; start += rowsPerSlide) {
    const chunk = table.rows.slice(start, start + rowsPerSlide);
    const slide = deck.addSlide();
    const range = `(${start + 1}–${Math.min(start + chunk.length, table.rows.length)} / ${table.rows.length})`;
    addContentHeader(slide, table.title, `${report.filters} · विवरण ${range}`, slideNumber, report.reportDate);
    const rows = [table.columns, ...chunk];
    slide.addTable(rows.map((row) => row.map((text) => ({ text }))), {
      x: 0.6,
      y: 1.55,
      w: 12.15,
      h: 5.35,
      colW: [...columnWidths],
      rowH: Math.min(0.42, 5.35 / rows.length),
      fontFace: FONT_FACE,
      fontSize: table.columns.length > 5 ? 7 : 8,
      color: INK,
      border: { type: 'solid', color: GRID, pt: 0.4 },
      fill: { color: WHITE },
      margin: 0.05,
      valign: 'middle',
    });
    slideNumber += 1;
  }
  return slideNumber;
}

function addCoverageSlide(
  deck: Presentation,
  report: DashboardReportDefinition,
  coverageResults: readonly OptionCoverageResult[],
  slideNumber: number
): void {
  if (!coverageResults.length) return;
  const slide = deck.addSlide();
  addContentHeader(slide, 'विश्लेषण समेटिएको पुष्टि', report.filters, slideNumber, report.reportDate);
  const rows = [
    ['Dropdown / Selector', 'उपलब्ध Option', 'समेटिएका Section', 'छुटेका'],
    ...coverageResults.map((item) => [
      item.selector,
      String(item.availableCount),
      String(item.generatedCount),
      item.missing.length ? item.missing.join(', ') : '०',
    ]),
  ];
  slide.addTable(rows.map((row) => row.map((text) => ({ text }))), {
    x: 0.8,
    y: 1.7,
    w: 11.7,
    h: 1.35 + coverageResults.length * 0.52,
    colW: [5.0, 2.0, 2.7, 2.0],
    rowH: 0.52,
    fontFace: FONT_FACE,
    fontSize: 10,
    color: INK,
    border: { type: 'solid', color: GRID, pt: 0.6 },
    fill: { color: WHITE },
    margin: 0.08,
    valign: 'middle',
  });
  slide.addText('हरेक उपलब्ध विकल्पका लागि छुट्टै विश्लेषण Section तयार नभए प्रतिवेदन Download हुँदैन।', {
    x: 0.85,
    y: 4.1,
    w: 11.5,
    h: 0.5,
    fontFace: FONT_FACE,
    fontSize: 11,
    bold: true,
    color: GREEN,
    margin: 0,
    fit: 'shrink',
  });
}

export function createDashboardPptx(report: DashboardReportDefinition): {
  deck: Presentation;
  slideCount: number;
  coverage: OptionCoverageResult[];
} {
  const coverage = report.coverage.map((item) =>
    validateOptionCoverage(item.selector, item.availableOptions, item.generatedOptions)
  );
  const sectionKeys = new Set(report.sections.map((section) => section.key));
  const coverageKeys = report.coverage.flatMap((item) => item.generatedOptions.map((option) => option.key));
  if (coverageKeys.some((key) => !sectionKeys.has(key))) {
    throw new Error('Analysis section mapping does not match the reported dropdown coverage.');
  }

  const deck = new PptxGenJS();
  deck.layout = 'LAYOUT_WIDE';
  deck.author = 'राष्ट्रिय सतर्कता केन्द्र';
  deck.subject = report.title;
  deck.title = report.title;
  deck.company = 'राष्ट्रिय सतर्कता केन्द्र';
  let slideNumber = 1;
  addCoverSlide(deck, report, slideNumber);
  slideNumber += 1;
  addMetricSlide(deck, report, slideNumber);
  slideNumber += 1;

  if (report.geographicItems?.length || report.mapImage) {
    addGeographicSlide(deck, report, slideNumber);
    slideNumber += 1;
  }
  report.sections.forEach((section) => {
    addAnalysisSlide(deck, report, section, slideNumber);
    slideNumber += 1;
  });
  for (const table of report.tables || []) {
    slideNumber = addTableSlides(deck, report, table, slideNumber);
  }
  addCoverageSlide(deck, report, coverage, slideNumber);
  if (coverage.length) slideNumber += 1;
  return { deck, slideCount: slideNumber - 1, coverage };
}

export function getReportOptionCoverage(
  coverage: readonly OptionCoverageResult[]
): string {
  return coverage
    .map((item) => `${item.selector} ${item.generatedCount}/${item.availableCount}`)
    .join(' · ');
}

export function getReportFilterSummary(filters: readonly { label: string; value: string }[]): string {
  const selected = filters.filter((filter) => filter.value.trim());
  return selected.length
    ? selected.map((filter) => `${filter.label}: ${filter.value}`).join(' · ')
    : 'सबै उपलब्ध अभिलेख';
}

export function getReportFilename(prefix: string, reportDate: string): string {
  const safeDate = reportDate.replace(/[^\d-]/g, '-').replace(/-+/g, '-');
  return `${prefix}_${safeDate}.pptx`;
}

export function createReportOption(
  key: string,
  label: string,
  count: number,
  total: number
): ReportChartOption {
  return { key, label, count, percent: total > 0 ? (count / total) * 100 : null };
}

export function addReportMapPlaceholderText(): string {
  return 'भौगोलिक नक्सा हाल उपलब्ध नभएकाले नक्साको सट्टा तथ्याङ्क तालिका/चार्ट प्रयोग गरिएको छ।';
}
