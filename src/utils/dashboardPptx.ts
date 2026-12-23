import html2canvas from 'html2canvas';
import PptxGenJS from 'pptxgenjs';
import { normalizePptxColor, normalizePptxCssValue } from './pptxColors';

const SLIDE_WIDTH = 13.333;
const SLIDE_HEIGHT = 7.5;
const FONT_FACE = 'Nirmala UI';
const FONT_OPTIONS = { fontFace: FONT_FACE, lang: 'ne-NP' };
const NAVY = normalizePptxColor('#113863');
const BLUE = normalizePptxColor('#1B5698');
const TEAL = normalizePptxColor('#078A9B');
const RED = normalizePptxColor('#C63842');
const GREEN = normalizePptxColor('#23834A');
const INK = normalizePptxColor('#263445');
const MUTED = normalizePptxColor('#64748B');
const GRID = normalizePptxColor('#D9E1EA');
const PALE = normalizePptxColor('#EAF2FA');
const WHITE = normalizePptxColor('#FFFFFF');
const AMBER = normalizePptxColor('#D98E04');
const PURPLE = normalizePptxColor('#7957A5');
const COVER_MASTER = 'NVC_COVER';
const CONTENT_MASTER = 'NVC_CONTENT';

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

export interface DashboardPptxAssets {
  coverBackgroundData: string;
  contentBackgroundData: string;
  emblemData: string;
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

async function loadBrandImage(path: string): Promise<ImageBitmap> {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Could not load PPTX branding image (${response.status}): ${path}`);
  }
  return createImageBitmap(await response.blob());
}

function renderSlideBackground(image: ImageBitmap, cover: boolean): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create a canvas for the PPTX background.');

  const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
  const sourceWidth = canvas.width / scale;
  const sourceHeight = canvas.height / scale;
  const sourceX = (image.width - sourceWidth) / 2;
  const sourceY = (image.height - sourceHeight) / 2;
  context.drawImage(
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    canvas.width,
    canvas.height
  );

  if (cover) {
    context.fillStyle = 'rgba(17, 56, 99, 0.20)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const coverTint = context.createLinearGradient(0, 0, canvas.width, 0);
    coverTint.addColorStop(0, 'rgba(27, 86, 152, 0.17)');
    coverTint.addColorStop(0.65, 'rgba(27, 86, 152, 0.02)');
    coverTint.addColorStop(1, 'rgba(180, 35, 45, 0.12)');
    context.fillStyle = coverTint;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const lowerShade = context.createLinearGradient(0, 0, 0, canvas.height);
    lowerShade.addColorStop(0, 'rgba(17, 56, 99, 0)');
    lowerShade.addColorStop(1, 'rgba(17, 56, 99, 0.42)');
    context.fillStyle = lowerShade;
    context.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    context.fillStyle = 'rgba(255, 255, 255, 0.90)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const contentTint = context.createLinearGradient(0, 0, canvas.width, 0);
    contentTint.addColorStop(0, 'rgba(234, 242, 250, 0.18)');
    contentTint.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    contentTint.addColorStop(1, 'rgba(252, 235, 236, 0.14)');
    context.fillStyle = contentTint;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas.toDataURL('image/jpeg', 0.88);
}

function renderEmblem(image: ImageBitmap): string {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create a canvas for the PPTX emblem.');
  context.drawImage(image, 0, 0);
  return canvas.toDataURL('image/png');
}

export async function loadDashboardPptxAssets(): Promise<DashboardPptxAssets> {
  const hero = await loadBrandImage('/assets/aistudio/homepage-bg_9d64a438.webp');
  try {
    const emblem = await loadBrandImage('/assets/aistudio/emblem_3f8b5b98.webp');
    try {
      return {
        coverBackgroundData: renderSlideBackground(hero, true),
        contentBackgroundData: renderSlideBackground(hero, false),
        emblemData: renderEmblem(emblem),
      };
    } finally {
      emblem.close();
    }
  } finally {
    hero.close();
  }
}

type Presentation = InstanceType<typeof PptxGenJS>;
type Slide = ReturnType<Presentation['addSlide']>;

function defineReportMasters(deck: Presentation, assets: DashboardPptxAssets): void {
  deck.defineSlideMaster({
    title: COVER_MASTER,
    background: { color: NAVY },
    objects: [
      {
        image: {
          data: assets.coverBackgroundData,
          x: 0,
          y: 0,
          w: SLIDE_WIDTH,
          h: SLIDE_HEIGHT,
          altText: 'National Vigilance Centre hero background',
        },
      },
      {
        rect: {
          x: 0.58,
          y: 0.35,
          w: 0.96,
          h: 0.96,
          line: { color: WHITE, transparency: 100 },
          fill: { color: WHITE },
        },
      },
      {
        image: {
          data: assets.emblemData,
          x: 0.65,
          y: 0.42,
          w: 0.82,
          h: 0.82,
          altText: 'National Vigilance Centre emblem',
        },
      },
    ],
  });
  deck.defineSlideMaster({
    title: CONTENT_MASTER,
    background: { color: WHITE },
    objects: [
      {
        image: {
          data: assets.contentBackgroundData,
          x: 0,
          y: 0,
          w: SLIDE_WIDTH,
          h: SLIDE_HEIGHT,
          altText: 'Soft National Vigilance Centre hero background',
        },
      },
      {
        rect: {
          x: 0.53,
          y: 0.17,
          w: 0.52,
          h: 0.52,
          line: { color: WHITE, transparency: 100 },
          fill: { color: WHITE },
        },
      },
      {
        image: {
          data: assets.emblemData,
          x: 0.57,
          y: 0.21,
          w: 0.44,
          h: 0.44,
          altText: 'National Vigilance Centre emblem',
        },
      },
    ],
  });
}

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
    x: 1.12,
    y: 0.25,
    w: 4.1,
    h: 0.22,
    ...FONT_OPTIONS,
    fontSize: 9,
    color: MUTED,
    margin: 0,
  });
  slide.addText(reportTitle, {
    x: 0.58,
    y: 0.73,
    w: 12.15,
    h: 0.22,
    ...FONT_OPTIONS,
    fontSize: 16,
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
  slide.addText(`राष्ट्रिय सतर्कता केन्द्र · तयार मिति ${reportDate}`, {
    x: 0.6,
    y: 7.18,
    w: 10.6,
    h: 0.16,
    ...FONT_OPTIONS,
    fontSize: 7,
    color: MUTED,
    margin: 0,
  });
  slide.addText(String(slideNumber), {
    x: 11.9,
    y: 7.17,
    w: 0.8,
    h: 0.18,
    ...FONT_OPTIONS,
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
    ...FONT_OPTIONS,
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
  const slide = deck.addSlide(COVER_MASTER);
  slide.addText('राष्ट्रिय सतर्कता केन्द्र', {
    x: 1.72,
    y: 0.55,
    w: 8.8,
    h: 0.3,
    ...FONT_OPTIONS,
    fontSize: 14,
    bold: true,
    color: WHITE,
    margin: 0,
  });
  slide.addShape('rect', {
    x: 0.62,
    y: 1.62,
    w: 12.08,
    h: 4.55,
    line: { color: WHITE, transparency: 82, width: 0.8 },
    fill: { color: NAVY, transparency: 38 },
  });
  slide.addText(report.title, {
    x: 1.02,
    y: 2.15,
    w: 11.25,
    h: 0.76,
    ...FONT_OPTIONS,
    fontSize: 27,
    bold: true,
    color: WHITE,
    fit: 'shrink',
    margin: 0,
    breakLine: false,
  });
  slide.addShape('rect', {
    x: 1.02,
    y: 3.08,
    w: 0.92,
    h: 0.055,
    line: { color: AMBER, transparency: 100 },
    fill: { color: AMBER },
  });
  slide.addText(report.subtitle, {
    x: 1.02,
    y: 3.4,
    w: 10.8,
    h: 0.76,
    ...FONT_OPTIONS,
    fontSize: 18,
    color: WHITE,
    fit: 'shrink',
    margin: 0,
  });
  slide.addShape('rect', {
    x: 1.02,
    y: 4.72,
    w: 11.25,
    h: 0.58,
    line: { color: WHITE, transparency: 100 },
    fill: { color: WHITE, transparency: 8 },
  });
  slide.addText(`प्रतिवेदन मिति: ${report.reportDate}`, {
    x: 1.28,
    y: 4.91,
    w: 6.0,
    h: 0.2,
    ...FONT_OPTIONS,
    fontSize: 9,
    color: INK,
    margin: 0,
  });
  slide.addText(String(slideNumber), {
    x: 11.9,
    y: 6.84,
    w: 0.8,
    h: 0.2,
    ...FONT_OPTIONS,
    fontSize: 8,
    color: WHITE,
    align: 'right',
    margin: 0,
  });
}

function addMetricSlide(
  deck: Presentation,
  report: DashboardReportDefinition,
  slideNumber: number
): void {
  const slide = deck.addSlide(CONTENT_MASTER);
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
      ...FONT_OPTIONS,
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
      ...FONT_OPTIONS,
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
        ...FONT_OPTIONS,
        fontSize: 8,
        color: MUTED,
        fit: 'shrink',
        margin: 0,
      });
    }
  });
  assertLayoutBoxes(boxes);

  const visibleInsights = report.insights?.filter((item) => !item.startsWith('नक्सा'));
  if (visibleInsights?.length) {
    const insightText = visibleInsights.map((item) => `• ${item}`).join('\n');
    slide.addText(insightText, {
      x: 0.72,
      y: 5.85,
      w: 11.9,
      h: 0.82,
      ...FONT_OPTIONS,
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
      lang: 'ne-NP',
      valAxisMinVal: 0,
      valGridLine: { color: GRID, size: 0.5 },
      showSerName: false,
      showPercent: false,
      ...(chartType === 'bar' ? { barDir: 'bar', catAxisLabelPos: 'low' } : {}),
    }
  );
}

function styleReportTableRows(rows: readonly (readonly string[])[]) {
  return rows.map((row, rowIndex) =>
    row.map((text) => ({
      text,
      options: rowIndex === 0
        ? { bold: true, color: WHITE, fill: { color: BLUE } }
        : { color: INK, fill: { color: rowIndex % 2 ? WHITE : PALE } },
    }))
  );
}

function addGeographicSlide(
  deck: Presentation,
  report: DashboardReportDefinition,
  slideNumber: number
): void {
  const slide = deck.addSlide(CONTENT_MASTER);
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
      ...FONT_OPTIONS,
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
        ...FONT_OPTIONS,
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
      slide.addTable(styleReportTableRows(rows), {
        x: rightBox.x,
        y: rightBox.y + 0.48,
        w: rightBox.w,
        h: 4.35,
        colW: [2.4, 0.75, 0.85],
        rowH: 0.34,
        ...FONT_OPTIONS,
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
      ...FONT_OPTIONS,
      fontSize: 14,
      color: MUTED,
      align: 'center',
      margin: 0,
    });
  }
}

function getVisibleSectionNote(note?: string): string | undefined {
  const cleanNote = note?.replace(/\s+/g, ' ').trim();
  if (!cleanNote) return undefined;

  const explainsRespondentOrMultipleAnswerPercent =
    cleanNote.includes('प्रतिशत') &&
    (
      cleanNote.includes('उत्तरदाता') ||
      /बहु[\s-]*उत्तर/.test(cleanNote) ||
      cleanNote.includes('आधार')
    );
  return explainsRespondentOrMultipleAnswerPercent ? undefined : cleanNote;
}

function addAnalysisSlide(
  deck: Presentation,
  report: DashboardReportDefinition,
  section: ReportAnalysisSection,
  slideNumber: number
): void {
  const slide = deck.addSlide(CONTENT_MASTER);
  const note = getVisibleSectionNote(section.note);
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

  const contentHeight = note ? 4.45 : 5.15;
  const chartBox = { name: 'chart', x: 0.58, y: 1.55, w: 7.55, h: contentHeight };
  const tableBox = { name: 'answer-table', x: 8.45, y: 1.55, w: 4.3, h: contentHeight };
  assertLayoutBoxes([
    chartBox,
    tableBox,
    ...(note ? [{ name: 'analysis-note', x: 8.48, y: 6.15, w: 4.2, h: 0.46 }] : []),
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
      ...FONT_OPTIONS,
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
  slide.addTable(styleReportTableRows(rows), {
    x: tableBox.x,
    y: tableBox.y,
    w: tableBox.w,
    h: Math.min(contentHeight, Math.max(1.25, 0.42 * rows.length)),
    colW: [2.5, 0.85, 0.95],
    rowH: 0.42,
    ...FONT_OPTIONS,
    fontSize: 8,
    color: INK,
    border: { type: 'solid', color: GRID, pt: 0.45 },
    fill: { color: WHITE },
    margin: 0.06,
    valign: 'middle',
  });
  if (note) {
    slide.addText(note, {
      x: 8.48,
      y: 6.15,
      w: 4.2,
      h: 0.46,
      ...FONT_OPTIONS,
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
    const slide = deck.addSlide(CONTENT_MASTER);
    const range = `(${start + 1}–${Math.min(start + chunk.length, table.rows.length)} / ${table.rows.length})`;
    addContentHeader(slide, table.title, `${report.filters} · विवरण ${range}`, slideNumber, report.reportDate);
    const rows = [table.columns, ...chunk];
    slide.addTable(styleReportTableRows(rows), {
      x: 0.6,
      y: 1.55,
      w: 12.15,
      h: 5.35,
      colW: [...columnWidths],
      rowH: Math.min(0.42, 5.35 / rows.length),
      ...FONT_OPTIONS,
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

function addThankYouSlide(deck: Presentation): void {
  const slide = deck.addSlide(CONTENT_MASTER);
  slide.addText('धन्यवाद!', {
    x: 0,
    y: 0,
    w: SLIDE_WIDTH,
    h: SLIDE_HEIGHT,
    ...FONT_OPTIONS,
    fontSize: 40,
    bold: true,
    color: NAVY,
    align: 'center',
    valign: 'middle',
    fit: 'shrink',
    margin: 0,
  });
}

export function createDashboardPptx(
  report: DashboardReportDefinition,
  assets: DashboardPptxAssets
): {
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
  deck.theme = { headFontFace: FONT_FACE, bodyFontFace: FONT_FACE };
  defineReportMasters(deck, assets);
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
  addThankYouSlide(deck);
  slideNumber += 1;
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
