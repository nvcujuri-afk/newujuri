import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizePptxColor,
  normalizePptxColorWithTransparency,
  normalizePptxCssValue,
} from '../src/utils/pptxColors';

test('normalizes short and long hex colors for PptxGenJS', () => {
  assert.equal(normalizePptxColor('#abc'), 'AABBCC');
  assert.equal(normalizePptxColor('#123456'), '123456');
});

test('converts rgb, rgba, hsl, and hsla while retaining CSS alpha', () => {
  assert.equal(normalizePptxColor('rgb(10, 20, 30)'), '0A141E');
  assert.equal(normalizePptxColor('hsl(120 100% 25%)'), '008000');
  assert.deepEqual(normalizePptxColorWithTransparency('rgba(10, 20, 30, 0.5)'), {
    color: '0A141E',
    transparency: 50,
  });
  assert.equal(normalizePptxCssValue('rgba(10, 20, 30, 0.5)'), 'rgba(10, 20, 30, 0.5)');
  assert.equal(normalizePptxCssValue('hsla(240, 100%, 50%, 25%)'), 'rgba(0, 0, 255, 0.25)');
});

test('converts OKLCH to RGB-compatible hex', () => {
  assert.equal(normalizePptxColor('oklch(0.627955 0.257683 29.234)'), 'FF0000');
});

test('resolves CSS variables and normalizes every gradient color stop', () => {
  const resolver = (name: string) => name === '--brand' ? 'oklch(0.627955 0.257683 29.234)' : undefined;
  assert.equal(normalizePptxColor('var(--brand)', resolver), 'FF0000');
  assert.equal(
    normalizePptxCssValue(
      'linear-gradient(90deg, var(--brand) 0%, rgb(0 0 0 / 20%) 100%)',
      resolver
    ),
    'linear-gradient(90deg, rgba(255, 0, 0, 1) 0%, rgba(0, 0, 0, 0.2) 100%)'
  );
});

test('falls back and logs a diagnostic for unsupported CSS color functions', () => {
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (message?: unknown) => warnings.push(String(message));
  try {
    assert.equal(
      normalizePptxCssValue('linear-gradient(90deg, color(display-p3 1 0 0) 0%, white 100%)'),
      'linear-gradient(90deg, rgba(255, 255, 255, 1) 0%, white 100%)'
    );
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /color\(display-p3 1 0 0\)/);
  } finally {
    console.warn = originalWarn;
  }
});
