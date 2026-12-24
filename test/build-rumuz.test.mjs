import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../scripts/build-data.mjs';
import { RUMUZ, parenStream, taggedStream, transfer, build } from '../scripts/build-rumuz.mjs';

const marked = (stream) => stream.map((x) => (x.m ? `[${x.c}]` : x.c)).join('');
const show = (v, ranges) => [v.sadr, v.ajuz].map((t, h) => {
  let s = '';
  let p = 0;
  for (const [hh, a, b] of ranges) if (hh === h) { s += t.slice(p, a) + '[' + t.slice(a, b) + ']'; p = b; }
  return s + t.slice(p);
}).join(' * ');

test('parentheses mark letters and words; listed words and stray brackets do not', () => {
  assert.equal(marked(parenStream('(ب) ي (ن) صف ... (شفا) وصل')), '[ب]ي[ن]صف[ش][ف][ا]وصل');
  assert.equal(marked(parenStream('(الفاء عمّ) واقصر', ['الفاء'])), 'الفاء[ع][م]واقصر');
  assert.equal(marked(parenStream('والخلف غ) ر')), 'والخلفغر');
});

test('one letter per ramz (the Durrah): wider parentheses mark only their first letter', () => {
  // «(أُدْ)» 195, «(فُصِّـ) ـلاَ» 206; split ramz words «(حُـ) ـزْ» as usual.
  assert.equal(marked(parenStream('كالبصر (أُدْ) وكالـ', [], { single: true })), 'كالبصر[ا]دوكال');
  assert.equal(marked(parenStream('الرفع (فُصِّـ) ـلاَ و(حُـ) ـزْ', [], { single: true })), 'الرفع[ف]صلاو[ح]ز');
  assert.equal(marked(parenStream('نظام (الدُّرَّةِ) احسب', ['الدره'], { single: true })), 'نظامالدرهاحسب');
});

test('tagged words mark their `h` part after an unmarked prefix', () => {
  const s = taggedStream([
    { t: 'وَحَقٌّ', k: 'W', p: 'وَ', h: 'حَقٌّ' },
    { t: 'حَلَا', k: 'L', h: 'حَ', r: 'لَا' },
    { t: 'مِنْهَا', k: 'N' },
  ]);
  assert.equal(marked(s), 'و[ح][ق][ح]لامنها');
});

test('marks carry over to our edition despite tashkeel, spelling and spacing', () => {
  const v = { sadr: 'بَسْمَلَ بَيْنَ السُّوَرتَيْنِ بِي نَصَفْ', ajuz: 'دُمْ ثِقْ رَجا وَصِلْ فَشَا وَعَنْ خَلَفْ' };
  const r = transfer(parenStream('بسمل بين السّورتين (ب) ي (ن) صف ... (د) م (ث) ق (ر) جا وصل (ف) شا وعن خلف'), v);
  assert.equal(show(v, r.ranges), 'بَسْمَلَ بَيْنَ السُّوَرتَيْنِ [بِ]ي [نَ]صَفْ * [دُ]مْ [ثِ]قْ [رَ]جا وَصِلْ [فَ]شَا وَعَنْ خَلَفْ');
  assert.deepEqual([r.marked, r.kept, r.lost], [6, 6, []]);
  // A ramz word is one range, with its tashkeel.
  const w = { sadr: 'وَقِبَلاً كَسْرًا وَفَتْحاً ضَمَّ حَقْ', ajuz: 'كَفَى وَفِي الْكَهْفِ' };
  assert.equal(show(w, transfer(parenStream('وقبلا كسرا وفتحا ضمّ (حق) ... (كفى) وفي الكهف'), w).ranges), 'وَقِبَلاً كَسْرًا وَفَتْحاً ضَمَّ [حَقْ] * [كَفَى] وَفِي الْكَهْفِ');
});

test('a marked letter with no aligned neighbour is dropped, not guessed', () => {
  const v = { sadr: 'قَالَ كَذَا', ajuz: 'وَلَا' };
  // The source's word «سب» is not in our verse: its marked س aligns nowhere.
  const r = transfer(parenStream('(س) ب قال كذا ... ولا'), v);
  assert.deepEqual([r.kept, r.lost], [0, ['س']]);
  assert.deepEqual(r.ranges, []);
});

test('the built رموز files are up to date with their sources', () => {
  for (const id of Object.keys(RUMUZ)) {
    const { js, marked: m, kept } = build(id);
    assert.equal(readFileSync(path.join(ROOT, 'data', `${id}-rumuz.js`), 'utf8'), js, `data/${id}-rumuz.js is stale: run npm run build:rumuz`);
    assert.ok(kept / m > 0.99, `${id}: only ${kept} of ${m} letters placed`);
  }
});

test('the Tayyibah leaves out المقدمة and the checked non-rumuz words', () => {
  const { out } = build('tayyibah');
  assert.ok(out.slice(0, 102).every((r) => r === null));
  const v = JSON.parse(readFileSync(path.join(ROOT, 'data', 'tayyibah.json'), 'utf8'));
  // 928: «ويعملون» is a Quran word in parentheses; «(ث) ر» and «(د) ر» are rumuz.
  assert.equal(show(v[927], out[927]).includes('[وَيَعْمَلُونَ]'), false);
  assert.match(show(v[927], out[927]), /\[ثَ?\]/);
});

test('the Durrah: رموز from الإيضاح, from verse 10, one letter each', () => {
  const { out } = build('durrah');
  assert.equal(out.length, 241);
  assert.ok(out.slice(0, 9).every((r) => r === null)); // المقدمة
  assert.equal(out.filter((r) => r && r.length).length, 216);
  const verses = JSON.parse(readFileSync(path.join(ROOT, 'data', 'durrah.json'), 'utf8'));
  // 10: «… (أَ) ئِمَّةٌ * وَمَالِكِ (حُـ) ـزْ (فُـ) ـزْ وَالصِّرَاطَ (فِـ) ـهَ اسْجَلاَ».
  assert.match(show(verses[9], out[9]), /\[أَ\]ئِمَّةٌ \* وَمَالِكِ \[حُ\]زْ \[فُ\]زْ/);
  // Every range is a single letter (with its marks).
  for (const [i, r] of out.entries()) {
    for (const [h, a, b] of r || []) assert.equal([...[verses[i].sadr, verses[i].ajuz][h].slice(a, b)].filter((c) => /[ء-ي]/.test(c)).length, 1, `verse ${i + 1}`);
  }
});
