export type CssVariableResolver = (name: string) => string | undefined;

export interface PptxColorWithTransparency {
  color: string;
  transparency: number;
}

interface RgbaColor {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

const FALLBACK_COLOR = 'FFFFFF';
const CSS_COLOR_FUNCTIONS = new Set([
  'rgb',
  'rgba',
  'hsl',
  'hsla',
  'oklch',
  'oklab',
  'lab',
  'lch',
  'color',
  'color-mix',
]);
const NAMED_COLORS: Record<string, string> = {
  black: '000000',
  blue: '0000FF',
  gray: '808080',
  green: '008000',
  grey: '808080',
  red: 'FF0000',
  rebeccapurple: '663399',
  white: 'FFFFFF',
};

function logFallback(value: string, reason: string, fallback: string): void {
  console.warn(`[PPTX color] Could not normalize "${value}": ${reason}. Using #${fallback}.`);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseAlpha(value: string | undefined): number {
  if (!value) return 1;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return 1;
  return clamp(value.endsWith('%') ? parsed / 100 : parsed, 0, 1);
}

function splitColorComponents(value: string): { components: string[]; alpha?: string } {
  const slashParts = value.split('/');
  const componentSource = slashParts[0].trim();
  const components = componentSource
    .replace(/,/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const alpha = slashParts[1]?.trim() || (components.length === 4 ? components.pop() : undefined);
  return { components, alpha };
}

function parseRgbChannel(value: string): number | undefined {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return undefined;
  return clamp(value.endsWith('%') ? (parsed / 100) * 255 : parsed, 0, 255);
}

function parseHue(value: string): number | undefined {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return undefined;
  if (value.endsWith('turn')) return parsed * 360;
  if (value.endsWith('rad')) return (parsed * 180) / Math.PI;
  if (value.endsWith('grad')) return parsed * 0.9;
  return parsed;
}

function hslToRgb(hue: number, saturation: number, lightness: number): [number, number, number] {
  const normalizedHue = ((hue % 360) + 360) % 360 / 360;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const segment = normalizedHue * 6;
  const secondary = chroma * (1 - Math.abs((segment % 2) - 1));
  const offset = lightness - chroma / 2;
  const rgb =
    segment < 1 ? [chroma, secondary, 0] :
    segment < 2 ? [secondary, chroma, 0] :
    segment < 3 ? [0, chroma, secondary] :
    segment < 4 ? [0, secondary, chroma] :
    segment < 5 ? [secondary, 0, chroma] :
    [chroma, 0, secondary];
  return rgb.map((channel) => (channel + offset) * 255) as [number, number, number];
}

function linearToSrgb(value: number): number {
  const encoded = value <= 0.0031308
    ? 12.92 * value
    : 1.055 * Math.pow(Math.max(value, 0), 1 / 2.4) - 0.055;
  return clamp(encoded, 0, 1) * 255;
}

function oklabToRgb(lightness: number, a: number, b: number): [number, number, number] {
  const l = Math.pow(lightness + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(lightness - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(lightness - 0.0894841775 * a - 1.291485548 * b, 3);
  return [
    linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function parsePercentageOrNumber(value: string, scale: number): number | undefined {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return undefined;
  return value.endsWith('%') ? (parsed / 100) * scale : parsed;
}

function parseCssColor(value: string): RgbaColor | undefined {
  const color = value.trim().toLowerCase();
  if (color === 'transparent') return { red: 0, green: 0, blue: 0, alpha: 0 };
  if (NAMED_COLORS[color]) {
    return parseCssColor(`#${NAMED_COLORS[color]}`);
  }

  const hexMatch = color.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hexMatch) {
    const digits = hexMatch[1];
    if (digits.length <= 4) {
      const values = [...digits].map((digit) => Number.parseInt(digit + digit, 16));
      return {
        red: values[0],
        green: values[1],
        blue: values[2],
        alpha: values[3] === undefined ? 1 : values[3] / 255,
      };
    }
    return {
      red: Number.parseInt(digits.slice(0, 2), 16),
      green: Number.parseInt(digits.slice(2, 4), 16),
      blue: Number.parseInt(digits.slice(4, 6), 16),
      alpha: digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) / 255 : 1,
    };
  }

  const functionMatch = color.match(/^([a-z-]+)\((.*)\)$/i);
  if (!functionMatch) return undefined;
  const [, functionName, body] = functionMatch;
  const { components, alpha: alphaSource } = splitColorComponents(body);
  const alpha = parseAlpha(alphaSource);

  if (functionName === 'rgb' || functionName === 'rgba') {
    if (components.length !== 3) return undefined;
    const channels = components.map(parseRgbChannel);
    if (channels.some((channel) => channel === undefined)) return undefined;
    return { red: channels[0]!, green: channels[1]!, blue: channels[2]!, alpha };
  }

  if (functionName === 'hsl' || functionName === 'hsla') {
    if (components.length !== 3 || !components[1].endsWith('%') || !components[2].endsWith('%')) {
      return undefined;
    }
    const hue = parseHue(components[0]);
    const saturation = parsePercentageOrNumber(components[1], 1);
    const lightness = parsePercentageOrNumber(components[2], 1);
    if (hue === undefined || saturation === undefined || lightness === undefined) return undefined;
    const [red, green, blue] = hslToRgb(hue, clamp(saturation, 0, 1), clamp(lightness, 0, 1));
    return { red, green, blue, alpha };
  }

  if (functionName === 'oklch' || functionName === 'oklab') {
    if (components.length !== 3) return undefined;
    const lightness = parsePercentageOrNumber(components[0], 1);
    const first = parsePercentageOrNumber(components[1], 0.4);
    const third = functionName === 'oklch' ? parseHue(components[2]) : Number.parseFloat(components[2]);
    if (lightness === undefined || first === undefined || third === undefined || !Number.isFinite(third)) {
      return undefined;
    }
    const [a, b] = functionName === 'oklch'
      ? [first * Math.cos((third * Math.PI) / 180), first * Math.sin((third * Math.PI) / 180)]
      : [first, third];
    const [red, green, blue] = oklabToRgb(clamp(lightness, 0, 1), a, b);
    return { red, green, blue, alpha };
  }

  return undefined;
}

function resolveVariables(
  value: string,
  resolver?: CssVariableResolver,
  seen = new Set<string>()
): string {
  let output = '';
  let cursor = 0;
  while (cursor < value.length) {
    const start = value.indexOf('var(', cursor);
    if (start < 0) {
      output += value.slice(cursor);
      break;
    }
    output += value.slice(cursor, start);
    let depth = 1;
    let end = start + 4;
    while (end < value.length && depth > 0) {
      if (value[end] === '(') depth += 1;
      else if (value[end] === ')') depth -= 1;
      end += 1;
    }
    if (depth !== 0) {
      output += value.slice(start);
      break;
    }
    const expression = value.slice(start + 4, end - 1);
    const commaIndex = expression.indexOf(',');
    const name = (commaIndex < 0 ? expression : expression.slice(0, commaIndex)).trim();
    const fallback = commaIndex < 0 ? undefined : expression.slice(commaIndex + 1).trim();
    const resolved = resolver?.(name)?.trim();
    if (seen.has(name)) {
      output += fallback || 'var(--invalid-cycle)';
    } else if (resolved) {
      const nextSeen = new Set(seen);
      nextSeen.add(name);
      output += resolveVariables(resolved, resolver, nextSeen);
    } else if (fallback) {
      const nextSeen = new Set(seen);
      nextSeen.add(name);
      output += resolveVariables(fallback, resolver, nextSeen);
    } else {
      output += 'var(--unresolved-color)';
    }
    cursor = end;
  }
  return output;
}

function toHex(color: RgbaColor): string {
  return [color.red, color.green, color.blue]
    .map((channel) => Math.round(clamp(channel, 0, 255)).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function toCssRgba(color: RgbaColor): string {
  return `rgba(${Math.round(color.red)}, ${Math.round(color.green)}, ${Math.round(color.blue)}, ${Number(color.alpha.toFixed(4))})`;
}

export function normalizePptxColor(
  colorValue: string,
  resolveCssVariable?: CssVariableResolver,
  fallback = FALLBACK_COLOR
): string {
  return normalizePptxColorWithTransparency(colorValue, resolveCssVariable, fallback).color;
}

export function normalizePptxColorWithTransparency(
  colorValue: string,
  resolveCssVariable?: CssVariableResolver,
  fallback = FALLBACK_COLOR
): PptxColorWithTransparency {
  const resolved = resolveVariables(colorValue, resolveCssVariable);
  const parsed = parseCssColor(resolved);
  if (parsed) {
    return {
      color: toHex(parsed),
      transparency: Math.round((1 - parsed.alpha) * 100),
    };
  }
  logFallback(colorValue, `unsupported or invalid CSS color "${resolved}"`, fallback);
  return { color: fallback.replace(/^#/, '').toUpperCase(), transparency: 0 };
}

export function normalizePptxCssValue(
  cssValue: string,
  resolveCssVariable?: CssVariableResolver
): string {
  const resolved = resolveVariables(cssValue, resolveCssVariable);
  const directColor = parseCssColor(resolved);
  if (directColor) return toCssRgba(directColor);

  let output = '';
  let cursor = 0;
  const functionPattern = /([a-z-]+)\(/ig;
  let match: RegExpExecArray | null;
  while ((match = functionPattern.exec(resolved))) {
    const functionName = match[1].toLowerCase();
    if (!CSS_COLOR_FUNCTIONS.has(functionName)) continue;
    const open = match.index + functionName.length;
    let depth = 1;
    let end = open + 1;
    while (end < resolved.length && depth > 0) {
      if (resolved[end] === '(') depth += 1;
      else if (resolved[end] === ')') depth -= 1;
      end += 1;
    }
    if (depth !== 0) continue;

    output += resolved.slice(cursor, match.index);
    const token = resolved.slice(match.index, end);
    const parsed = parseCssColor(token);
    if (parsed) {
      output += toCssRgba(parsed);
    } else {
      logFallback(token, 'unsupported CSS color function', FALLBACK_COLOR);
      output += 'rgba(255, 255, 255, 1)';
    }
    cursor = end;
    functionPattern.lastIndex = end;
  }
  if (cursor === 0) {
    if (/var\(--unresolved-color\)|var\(--invalid-cycle\)/.test(resolved)) {
      logFallback(cssValue, `unresolved CSS variable in "${resolved}"`, FALLBACK_COLOR);
      return 'rgba(255, 255, 255, 1)';
    }
    return resolved;
  }
  return output + resolved.slice(cursor);
}
