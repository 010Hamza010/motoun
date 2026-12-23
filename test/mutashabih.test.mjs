import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildCorpus } = require('../src/corpus.js');
const { concordance, buildIndex, similarVerses, crossPairs } = require('../src/mutashabih.js');

const verse = (number, sadr, ajuz) => ({ number, bab: 'باب', sadr, ajuz });

test('concordance lists each occurrence with context, sorted by the following words', () => {
  const corpus = buildCorpus([
    verse(1, 'وقف حمزة على الهمز', 'وسهل ثم وصل'),
    verse(2, 'وفي الوقف نقل', 'وقف على الساكن'),
    verse(3, 'ولا وقف', 'إلا بروم'),
  ]);
  const res = concordance(corpus, 'وقف', { context: 2 });
  // «الوقف» matches through the ال prefix.
  assert.deepEqual(res.rows.map((r) => r.word.text), ['وقف', 'وقف', 'وقف', 'الوقف']);
  assert.deepEqual(res.rows.map((r) => r.after.map((w) => w.text).join(' ')), ['إلا بروم', 'حمزة على', 'على الساكن', 'نقل وقف']);
  assert.deepEqual(res.rows.map((r) => r.before.map((w) => w.text).join(' ')), ['ولا', '', 'الوقف نقل', 'وفي']);
  assert.deepEqual(res.groups.map((g) => [g.label, g.rows.length]), [['إلا', 1], ['حمزة', 1], ['على', 1], ['نقل', 1]]);
  // Context runs on into the other half-verse.
  assert.deepEqual(res.rows[3].after.map((w) => w.half), [0, 1]);
});

test('concordance can sort by the preceding words and by verse order', () => {
  const corpus = buildCorpus([
    verse(1, 'ثم وصل هنا', 'وقل وصل'),
    verse(2, 'وصل في البيت', 'ثم وصل'),
  ]);
  const before = concordance(corpus, 'وصل', { sort: 'before', context: 1 });
  assert.deepEqual(before.groups.map((g) => [g.label, g.rows.map((r) => r.verse)]), [[null, [1]], ['ثم', [0, 1]], ['وقل', [0]]]);
  const order = concordance(corpus, 'وصل', { sort: 'order' });
  assert.deepEqual(order.rows.map((r) => [r.verse, r.at]), [[0, 1], [0, 4], [1, 0], [1, 4]]);
  assert.equal(order.groups.length, 1);
});

test('concordance validates the query', () => {
  const corpus = buildCorpus([verse(1, 'أ ب', 'ج د')]);
  assert.equal(concordance(corpus, 'أ ب').error, 'oneWord');
  assert.deepEqual(concordance(corpus, '').rows, []);
});

test('similar verses share two or more consecutive words; longest and rarest first', () => {
  const corpus = buildCorpus([
    verse(1, 'وقل حسن الظن', 'بالله أبدا'),
    verse(2, 'فيا حسن الظن', 'بالله منزلا'), // shares «حسن الظن بالله», across the halves
    verse(3, 'لهم حسن الظن', 'في كل حالة'), // shares «حسن الظن»
    verse(4, 'ولا تنس', 'ذكر ربك'), // shares nothing
    verse(5, 'وقل حسن', 'ذكره'), // shares «وقل حسن»
  ]);
  const index = buildIndex(corpus);
  const sims = similarVerses(corpus, index, 0);
  assert.deepEqual(sims.map((s) => [s.verse, s.maxLen]), [[1, 3], [4, 2], [2, 2]]);
  // Only the maximal run is reported, not its sub-runs.
  assert.deepEqual(sims[0].runs, [{ i: 1, j: 1, len: 3 }]);
});

test('similar verses never include the verse itself', () => {
  const corpus = buildCorpus([verse(1, 'ثم من ثم من', 'كذا'), verse(2, 'لا شيء', 'هنا')]);
  assert.deepEqual(similarVerses(corpus, buildIndex(corpus), 0), []);
});

test('similar verses can come from another matn, where the same index is not the same verse', () => {
  const a = buildCorpus([verse(1, 'وسكن يؤده', 'مع نوله'), verse(2, 'لا شيء', 'هنا')]);
  const b = buildCorpus([verse(1, 'وسكن يؤده', 'مع نوله'), verse(2, 'وفي يؤده مع', 'كذا')]);
  const sims = similarVerses(a, buildIndex(b), 0, b);
  // Verse 1 of b matches although it has a's verse index 0.
  assert.deepEqual(sims.map((s) => [s.verse, s.maxLen]), [[0, 4], [1, 2]]);
  assert.deepEqual(sims[1].runs, [{ i: 1, j: 1, len: 2 }]);
});

test('cross pairs list every verse pair of two moton sharing wording, best first', () => {
  const a = buildCorpus([verse(1, 'قل الحمد لله', 'الذي وحده علا'), verse(2, 'وصل ضم', 'ميم الجمع'), verse(3, 'لا شيء', 'هنا')]);
  const b = buildCorpus([verse(1, 'وصل ضم', 'ميم الجمع أصل'), verse(2, 'أن الحمد لله', 'الذي وحده')]);
  const pairs = crossPairs(a, b, buildIndex(b));
  assert.deepEqual(pairs.map((p) => [p.a, p.b, p.maxLen]), [[0, 1, 4], [1, 0, 4]]);
  assert.deepEqual(crossPairs(a, buildCorpus([verse(1, 'غير', 'ذلك')]), buildIndex(buildCorpus([verse(1, 'غير', 'ذلك')]))), []);
});
