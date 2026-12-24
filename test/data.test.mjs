// Checks the generated data against the pinned sources.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { ROOT, EXPECTED_VERSES, build, parseMatnTxt, parseShatibiyaJs, readSource } from '../scripts/build-data.mjs';

const require = createRequire(import.meta.url);
const { buildCorpus } = require('../src/corpus.js');
const read = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const data = JSON.parse(read('data/shatibiyyah.json'));

test(`shatibiyyah.json has ${EXPECTED_VERSES} numbered verses with the expected fields`, () => {
  assert.equal(data.length, EXPECTED_VERSES);
  data.forEach((v, i) => {
    assert.deepEqual(Object.keys(v), ['number', 'bab', 'sadr', 'ajuz']);
    assert.equal(v.number, i + 1);
    for (const k of ['bab', 'sadr', 'ajuz']) assert.ok(typeof v[k] === 'string' && v[k].length > 0, `verse ${i + 1} ${k}`);
  });
});

test('every bab starts where both GitHub copies start it (plus the خاتمة)', () => {
  const babs = buildCorpus(data).babs;
  for (const src of [parseMatnTxt(readSource('primary')), parseShatibiyaJs(readSource('crossCheck'))]) {
    assert.deepEqual(babs.map((b) => b.start).filter((s) => s !== 1159), src.babs.map((b) => b.start));
  }
  assert.equal(data[1159].bab, 'الخاتمة'); // «وَقَدْ وَفقَ اللهُ الكَرِيمُ بِمَنِّهِ…»
});

test('diff-report.md is up to date with the build script', () => {
  assert.equal(read('data/diff-report.md'), build().report);
  const js = read('data/shatibiyyah.js');
  const json = js.slice(js.indexOf('[\n'), js.lastIndexOf(']') + 1);
  assert.deepEqual(JSON.parse(json), data);
});

test('the registry entry matches the data file', () => {
  const ctx = {};
  ctx.window = ctx;
  vm.runInNewContext(read('data/moton.js'), ctx);
  const ids = ctx.MOTON.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length, 'unique ids');
  for (const m of ctx.MOTON.filter((x) => x.status === 'ready')) {
    vm.runInNewContext(read(m.data), ctx);
    const verses = ctx.MATN_DATA[m.id];
    assert.equal(verses.length, m.verses, `${m.id} verses`);
    assert.equal(buildCorpus(verses).babs.length, m.babs, `${m.id} babs`);
  }
});
