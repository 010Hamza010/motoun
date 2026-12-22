import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildCorpus } = require('../src/corpus.js');
const { readerRanges } = require('../src/readers.js');

const names = (sadr, ajuz) => {
  const v = buildCorpus([{ number: 1, bab: 'باب', sadr, ajuz }]).verses[0];
  return readerRanges(v).map((r) => v.halves[r.half].slice(r.s, r.e));
};

test('finds reader names, with attached prefixes and two-word names', () => {
  // Verse 269 of the poem, as colored in the printed edition.
  assert.deepEqual(names('وأظهر راويه هشام لهدمت', 'وفي وجبت خلف ابن ذكوان يفتلا'), ['هشام', 'ابن ذكوان']);
  assert.deepEqual(names('وحمزة عنه ولقنبل', 'كذا أبو عمرو'), ['وحمزة', 'ولقنبل', 'أبو عمرو']);
});

test('skips ambiguous words: خلف («disagreement») and على/علي', () => {
  assert.deepEqual(names('وفي خلف', 'على ما'), []);
  // ابن alone is not a name.
  assert.deepEqual(names('ابن هنا', 'كذا'), []);
});
