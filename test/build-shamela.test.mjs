import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, serializeJson } from '../scripts/build-data.mjs';
import { MATNS, applyOrderFixes, babsFromHeadings, build, buildVerses, markSlips, parseShamelaMatn, readSource } from '../scripts/build-shamela.mjs';
import { pageParagraphs } from '../scripts/fetch-shamela.mjs';

const read = (f) => readFileSync(path.join(ROOT, f), 'utf8');

test('Shamela page text: paragraphs of the nass block, tags and copy buttons removed', () => {
  const page = '<div class="nass margin-top-10"><p><span class="anchor" id="p7"></span>٥ -<span class="c5"> وَبَعْدُ:</span> فَالإْنْسَانُ ... إِلاَّ بِمَا<a href="#p7" class="btn_tag"><span class="fa"></span></a></p><p>&quot;x&quot;</p></div><p>footer</p>';
  assert.deepEqual(pageParagraphs(page), ['٥ - وَبَعْدُ: فَالإْنْسَانُ ... إِلاَّ بِمَا', '"x"']);
});

const SAMPLE = [
  'بِسْمِ اللهِ الرَّحْمَنِ الرَّحِيْمِ',
  'الكتاب: مَتْنُ',
  'أ (٢)',
  '١ - ا ب ... ج د',
  '٢ - ه و ... ز ح',
  'ب:',
  'فصل (١)',
  '٣ - ط ي ... ك ل',
  'ج',
  '* * *',
  '٤ - م ن ... س ع',
  '٥ - ف ص ... ق ر',
  'تَمَّ بِحَمْدِ اللهِ',
].join('\n');

test('parses verses and headings, skipping front matter and separators', () => {
  const { verses, headings } = parseShamelaMatn(SAMPLE);
  assert.equal(verses.length, 5);
  assert.deepEqual(verses[0], { number: 1, sadr: 'ا ب', ajuz: 'ج د' });
  assert.deepEqual(headings, [
    { name: 'أ', count: 2, at: 1 },
    { name: 'ب', count: null, at: 3 },
    { name: 'فصل', count: 1, at: 3 },
    { name: 'ج', count: null, at: 4 },
  ]);
  assert.throws(() => parseShamelaMatn('بلا رقم ... ولا شيء'), /expected «N - sadr \.\.\. ajuz»/);
});

test('Durrah-style headings: numbered, with a bare trailing count or none', () => {
  const text = ['١ - الْمُقَدِّمَةُ ٢', '١ - ا ب ... ج د', '٢ - ه و ... ز ح', '٤ - هَاءُ الْكِنَايَةِ', '٣ - ط ي ... ك ل', 'تَمَّتْ بِحَمْدِ الله تَعَالَى'].join('\n');
  const { verses, headings } = parseShamelaMatn(text);
  assert.equal(verses.length, 3);
  assert.deepEqual(headings, [{ name: 'الْمُقَدِّمَةُ', count: 2, at: 1 }, { name: 'هَاءُ الْكِنَايَةِ', count: null, at: 3 }]);
  // The closing line is skipped in both spellings, «تَمَّ» and «تَمَّتْ».
  assert.equal(parseShamelaMatn('تَمَّ بِحَمْدِ اللهِ تَعَالَى').headings.length, 0);
});

test('a misprinted verse number is accepted only where a fix says so', () => {
  const parsed = { verses: [{ number: 1, sadr: 'ا', ajuz: 'ب' }, { number: 1, sadr: 'ج', ajuz: 'د' }] };
  const babs = [{ name: 'باب', start: 1, count: 2 }];
  assert.throws(() => buildVerses(parsed, babs, { verses: 2, numberFixes: [] }), /numbering breaks at 2/);
  assert.deepEqual(buildVerses(parsed, babs, { verses: 2, numberFixes: [{ at: 2, printed: 1 }] }).map((v) => v.number), [1, 2]);
});

test('bab ranges come from the printed counts; group titles join their first part', () => {
  const babs = babsFromHeadings(parseShamelaMatn(SAMPLE).headings, 5);
  assert.deepEqual(babs.map((b) => [b.name, b.start, b.count]), [['أ', 1, 2], ['ب: فصل', 3, 1], ['ج', 4, 2]]);
  // A heading placed late in the text still starts where the counts say.
  const late = babsFromHeadings([{ name: 'أ', count: 2, at: 1 }, { name: 'ب', count: 3, at: 4 }], 5);
  assert.deepEqual(late.map((b) => [b.start, b.at]), [[1, 1], [3, 4]]);
  assert.throws(() => babsFromHeadings([{ name: 'أ', count: 2, at: 1 }], 5), /cover 2 verses, expected 5/);
  assert.throws(() => babsFromHeadings([{ name: 'أ', count: 5, at: 1 }, { name: 'خاتمة', count: null, at: 6 }], 5), /«خاتمة» has no verses/);
});

