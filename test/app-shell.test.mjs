// Static checks for the browser app: offline cache coverage and syntax.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT } from '../scripts/build-data.mjs';

const read = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const swAssets = () => JSON.parse(read('sw.js').match(/const ASSETS = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'));

test('the service worker caches every file the page and stylesheet load', () => {
  const html = read('index.html');
  const refs = [
    ...[...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map((m) => m[1]),
    ...[...read('styles.css').matchAll(/url\("(?!data:)([^"]+)"\)/g)].map((m) => m[1]),
  ];
  assert.ok(refs.length >= 10, 'expected script, link and stylesheet references');
  const assets = swAssets();
  for (const ref of refs) assert.ok(assets.includes(ref), `${ref} missing from sw.js ASSETS`);
  for (const a of assets) if (a !== './') assert.ok(existsSync(path.join(ROOT, a)), `${a} does not exist`);
});

test('the manifest is valid and its icon exists', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.dir, 'rtl');
  for (const icon of manifest.icons) assert.ok(existsSync(path.join(ROOT, icon.src)));
});

test('browser scripts parse', () => {
  for (const f of ['src/app.js', 'sw.js', 'data/moton.js']) assert.doesNotThrow(() => new vm.Script(read(f), { filename: f }));
});

test('every ready matn has its data file cached for offline use', () => {
  const ctx = {};
  ctx.window = ctx;
  vm.runInNewContext(read('data/moton.js'), ctx);
  const ready = ctx.MOTON.filter((m) => m.status === 'ready');
  assert.ok(ready.length >= 1);
  for (const m of ready) {
    assert.ok(swAssets().includes(m.data), `${m.data} missing from sw.js ASSETS`);
    if (m.sharh) assert.ok(swAssets().includes(m.sharh.data), `${m.sharh.data} missing from sw.js ASSETS`);
  }
});
