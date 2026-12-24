import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPage, pageParagraphs } from '../scripts/extract-ketabonline.mjs';

// A reader page embeds its text in an escaped JavaScript string.
const esc = (html) => html.replace(/</g, '\\u003C').replace(/>/g, '\\u003E').replace(/\//g, '\\u002F').replace(/"/g, '\\"');
const PAGE = esc([
  '<p class="g-paragraph g-rtl p-ctrl " id="p-102713-13-1">(13) الْإِيضَاحُ لِمَتْنِ الدُّرَّةِ فِي الْقِرَاءَاتِ الثَّلَاثِ لِلشَّيّْخِ الْقَاضِي <a href="#p" class="g-copy">x</a></p>',
  '<div class="g-title g-rtl "> هَاءُ الْكِنَايَةِ <span class="g-square-brackets g-ltr">[4]</span> </div>',
  '<p class="g-paragraph g-rtl p-ctrl " id="p-102713-13-2"><span class="g-list">18-</span> وَسَكِّنْ يُؤَدِّهْ * وَنُؤْتِهْ</p>',
  '<p class="g-paragraph g-rtl p-ctrl " id="p-102713-13-3">جَرَّدَ النَّاظِمُ شَخْصًا <span class="g-parentheses">(1)</span> ، وَأَمَرَهُ &quot;كَذَا&quot;</p>',
  '<p class="g-paragraph g-rtl p-ctrl " id="p-102713-14-1">من صفحة أخرى</p>',
  '<p class="g-paragraph g-rtl p-ctrl " id="p-102713-13-6">= تَتِمَّةُ حَاشِيَةٍ مِنَ الصَّفْحَةِ السَّابِقَةِ</p>',
  '<p class="g-paragraph g-rtl p-ctrl " id="p-102713-13-4">(1) التَّجْرِيدُ فِي عِلْمِ الْبَلَاغَةِ :</p>',
  '<p class="g-paragraph g-rtl p-ctrl " id="p-102713-13-5">تَتِمَّةُ الْحَاشِيَةِ .</p>',
].join(' '));

test('a reader page: its own paragraphs and titles, without copy buttons', () => {
  const paras = pageParagraphs(PAGE, '102713', 13);
  assert.equal(paras.length, 7); // the paragraph of page 14 is not this page's
  assert.deepEqual(paras[1], { kind: 'title', text: 'هَاءُ الْكِنَايَةِ [4]' });
  assert.equal(paras[2].text, '18- وَسَكِّنْ يُؤَدِّهْ * وَنُؤْتِهْ');
});

test('the running head, footnotes and footnote marks are left out; the words stay', () => {
  // The head is matched whatever the order of the marks (here «شَيّْ»).
  const { lines, footnotes } = cleanPage(pageParagraphs(PAGE, '102713', 13));
  assert.deepEqual(lines, ['هَاءُ الْكِنَايَةِ [4]', '18- وَسَكِّنْ يُؤَدِّهْ * وَنُؤْتِهْ', 'جَرَّدَ النَّاظِمُ شَخْصًا ، وَأَمَرَهُ "كَذَا"']);
  assert.equal(footnotes, 3); // «= …» carried over, then «(1) …» and its second line
});
