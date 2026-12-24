import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../scripts/build-data.mjs';
import { PICTURE, build, findQuoted, joinRamz, overlap, parseSharh, quoteScore } from '../scripts/build-sharh.mjs';

const SAMPLE = [
  'مقدمة الكتاب، لا تتبع بيتًا.',
  '١ - ا ب ج ... د ه و',
  'اللغة: شرح يمتد على',
  'سطرين ثم ينتهي.',
  'والمعنى: فقرة ثانية.',
  '[٢ باب ثان [٢ - ٣]]',
  'قال الناظم رحمه الله تعالى:',
  '٢ - ز ح ط ... ي ك ل',
  '٣ - م ن س ... ....',
  'شرح الصدر.',
  '[تصوير]',
  '٣ - ........ ... ع ف ص',
  'شرح العجز.',
].join('\n');

test('commentary lines attach to the verse quoted before them', () => {
  const { notes, quoted, skipped } = parseSharh(SAMPLE, 3, 'number');
  // Lines rejoin until a sentence ends; the introduction is not attached.
  assert.deepEqual(notes[0], ['اللغة: شرح يمتد على سطرين ثم ينتهي.', 'والمعنى: فقرة ثانية.']);
  // Verse 2 is explained with verse 3 (no commentary of its own).
  assert.deepEqual(notes[1], []);
  // A verse explained in two parts collects both.
  assert.deepEqual(notes[2], ['شرح الصدر.', PICTURE, 'شرح العجز.']);
  assert.equal(quoted[2].length, 2);
  assert.deepEqual(skipped, { bab: 1, leadIn: 1 });
});

test('verse numbers must stay in order and in range', () => {
  assert.throws(() => parseSharh('٢ - ا ... ب\n١ - ج ... د', 3), /verse 1 after 2/);
  assert.throws(() => parseSharh('٤ - ا ... ب', 3), /out of range/);
});

test('overlap: share of our verse words found in the quotation', () => {
  assert.equal(overlap('بَدَأْتُ بِبِسْمِ اللَّهِ', ['بدأت ببسم الله ... …']), 1);
  assert.equal(overlap('ا ب ج د', ['ا ب ....', '.... ج']), 0.75);
});

test('الوافي: every verse has a commentary, aligned with our text; the file is up to date', () => {
  const { js, report, notes, checks } = build('wafi');
  assert.equal(notes.length, 1173);
  assert.ok(checks.every((c) => c.score >= 0.55), 'each verse quoted in the commentary');
  // Shared commentaries end on a verse that has one.
  assert.ok(notes[notes.length - 1].length > 0);
  assert.equal(readFileSync(path.join(ROOT, 'data', 'shatibiyyah-wafi.js'), 'utf8'), js);
  assert.equal(readFileSync(path.join(ROOT, 'data', 'shatibiyyah-wafi-report.md'), 'utf8'), report);
});

import { createRequire } from 'node:module';
const { tokenize } = createRequire(import.meta.url)('../src/normalize.js');
const require_words = (v) => tokenize(`${v.sadr} ${v.ajuz}`).map((t) => t.n);

const MATN = [
  { sadr: 'وَعِنْدَ ضَمِّ الْهَمْزِ عَشْرٌ فَافْتَحَنْ', ajuz: 'مَدًا وَأَنِّي أُوفِ بِالخُلْفِ ثَمَنْ' },
  { sadr: 'لِلْكُلِّ آتُونِي بِعَهْدِي سُكِّنَتْ', ajuz: 'وَعِنْدَ لاَمِ الْعُرْفِ أَرْبَعَ عَشْرَتْ' },
  { sadr: 'رَبِّي الَّذِي حَرَّمَ رَبِّي مَسَّنِي', ajuz: 'الآخِرَانِ آتَانِي مَعْ أَهْلَكَنِي' },
];

