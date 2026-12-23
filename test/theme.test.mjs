// Theme checks: both themes keep readable contrast for every text/background
// pair the UI uses, and the two copies of the dark palette stay identical.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../scripts/build-data.mjs';

const css = readFileSync(path.join(ROOT, 'styles.css'), 'utf8');

function vars(selector) {
  const at = css.indexOf(selector + ' {');
  assert.ok(at >= 0, `${selector} block not found`);
  const body = css.slice(at, css.indexOf('}', at));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const light = vars(':root');
const dark = vars(':root[data-theme="dark"]');
const systemDark = vars('  :root:not([data-theme="light"])');

function luminance(hex) {
  const [r, g, b] = hex.match(/[0-9a-f]{2}/gi).map((h) => {
    const c = parseInt(h, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [text, background] pairs as used in styles.css; WCAG AA for normal text.
const PAIRS = [
  ['ink', 'paper'], ['ink', 'sheet'], ['ink', 'chip'],
  ['ink-2', 'paper'], ['ink-2', 'sheet'], ['ink-2', 'chip'],
  ['crimson', 'paper'], ['crimson', 'sheet'], ['crimson', 'crimson-soft'],
  ['hl-ink', 'hl'],
  ['ramz', 'paper'], ['ramz', 'sheet'], ['ramz', 'hl'], // رموز, also inside a search match
  ['sheet', 'crimson'], // primary button
  ['paper', 'ink'], // toast
];

for (const [name, theme] of [['light', light], ['dark', dark]]) {
  test(`${name} theme: text contrast is at least 4.5:1`, () => {
    for (const [fg, bg] of PAIRS) {
      const ratio = contrast(theme[fg], theme[bg]);
      assert.ok(ratio >= 4.5, `${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
    }
  });
}

test('system dark and manual dark use the same palette', () => {
  assert.deepEqual(systemDark, dark);
});

test('select boxes and their open lists take theme colors', () => {
  assert.match(css, /select option,\s*select optgroup \{ background-color: var\(--sheet\); color: var\(--ink\); \}/);
  assert.doesNotMatch(css, /select \{[^}]*background: none/);
});

test('form fields use at least 16px text, so iOS does not zoom in on focus', () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) => /(^|[\s,>])(input|select)\b/.test(sel));
  assert.ok(rules.length > 0);
  for (const [, sel, body] of rules) {
    for (const [, size] of body.matchAll(/font(?:-size)?:[^;]*?([\d.]+)rem/g)) {
      assert.ok(Number(size) >= 1, `${sel.trim()}: ${size}rem`);
    }
  }
});

test('layout guards against content wider than a phone screen', () => {
  const rule = (sel) => css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}'))?.[1] ?? '';
  assert.match(rule('body'), /overflow-x: clip/);
  assert.match(rule('.toolbar'), /grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(rule('.field input'), /width: 100%/);
  assert.match(rule('.select-chip select'), /width: 100%/);
  assert.match(rule('.pager .btn > span'), /grid-template-columns: minmax\(0, 1fr\)/);
});

test('stacking: every pinned element has a z-index from the ordered scale', () => {
  const z = Object.fromEntries(Object.entries(light).filter(([k]) => k.startsWith('z-')).map(([k, v]) => [k, Number(v)]));
  assert.ok(z['z-content'] < z['z-bar'] && z['z-bar'] < z['z-toolbar'] && z['z-toolbar'] < z['z-nav'], JSON.stringify(z));
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => [sel.trim().split('\n').pop().trim(), body]);
  const stacked = new Set(rules.filter(([, body]) => /z-index:/.test(body)).map(([sel]) => sel));
  for (const [sel, body] of rules) {
    const zi = body.match(/z-index:\s*([^;]+);/);
    if (zi) assert.match(zi[1], /var\(--z-/, `${sel}: use the z-index scale, not ${zi[1]}`);
    // Sticky/fixed bars must say where they stack (here or in another rule for
    // the same selector), or scrolling content can cover them.
    if (/position:\s*(sticky|fixed)/.test(body)) assert.ok(stacked.has(sel), `${sel}: pinned without a z-index`);
  }
});
