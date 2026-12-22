import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, serializeJson } from '../scripts/build-data.mjs';
import { ORDER_FIXES, applyOrderFixes, babsFromHeadings, build, markSlips, parseShamelaMatn, readSource } from '../scripts/build-tayyibah.mjs';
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
  assert.throws(() => parseShamelaMatn('١ - بلا فاصل'), /expected one "\.\.\."/);
});

test('bab ranges come from the printed counts; group titles join their first part', () => {
  const babs = babsFromHeadings(parseShamelaMatn(SAMPLE).headings, 5);
  assert.deepEqual(babs.map((b) => [b.name, b.start, b.count]), [['أ', 1, 2], ['ب: فصل', 3, 1], ['ج', 4, 2]]);
  // A heading placed late in the text still starts where the counts say.
  const late = babsFromHeadings([{ name: 'أ', count: 2, at: 1 }, { name: 'ب', count: 3, at: 4 }], 5);
  assert.deepEqual(late.map((b) => [b.start, b.at]), [[1, 1], [3, 4]]);
  assert.throws(() => babsFromHeadings([{ name: 'أ', count: 2, at: 1 }], 5), /cover 2 verses, expected 5/);
});

test('order fixes move a heading before another', () => {
  const h = [{ name: 'بَابُ وَقفِ حَمْزَةَ' }, { name: 'بَابُ السَّكْتِ' }];
  assert.deepEqual(applyOrderFixes(h, ORDER_FIXES).map((x) => x.name), ['بَابُ السَّكْتِ', 'بَابُ وَقفِ حَمْزَةَ']);
  assert.throws(() => applyOrderFixes([{ name: 'x' }], ORDER_FIXES), /not found/);
});

test('reports tashkeel slips without changing the text', () => {
  assert.deepEqual(markSlips('وَإنَّ َربَّنا بِهِمْ'), [{ kind: 'mark without letter', word: 'َربَّنا' }]);
  assert.deepEqual(markSlips('الْحَمْدُِ للهِ'), [{ kind: 'two vowel marks', word: 'الْحَمْدُِ' }]);
  assert.deepEqual(markSlips('قَالَ مُحَمَّدٌ'), []);
});

test('tayyibah.json: 1015 verses copied verbatim, babs as in the edition', () => {
  const data = JSON.parse(read('data/tayyibah.json'));
  const { verses } = parseShamelaMatn(readSource());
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

test('generated Tayyibah files are up to date', () => {
  const { verses, report } = build();
  assert.equal(read('data/tayyibah.json'), serializeJson(verses));
  assert.equal(read('data/tayyibah-report.md'), report);
  assert.match(read('data/tayyibah.js'), /\(window\.MATN_DATA = window\.MATN_DATA \|\| \{\}\)\['tayyibah'\] = \[/);
});