test('unnumbered quotations are matched to the matn by their words', () => {
  const vw = MATN.map(require_words);
  assert.ok(quoteScore(['ا', 'ب', 'ج', 'د'], ['ا', 'ب']) === 1); // half a verse still matches
  const text = [
    'مقدمة.',
    'وعند ضمّ الهمز عشر فافتحن ... (مدا) وأنّي أوف بالخلف (ث) من',
    'ثم شرع في الفصل الثالث فقال... يعني عشر ياءات.',
    'ربّي الّذي حرّم ربّي مسّني ... الآخران آتاني مع أهلكني',
    'شرح البيت الثالث.',
  ].join('\n');
  const { notes, quoted } = parseSharh(text, MATN, 'text');
  // A prose line with «...» is not taken for a quotation.
  assert.deepEqual(notes[0], ['ثم شرع في الفصل الثالث فقال... يعني عشر ياءات.']);
  // Verse 2 is never quoted: its commentary is missing, not shared.
  assert.equal(quoted[1].length, 0);
  assert.deepEqual(notes[2], ['شرح البيت الثالث.']);
  assert.equal(findQuoted('كلام لا علاقة له ... بالأبيات هنا', vw, 0), -1);
});

test('ramz letters split off in parentheses are rejoined for matching', () => {
  assert.equal(joinRamz('والخلف (خ) ذ (ل) نا معي'), 'والخلف خذ لنا معي');
  assert.equal(joinRamz('وجهي (ع) لا (عمّ) ولي'), 'وجهي علا (عمّ) ولي');
  assert.equal(joinRamz('رأفة (هـ) دى'), 'رأفة هـدى');
});

test('شرح ابن الناظم: quotations matched to the Tayyibah; the file is up to date', () => {
  const { js, report, notes, checks } = build('nazim');
  assert.equal(notes.length, 1015);
  // Not quoted in the book (54) or quoted as a half line without «...» (562).
  assert.deepEqual(notes.map((p, i) => (p === null ? i + 1 : 0)).filter(Boolean), [54, 562]);
  assert.ok(checks.every((c) => c.score === null || c.score >= 0.6));
  assert.equal(readFileSync(path.join(ROOT, 'data', 'tayyibah-nazim.js'), 'utf8'), js);
  assert.equal(readFileSync(path.join(ROOT, 'data', 'tayyibah-nazim-report.md'), 'utf8'), report);
});

test('ketabonline-style text: «N- sadr * ajuz», headings, and the end of the commentary', () => {
  const text = [
    'مقدمة الكتاب.',
    'بَابُ الْبَسْمَلَةِ [2]',
    '1- ا ب ج * د ه و',
    '2- ز ح ط * ي ك ل',
    'شرح البيتين يمتد',
    'على سطرين.',
    '[ سُورَةُ أُمِّ الْقُرْآنِ ]',
    'وقوله: كذا.',
    '[ بَابٌ ثَانٍ ]',
    '3- م ن س * ع ف ص',
    'شرح الثالث.',
    '##########',
    'فِهْرِسُ الْكِتَابِ',
  ].join('\n');
  const opts = { verse: /^(\d+)\s*-\s*(.*\*.*)$/, heading: /\[\s*\d+\s*\]$|^\[[^\]]*\]$/, end: /^#{5,}$/ };
  const { notes, quoted, skipped } = parseSharh(text, 3, 'number', opts);
  assert.deepEqual(notes, [[], ['شرح البيتين يمتد على سطرين.', '[ سُورَةُ أُمِّ الْقُرْآنِ ]', 'وقوله: كذا.'], ['شرح الثالث.']]);
  assert.deepEqual(quoted[2], ['م ن س * ع ف ص']);
  assert.equal(skipped.bab, 1); // the bracketed title right before verse 3 (the one before verse 1 is in the introduction)
});

test('الإيضاح: the Durrah by verse number, from ketabonline; the file is up to date', () => {
  const { js, report, notes, checks } = build('idah');
  assert.equal(notes.length, 241);
  assert.ok(notes.every((p) => p !== null));
  assert.deepEqual(checks.filter((c) => c.parts > 1).map((c) => c.number), [73, 143, 193, 205, 210]);
  assert.ok(checks.every((c) => c.score >= 0.6));
  // Nothing after the last verse's commentary (afterword, contents) and no page footnotes.
  const all = notes.flat().join('\n');
  assert.doesNotMatch(all, /فِهْرِسُ|#####|أَبُو الْأَنْصَارِ/);
  assert.equal(readFileSync(path.join(ROOT, 'data', 'durrah-idah.js'), 'utf8'), js);
  assert.equal(readFileSync(path.join(ROOT, 'data', 'durrah-idah-report.md'), 'utf8'), report);
});
