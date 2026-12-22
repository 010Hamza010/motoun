import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { normalize, tokenize, subRange } = require('../src/normalize.js');

test('strips tashkeel, dagger alef and tatweel', () => {
  assert.equal(normalize('بَدَأْتُ بِبِسْمِ'), 'بدات ببسم');
  assert.equal(normalize('الرَّحْمٰنُ'), 'الرحمن');
  assert.equal(normalize('الـلـه'), 'الله');
});

test('unifies alef forms and alef maqsura', () => {
  assert.equal(normalize('أإآٱا'), 'ااااا');
  assert.equal(normalize('فِى عَلَى'), 'في علي');
});

test('treats ة as ه unless taMarbuta is off', () => {
  assert.equal(normalize('صحبة'), 'صحبه');
  assert.equal(normalize('صحبة', { taMarbuta: false }), 'صحبة');
});

test('tokenize splits on spaces and punctuation and maps to original text', () => {
  const text = 'قَالَ «نَعَمْ»، ثُمَّ';
  const tokens = tokenize(text);
  assert.deepEqual(tokens.map((t) => t.n), ['قال', 'نعم', 'ثم']);
  // Ranges include the word's trailing marks but no punctuation.
  assert.deepEqual(tokens.map((t) => text.slice(t.s, t.e)), ['قَالَ', 'نَعَمْ', 'ثُمَّ']);
});

test('subRange maps part of a vocalized word back to the original', () => {
  const text = 'وَالْحَمْدُ';
  const [t] = tokenize(text);
  const k = t.n.indexOf('حمد');
  const r = subRange(text, t, k, k + 3);
  assert.equal(text.slice(r.s, r.e), 'حَمْدُ');
});

test('tokenize returns nothing for empty or non-word input', () => {
  assert.deepEqual(tokenize(''), []);
  assert.deepEqual(tokenize(' * « » '), []);
});

test('Quranic ءا matches آ, so القرءان and القرآن find each other', () => {
  assert.equal(normalize('الْقُرْءَانُ'), 'القران');
  assert.equal(normalize('القرآن'), 'القران');
  assert.equal(normalize('ءَاتِ'), 'ات');
  // A hamza not followed by alef is kept.
  assert.equal(normalize('شَيْءٌ'), 'شيء');
});

test('tokenize keeps the hamza of ءا inside the original word range', () => {
  const text = 'ٱلْقُرْءَانُ';
  const [t] = tokenize(text);
  assert.equal(text.slice(t.s, t.e), text);
});
