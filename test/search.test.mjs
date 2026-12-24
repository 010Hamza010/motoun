import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildCorpus } = require('../src/corpus.js');
const { search, segments, wordMatcher } = require('../src/search.js');

const corpus = buildCorpus([
  { number: 1, bab: 'الأول', sadr: 'بدأت ببسم الله في النظم أولا', ajuz: 'تبارك رحمانا رحيما وموئلا' },
  { number: 2, bab: 'الأول', sadr: 'وَثَنَّيْتُ صَلَّى اللَّهُ رَبِّي', ajuz: 'وثلثت أن الحمد لله دائما' },
  { number: 3, bab: 'الثاني', sadr: 'فحبل الله فينا كتابه', ajuz: 'للناس والكتاب بالكتاب' },
  { number: 4, bab: 'الثاني', sadr: 'وفي الليل لليل صحبة', ajuz: 'صحبه اللهم الله الله' },
]);

// Matched text per verse number, for compact assertions.
function hits(opts) {
  const res = search(corpus, opts);
  return Object.fromEntries(res.results.map((r) => {
    const v = corpus.verses[r.verse];
    return [v.number, r.ranges.map((g) => v.halves[g.half].slice(g.s, g.e))];
  }));
}

test('exact word matches attached prefixes, including ل + ال written لل', () => {
  assert.deepEqual(hits({ q: 'الله', mode: 'word' }), {
    1: ['الله'],
    2: ['اللَّهُ', 'لله'],
    3: ['الله'],
    4: ['الله', 'الله'],
  });
  assert.deepEqual(hits({ q: 'الناس', mode: 'word' }), { 3: ['للناس'] });
  assert.deepEqual(hits({ q: 'الليل', mode: 'word' }), { 4: ['الليل', 'لليل'] });
});

test('a word without ال also matches it with ال and other prefixes', () => {
  assert.deepEqual(hits({ q: 'كتاب', mode: 'word' }), { 3: ['والكتاب', 'بالكتاب'] });
  assert.deepEqual(hits({ q: 'بسم', mode: 'word' }), { 1: ['ببسم'] });
});

test('prefix matching can be turned off', () => {
  assert.deepEqual(hits({ q: 'الله', mode: 'word', prefixes: false }), {
    1: ['الله'],
    2: ['اللَّهُ'],
    3: ['الله'],
    4: ['الله', 'الله'],
  });
});

test('exact word does not match longer words', () => {
  assert.equal(wordMatcher('الله', true)('اللهم'), false);
  assert.equal(wordMatcher('كتاب', true)('كتابه'), false);
});

test('query tashkeel is ignored and ة matches ه', () => {
  assert.deepEqual(hits({ q: 'اللَّه', mode: 'word', prefixes: false }), hits({ q: 'الله', mode: 'word', prefixes: false }));
  assert.deepEqual(hits({ q: 'صحبة', mode: 'word' }), { 4: ['صحبة', 'صحبه'] });
});

test('part of word highlights only the matching letters', () => {
  assert.deepEqual(hits({ q: 'حمد', mode: 'part' }), { 2: ['حمد'] });
  // A letter's own marks (here the shadda and fatha on ن) stay with it.
  assert.deepEqual(hits({ q: 'ثن', mode: 'part' }), { 2: ['ثَنَّ'] });
});

test('phrase matches consecutive words as one highlighted span', () => {
  assert.deepEqual(hits({ q: 'حبل الله', mode: 'phrase' }), { 3: ['فحبل الله'] });
  assert.deepEqual(hits({ q: 'الله في', mode: 'phrase' }), { 1: ['الله في'] });
  assert.deepEqual(hits({ q: 'في الله', mode: 'phrase' }), {});
});

test('phrase can cross from sadr to ajuz', () => {
  assert.deepEqual(hits({ q: 'كتابه للناس', mode: 'phrase' }), { 3: ['كتابه', 'للناس'] });
});

test('two words must both appear in the verse, as different words', () => {
  assert.deepEqual(hits({ q: 'الله الحمد', mode: 'two' }), { 2: ['اللَّهُ', 'الحمد', 'لله'] });
  assert.deepEqual(hits({ q: 'الله الله', mode: 'two' }), { 2: ['اللَّهُ', 'لله'], 4: ['الله', 'الله'] });
});

test('counts occurrences and verses', () => {
  const res = search(corpus, { q: 'الله', mode: 'word' });
  assert.equal(res.total, 6);
  assert.equal(res.results.length, 4);
  assert.equal(search(corpus, { q: 'الله الله', mode: 'two' }).total, 2);
});

test('filters by bab', () => {
  assert.equal(corpus.babs.length, 2);
  assert.deepEqual(Object.keys(hits({ q: 'الله', mode: 'word', bab: 1 })), ['3', '4']);
  assert.deepEqual(Object.keys(hits({ q: 'الله', mode: 'word', bab: -1 })), ['1', '2', '3', '4']);
});

test('reports query errors per mode', () => {
  assert.equal(search(corpus, { q: 'الله في', mode: 'word' }).error, 'oneWord');
  assert.equal(search(corpus, { q: 'الله في', mode: 'part' }).error, 'oneWord');
  assert.equal(search(corpus, { q: 'الله', mode: 'two' }).error, 'twoWords');
  assert.deepEqual(search(corpus, { q: '  ', mode: 'word' }), { results: [], total: 0, mode: 'word', fallback: null, error: null });
});

test('auto: a whole word, else part of a word; a phrase, else two words in a verse', () => {
  const auto = (q) => {
    const r = search(corpus, { q, mode: 'auto' });
    return [r.mode, r.fallback, r.results.length, r.error];
  };
  assert.deepEqual(auto('الله'), ['word', null, 4, null]);
  assert.deepEqual(auto('ثن'), ['part', 'word', 1, null]); // only inside «وَثَنَّيْتُ»
  assert.deepEqual(auto('حبل الله'), ['phrase', null, 1, null]);
  assert.deepEqual(auto('الله الحمد'), ['two', 'phrase', 1, null]);
  assert.deepEqual(auto('في الله كتابه'), ['phrase', null, 0, null]); // no fallback for three words
  assert.deepEqual(auto('زززز'), ['part', 'word', 0, null]);
  assert.deepEqual(auto(''), ['word', null, 0, null]);
});

test('segments merges overlapping ranges and combines layers', () => {
  assert.deepEqual(segments('abcdef', [{ cls: 'hl', ranges: [{ s: 3, e: 5 }, { s: 0, e: 1 }, { s: 4, e: 6 }] }]), [
    { text: 'a', cls: ['hl'] },
    { text: 'bc', cls: [] },
    { text: 'def', cls: ['hl'] },
  ]);
  assert.deepEqual(segments('abcd', [{ cls: 'hl', ranges: [{ s: 0, e: 2 }] }, { cls: 'qari', ranges: [{ s: 1, e: 4 }] }]), [
    { text: 'a', cls: ['hl'] },
    { text: 'b', cls: ['hl', 'qari'] },
    { text: 'cd', cls: ['qari'] },
  ]);
  assert.deepEqual(segments('abc', []), [{ text: 'abc', cls: [] }]);
});
