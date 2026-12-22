import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildVerses, compareVerse, diffRuns, parseCrossCheck, parsePrimary } from '../scripts/build-data.mjs';

const cats = (p, c) => compareVerse(p, c).map((d) => [d.cat, d.a, d.b]);

test('tashkeel, alef forms and ى/ي alone are not differences', () => {
  assert.deepEqual(cats(
    { sadr: 'بدأت ببسم الله في النظم أولا', ajuz: 'تبارك رحمانا رحيما وموئلا' },
    { sadr: 'بَدَأْتُ بِبِسْمِ ٱللَّهِ فِى ٱلنَّظْمِ أَوَّلَا', ajuz: 'تَبَارَكَ رَحْمَانًا رَحِيمًا وَمَوْئِلَا' },
  ), []);
});

test('categorizes spelling differences', () => {
  assert.deepEqual(cats({ sadr: 'هو المرتضى أمه', ajuz: 'من التاج والحلا' }, { sadr: 'هو المرتضى أمة', ajuz: 'من التاج والحلى' }), [
    ['taMarbuta', 'أمه', 'أمة'],
    ['rhymeAlif', 'والحلا', 'والحلى'],
  ]);
  assert.deepEqual(cats({ sadr: 'وبدؤهمو بها', ajuz: 'إسرائيل' }, { sadr: 'وبدؤهم بها', ajuz: 'إسراءيل' }), [
    ['silah', 'وبدؤهمو', 'وبدؤهم'],
    ['hamza', 'إسرائيل', 'إسراءيل'],
  ]);
  assert.deepEqual(cats({ sadr: 'ومالي سما', ajuz: 'كذا' }, { sadr: 'وما لي سما', ajuz: 'كذا' }), [['spacing', 'ومالي', 'وما لي']]);
});

test('final ا/ى inside a half-verse is reported as different words', () => {
  // إلا / إلى must never be passed off as spelling.
  assert.deepEqual(cats({ sadr: 'إلا هنا', ajuz: 'كذا' }, { sadr: 'إلى هنا', ajuz: 'كذا' }), [['wording', 'إلا', 'إلى']]);
});

test('reports different words and words moved to the other half-verse', () => {
  assert.deepEqual(cats({ sadr: 'بما يعملون', ajuz: 'كذا' }, { sadr: 'بما تعملون', ajuz: 'كذا' }), [['wording', 'يعملون', 'تعملون']]);
  assert.deepEqual(cats(
    { sadr: 'وقد قيل كن كالكلب يقصيه', ajuz: 'أهله وما يأتلي' },
    { sadr: 'وقد قيل كن كالكلب يقصيه أهله', ajuz: 'وما يأتلي' },
  ), [['boundary', 'وقد قيل كن كالكلب يقصيه', 'وقد قيل كن كالكلب يقصيه أهله']]);
});

test('diffRuns returns changed index ranges', () => {
  assert.deepEqual(diffRuns(['a', 'b', 'c'], ['a', 'x', 'c', 'd']).runs, [
    { a: [1, 2], b: [1, 2] },
    { a: [3, 3], b: [3, 4] },
  ]);
});

test('parses both source formats', () => {
  const primary = parsePrimary('/* c */\nwindow.SHATB={"v":[["أ ب","ج د"]],"h":[[0,"باب"]],"rz":[]};\n');
  assert.deepEqual(primary, { verses: [{ sadr: 'أ ب', ajuz: 'ج د' }], babs: [{ start: 0, name: 'باب' }] });
  const cross = parseCrossCheck('# باب\nأ ب * ج د\n\n# آخر\nه و * ز\n');
  assert.deepEqual(cross.babs, [{ start: 0, name: 'باب' }, { start: 1, name: 'آخر' }]);
  assert.deepEqual(cross.verses[1], { sadr: 'ه و', ajuz: 'ز' });
  assert.throws(() => parseCrossCheck('أ ب ج\n'), /exactly one "\*"/);
});

test('buildVerses rejects a wrong verse count instead of padding or trimming', () => {
  assert.throws(() => buildVerses({ verses: [{ sadr: 'أ', ajuz: 'ب' }], babs: [{ start: 0, name: 'باب' }] }), /expected 1173/);
});