test('order fixes move a heading before another', () => {
  const h = [{ name: 'بَابُ وَقفِ حَمْزَةَ' }, { name: 'بَابُ السَّكْتِ' }];
  const fixes = MATNS.tayyibah.orderFixes;
  assert.deepEqual(applyOrderFixes(h, fixes).map((x) => x.name), ['بَابُ السَّكْتِ', 'بَابُ وَقفِ حَمْزَةَ']);
  assert.throws(() => applyOrderFixes([{ name: 'x' }], fixes), /not found/);
});

test('reports tashkeel slips without changing the text', () => {
  assert.deepEqual(markSlips('وَإنَّ َربَّنا بِهِمْ'), [{ kind: 'mark without letter', word: 'َربَّنا' }]);
  assert.deepEqual(markSlips('الْحَمْدُِ للهِ'), [{ kind: 'two vowel marks', word: 'الْحَمْدُِ' }]);
  assert.deepEqual(markSlips('قَالَ مُحَمَّدٌ'), []);
});

test('tayyibah.json: 1015 verses copied verbatim, babs as in the edition', () => {
  const data = JSON.parse(read('data/tayyibah.json'));
  const { verses } = parseShamelaMatn(readSource('tayyibah'));
  assert.equal(data.length, 1015);
  data.forEach((v, i) => {
    assert.equal(v.number, i + 1);
    assert.equal(v.sadr, verses[i].sadr, `verse ${i + 1} sadr`);
    assert.equal(v.ajuz, verses[i].ajuz, `verse ${i + 1} ajuz`);
  });
  // Opening verses checked against the poem.
  const babOf = (n) => data[n - 1].bab;
  assert.match(babOf(162), /الْمَدِّ وَالْقَصْرِ/); // «إِنْ حَرْفُ مَدٍّ…», heading 5 verses late in Shamela
  assert.match(babOf(161), /هَاءِ الْكِنَايَةِ/);
  assert.match(babOf(235), /السَّكْتِ/); // «وَالسَّكْتُ عَنْ حَمْزةَ…»
  assert.match(babOf(240), /وَقفِ حَمْزَةَ/); // «إِذَا اعْتَمَدْتَ الْوَقْفَ…»
  assert.match(babOf(842), /العَنْكَبُوتِ/); // «وَالنَّشْأَةَ…»
});

test('durrah.json: 241 verses copied verbatim, babs as in the edition', () => {
  const data = JSON.parse(read('data/durrah.json'));
  const { verses } = parseShamelaMatn(readSource('durrah'));
  assert.equal(data.length, 241);
  data.forEach((v, i) => {
    assert.equal(v.number, i + 1);
    assert.equal(v.sadr, verses[i].sadr, `verse ${i + 1} sadr`);
    assert.equal(v.ajuz, verses[i].ajuz, `verse ${i + 1} ajuz`);
  });
  assert.equal(verses[238].number, 238); // printed «٢٣٨» twice; counted as 239
  const babOf = (n) => data[n - 1].bab;
  assert.match(babOf(18), /هَاءُ الْكِنَايَةِ/); // «وَسَكِّنْ يُؤَدِّهْ…»
  assert.match(babOf(122), /التَّوْبَةِ/); // «… سُقَاةَ … عُزَيْرُ»
  assert.match(babOf(213), /الرَّحْمَنِ - عَزَّ وَجَلَّ - إِلَى/); // «الْمُنْشِآتُ»
});

for (const id of Object.keys(MATNS)) {
  test(`generated ${id} files are up to date`, () => {
    const { verses, report } = build(id);
    assert.equal(read(`data/${id}.json`), serializeJson(verses));
    assert.equal(read(`data/${id}-report.md`), report);
    assert.match(read(`data/${id}.js`), new RegExp(`\\(window\\.MATN_DATA = window\\.MATN_DATA \\|\\| \\{\\}\\)\\['${id}'\\] = \\[`));
  });
}
