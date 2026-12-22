import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../scripts/build-data.mjs';
import { PICTURE, build, overlap, parseSharh } from '../scripts/build-sharh.mjs';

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
  const { notes, quoted, skipped } = parseSharh(SAMPLE, 3);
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
  const { js, report, notes, checks } = build();
  assert.equal(notes.length, 1173);
  assert.ok(checks.every((c) => c.score >= 0.55), 'each verse quoted in the commentary');
  // Shared commentaries end on a verse that has one.
  assert.ok(notes[notes.length - 1].length > 0);
  assert.equal(readFileSync(path.join(ROOT, 'data', 'shatibiyyah-wafi.js'), 'utf8'), js);
  assert.equal(readFileSync(path.join(ROOT, 'data', 'shatibiyyah-wafi-report.md'), 'utf8'), report);
});
