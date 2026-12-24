// Runs the real browser scripts against a minimal fake DOM (no browser or
// jsdom here), driving the app through its URL hash and input events.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT } from '../scripts/build-data.mjs';

// The matn data file is preloaded, so opening it is synchronous here.
const SCRIPTS = ['data/moton.js', 'data/shatibiyyah.js', 'data/shatibiyyah-wafi.js', 'data/tayyibah.js', 'data/tayyibah-nazim.js', 'data/durrah.js', 'data/durrah-idah.js', 'data/shatibiyyah-rumuz.js', 'data/tayyibah-rumuz.js', 'data/durrah-rumuz.js', 'src/normalize.js', 'src/corpus.js', 'src/search.js', 'src/mutashabih.js', 'src/readers.js', 'src/store.js', 'src/app.js'];

class El {
  constructor(props) {
    Object.assign(this, { innerHTML: '', textContent: '', value: '', hidden: false, checked: false, open: false, dataset: {}, attrs: {}, listeners: {} }, props);
  }
  setAttribute(k, v) { this.attrs[k] = v; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  fire(type, extra) { for (const fn of this.listeners[type] || []) fn({ target: this, preventDefault() {}, ...extra }); }
  insertAdjacentHTML(_, html) { this.innerHTML += html; }
  querySelector() { return new El(); }
  querySelectorAll() { return []; }
  scrollIntoView() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  focus() {}
  blur() {}
}

const radios = (name, values) => values.map((value) => new El({ name, value }));

// In-memory localStorage; pass one to boot() to carry it over to the next visit.
function memoryStorage() {
  const data = new Map();
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}

function boot(hash, localStorage = memoryStorage()) {
  const ids = {};
  const lists = {
    '[data-tab]': ['read', 'search', 'words', 'similar', 'saved'].map((tab) => new El({ dataset: { tab } })),
    'input[name=mode]': radios('mode', ['auto', 'word', 'part', 'phrase', 'two']),
    'input[name=sort]': radios('sort', ['after', 'before', 'order']),
    'input[name=size]': radios('size', ['s', 'm', 'l', 'xl']),
    'input[name=theme]': radios('theme', ['auto', 'light', 'dark']),
    '.prefixes': [new El(), new El()],
    '.step': [new El({ dataset: { step: '-1' } }), new El({ dataset: { step: '1' } })],
    '[data-expand]': [new El({ dataset: { expand: 'before' } }), new El({ dataset: { expand: 'after' } })],
    '[data-nav]': [new El({ dataset: { nav: '-1' } }), new El({ dataset: { nav: '1' } })],
    '[data-clear]': [new El({ dataset: { clear: 'q' } }), new El({ dataset: { clear: 'w' } })],
    form: [new El(), new El(), new El()],
    'meta[name=theme-color]': [new El({ media: '(prefers-color-scheme: light)' }), new El({ media: '(prefers-color-scheme: dark)' })],
  };
  const single = { main: (boot.main = new El()), '[data-expand=before]': lists['[data-expand]'][0], '[data-expand=after]': lists['[data-expand]'][1] };
  const location = { hash, pathname: '/', search: '', protocol: 'file:' };
  const setUrl = (url) => { location.hash = url.startsWith('#') ? url : ''; };
  const root = new El();
  const ctx = {
    document: {
      documentElement: root,
      getElementById: (id) => (ids[id] ||= new El({ id })),
      querySelectorAll: (sel) => lists[sel] || [],
      querySelector: (sel) => single[sel] || new El(),
      activeElement: new El(),
    },
    location,
    history: { pushState: (_, __, url) => setUrl(url), replaceState: (_, __, url) => setUrl(url), back() {} },
    navigator: {},
    localStorage,
    setTimeout: () => 0,
    clearTimeout() {},
    URLSearchParams,
    addEventListener() {},
    scrollTo() {},
  };
  ctx.self = ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of SCRIPTS) vm.runInContext(readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return { $: ctx.document.getElementById, lists, location, root, localStorage, ctx };
}

const countOf = (html, cls) => html.split(`class="${cls}"`).length - 1;
const ONE_WORD = 'اكتب كلمة واحدة، أو اختر «عبارة» أو «كلمتان في بيت».';

test('the landing page lists the moton; only ready ones open', () => {
  const { $, root } = boot('');
  assert.equal($('landing').hidden, false);
  assert.equal($('nav').hidden, true);
  assert.equal($('to-home').hidden, true);
  assert.equal(root.attrs['data-view'], 'landing');
  const html = $('moton').innerHTML;
  assert.equal(countOf(html, 'matn-card ready'), 3);
  assert.equal(countOf(html, 'matn-card soon'), 0);
  assert.match(html, /حرز الأماني ووجه التهاني[\s\S]*١١٧٣ بيتًا[\s\S]*٧٨ بابًا/);
  assert.match(html, /الدرة المضية[\s\S]*٢٤١ بيتًا[\s\S]*٣٧ بابًا/);
  assert.match(html, /طيبة النشر[\s\S]*١٠١٥ بيتًا[\s\S]*٦٤ بابًا/);
  // Default preferences apply without storage (localStorage is absent here).
  assert.equal(root.attrs['data-size'], 'm');
  assert.equal(root.attrs['data-qari'], 'on');
});

test('opening a matn from its card, and going back home', () => {
  const { $, location } = boot('');
  const btn = { dataset: { open: 'read' } };
  const card = { dataset: { m: 'shatibiyyah' } };
  $('moton').fire('click', { target: { closest: (sel) => (sel === '.matn-card.ready' ? card : sel === '[data-open]' ? btn : null) } });
  assert.equal(location.hash, '#m=shatibiyyah&tab=read');
  assert.equal($('landing').hidden, true);
  assert.equal($('nav').hidden, false);
  assert.equal($('brand-title').textContent, 'حرز الأماني ووجه التهاني');
  assert.equal(countOf($('read-verses').innerHTML, 'bayt-row'), 94);
  $('to-home').fire('click');
  assert.equal(location.hash, '');
  assert.equal($('landing').hidden, false);
  // An unknown or not-ready matn falls back to the landing page.
  const { $: $2, location: l2 } = boot('#m=unknown');
  assert.equal($2('landing').hidden, false);
  assert.equal(l2.hash, '');
});

test('the Tayyibah opens with its own babs, readers and search', () => {
  const { $ } = boot('#m=tayyibah&q=' + encodeURIComponent('الكهف'));
  assert.equal($('brand-title').textContent, 'طيبة النشر');
  assert.equal($('matn-subject').textContent, 'في القراءات العشر');
  assert.equal($('bab').innerHTML.split('<option').length - 1, 65); // كل الأبواب + 64
  assert.match($('search-summary').textContent, /في/);
  assert.match($('search-results').innerHTML, /<mark>/);
  const { $: $2 } = boot('#m=tayyibah&tab=read');
  assert.match($2('read-verses').innerHTML, /<span class="qari">قَالُونُ<\/span>/);
});

test('empty search shows the matn title page and its bab filter', () => {
  const { $ } = boot('#m=shatibiyyah');
  assert.equal($('search-hero').hidden, false);
  assert.equal($('search-summary').hidden, true);
  assert.equal($('search-results').innerHTML, '');
  assert.equal($('matn-title').textContent, 'حرز الأماني ووجه التهاني');
  assert.equal($('matn-note').textContent.split(' · ')[0], '١١٧٣ بيتًا');
  assert.equal($('bab').innerHTML.split('<option').length - 1, 79); // كل الأبواب + 78
  assert.match($('search-examples').innerHTML, /data-q="سما علا" data-mode="two">سما علا<small>كلمتان في بيت<\/small></);
});

test('search from the URL renders counts and highlighted verses under bab titles', () => {
  const { $ } = boot('#q=' + encodeURIComponent('الله'));
  assert.equal($('search-hero').hidden, true);
  assert.equal($('search-summary').textContent, 'بحث عن «الله» كلمةً كاملة: ٤١ موضعًا في ٤١ بيتًا');
  const html = $('search-results').innerHTML;
  assert.equal(countOf(html, 'bayt-row'), 41);
  assert.match(html, /<mark>لِلهِ<\/mark>/); // shown with tashkeel, found without
  assert.match(html, /<li class="bab-title">مُقَدِّمَةٌ<\/li>/);
  assert.equal($('search-more').hidden, true);
});

test('reader names are colored, also inside a search match', () => {
  const { $ } = boot('#q=' + encodeURIComponent('هشام'));
  assert.match($('search-results').innerHTML, /<mark class="qari">هِشَامٌ<\/mark>/);
  const { $: $2 } = boot('#q=' + encodeURIComponent('لهدمت'));
  assert.match($2('search-results').innerHTML, /<span class="qari">ابْنِ ذَكْوانَ<\/span>/);
});

test('typing, switching modes and example chips update results and the URL', () => {
  const { $, lists, location } = boot('#m=shatibiyyah');
  $('q').value = 'حبل الله';
  $('q').fire('input');
  // «تلقائي» (the default, not written to the URL) searches two words as a phrase.
  assert.equal($('search-summary').textContent, 'بحث عن «حبل الله» عبارةً متصلة: موضع واحد في بيت واحد');
  assert.match($('search-results').innerHTML, /<mark>فَحَبْلُ اللهِ<\/mark>/);
  assert.match(decodeURIComponent(location.hash), /^#m=shatibiyyah&q=حبل\+الله$/);
  assert.equal($('search-mode-name').textContent, '');
  lists['input[name=mode]'][1].fire('change'); // word
  assert.equal($('search-summary').textContent, ONE_WORD);
  assert.equal($('search-mode-name').textContent, 'كلمة');
  lists['input[name=mode]'][3].fire('change'); // phrase
  assert.match(decodeURIComponent(location.hash), /^#m=shatibiyyah&q=حبل\+الله&mode=phrase$/);
  assert.equal(lists['[data-clear]'][0].hidden, false);
  lists['[data-clear]'][0].fire('click');
  assert.equal($('search-hero').hidden, false);
  // An example that «تلقائي» would search the same way leaves the mode on it.
  const click = (chip) => boot.main.fire('click', { target: { closest: (sel) => (sel.includes('[data-q]') ? chip : null) } });
  click({ dataset: { q: 'حبل الله', mode: 'phrase' } });
  assert.match(decodeURIComponent(location.hash), /^#m=shatibiyyah&q=حبل\+الله$/);
  click({ dataset: { q: 'همز', mode: 'part' } });
  assert.match(decodeURIComponent(location.hash), /&mode=part$/);
  assert.match($('search-summary').textContent, /^بحث عن «همز» جزءًا من كلمة: /);
});

test('«تلقائي» falls back and says so: part of a word, then two words in a verse', () => {
  const { $ } = boot('#q=' + encodeURIComponent('ستعذ'));
  assert.match($('search-summary').textContent, /^لا توجد «ستعذ» كلمةً كاملة، وهذه مواضعها جزءًا من كلمة: /);
  assert.ok(countOf($('search-results').innerHTML, 'bayt-row') > 0);
  const { $: $2 } = boot('#q=' + encodeURIComponent('نافع حمزة'));
  assert.match($2('search-summary').textContent, /^لا توجد العبارة «نافع حمزة» متصلة، وهذه أبيات فيها الكلمتان: /);
  const { $: $5 } = boot('#q=' + encodeURIComponent('سما علا'));
  assert.equal($5('search-summary').textContent, 'بحث عن «سما علا» عبارةً متصلة: موضعان في بيتين'); // not «في بيتان»
  const { $: $3 } = boot('#q=' + encodeURIComponent('زززز'));
  assert.equal($3('search-summary').textContent, 'لا توجد نتائج لـ«زززز».');
  const { $: $4 } = boot('#mode=word&q=' + encodeURIComponent('زززز'));
  assert.equal($4('search-summary').textContent, 'لا توجد نتائج لـ«زززز». جرّب «تلقائي» من خيارات البحث.');
});

test('long result lists are paged', () => {
  const { $ } = boot('#mode=part&q=' + encodeURIComponent('ال'));
  assert.equal(countOf($('search-results').innerHTML, 'bayt-row'), 50);
  assert.equal($('search-more').hidden, false);
  $('search-more').fire('click');
  assert.equal(countOf($('search-results').innerHTML, 'bayt-row'), 100);
});

test('the poem tab shows one bab at a time, never the whole poem', () => {
  const { $ } = boot('#tab=read');
  assert.equal(countOf($('read-verses').innerHTML, 'bayt-row'), 94); // المقدمة
  assert.equal(countOf($('read-verses').innerHTML, 'bab-title'), 1);
  assert.equal($('read-prev').hidden, true);
  $('read-next').fire('click');
  assert.match($('read-verses').innerHTML, /<li class="bab-title">بَابُ الاسْتِعَاذَةِ<\/li>/);
  assert.equal($('read-prev').hidden, false);
  $('read-bab').fire('change', { target: { value: '77' } });
  assert.equal($('read-next').hidden, true);
  // The largest bab (فرش البقرة) is the most ever drawn at once.
  const { $: $2 } = boot('#tab=read&rb=29');
  assert.equal(countOf($2('read-verses').innerHTML, 'bayt-row'), 101);
});

test('word occurrences tab groups rows by the following word', () => {
  const { $, lists } = boot('#tab=words&w=' + encodeURIComponent('وصل'));
  assert.equal($('words-empty').hidden, true);
  assert.match($('words-summary').textContent, /موضعًا في/);
  const html = $('words-results').innerHTML;
  assert.equal(countOf(html, 'kwic-row'), 30);
  assert.match(html, /class="group-head"><span>بعدها: «/);
  lists['input[name=sort]'][1].fire('change');
  assert.match($('words-results').innerHTML, /class="group-head"><span>(قبلها: «|في أول البيت)/);
});

test('similar verses tab lists shared wording', () => {
  const { $ } = boot('#tab=similar&sv=' + encodeURIComponent('٥٨١'));
  assert.equal($('similar-empty').hidden, true);
  assert.equal(countOf($('similar-source').innerHTML, 'bayt-row'), 1);
  assert.match($('similar-summary').textContent, /^أبيات تشترك معه/);
  assert.match($('similar-results').innerHTML, /المشترك: «يَاءٌ ضُمَّ مَعْ فَتْحِ ضَمِّهِ»/);
  const { $: $2 } = boot('#tab=similar&sv=abc');
  assert.equal($2('similar-empty').hidden, false);
});

test('similar verses can be compared with another matn, or listed as pairs between two', () => {
  // A verse of the Shatibiyya against the Durrah.
  const { $ } = boot('#m=shatibiyyah&tab=similar&sv=160&cmp=durrah');
  assert.match($('cmp').innerHTML, /<option value="durrah">مع الدرة<\/option>/);
  assert.doesNotMatch($('cmp').innerHTML, /value="shatibiyyah"/);
  assert.match($('similar-summary').textContent, /^أبيات من الدرة تشترك معه/);
  assert.match($('similar-source').innerHTML, /الشاطبية · /);
  assert.match($('similar-results').innerHTML, /data-om="durrah" data-ov="17"/);
  assert.doesNotMatch($('similar-results').innerHTML, /data-v=/);

  // No verse: the closest pairs, the open matn's verse over the other's.
  const { $: $2 } = boot('#m=shatibiyyah&tab=similar&cmp=durrah');
  assert.equal($2('similar-empty').hidden, true);
  assert.match($2('similar-summary').textContent, /^أبيات متشابهة بين الشاطبية والدرة: ١٥١ زوجًا/);
  const html = $2('similar-results').innerHTML;
  assert.equal(countOf(html, 'bayt-row pair-a'), 20);
  assert.equal(countOf(html, 'bayt-row pair-b'), 20);
  assert.match(html, /^<li class="bayt-row pair-a" data-v="159"[^]*?<li class="bayt-row pair-b" data-om="durrah" data-ov="17"/);
  assert.equal($2('similar-more').hidden, false);

  // Tapping the Durrah verse opens it in the Durrah, compared back.
  const far = { dataset: { om: 'durrah', ov: '17' } };
  boot.main.fire('click', { target: { closest: (sel) => (sel === '[data-om]' ? far : null) } });
  assert.equal($2('brand-title').textContent, 'الدرة المضية');
  assert.match($2('similar-summary').textContent, /^أبيات من الشاطبية تشترك معه/);
  assert.equal($2('verse-dialog').open, true);
  assert.equal($2('dialog-title').textContent, 'البيت ١٨');

  // Comparing a matn with itself, or with an unknown one, falls back to the same matn.
  for (const cmp of ['shatibiyyah', 'nothing']) {
    const { $: $3, location } = boot(`#m=shatibiyyah&tab=similar&sv=581&cmp=${cmp}`);
    assert.match($3('similar-summary').textContent, /^أبيات تشترك معه/);
    assert.match($3('similar-results').innerHTML, /data-v=/);
    assert.equal($3('cmp').value, '');
    void location;
  }
});

test('verse sheet opens from the URL with tappable words and moves between verses', () => {
  const { $, lists } = boot('#v=1');
  assert.equal($('verse-dialog').open, true);
  assert.equal($('dialog-title').textContent, 'البيت ١');
  const html = $('dialog-verses').innerHTML;
  assert.equal(countOf(html, 'bayt-row current'), 1);
  assert.equal(countOf(html, 'bayt-row'), 3); // the three verses after it
  assert.match(html, /<button type="button" class="w" data-i="0" aria-pressed="false">بَدَأْتُ<\/button>/);
  assert.equal(lists['[data-nav]'][0].disabled, true);
  lists['[data-nav]'][1].fire('click');
  assert.equal($('dialog-title').textContent, 'البيت ٢');
});

// Fake events for the sheet: a word button of verse `ctx` (0-based), or an action.
const wordClick = (ctx, i) => {
  const btn = { dataset: { i: String(i) }, classList: { toggle() {} }, setAttribute() {}, closest: (sel) => (sel === '[data-ctx]' ? { dataset: { ctx: String(ctx) } } : null) };
  return { target: { closest: (sel) => (sel === '.w' ? btn : null) } };
};
const actClick = (act) => ({ target: { closest: (sel) => (sel === '[data-act]' ? { dataset: { act } } : null) } });

// Verse 5: وَبَعْدُ فَحَبْلُ اللهِ فِينَا كِتَابُهُ * فَجَاهِدْ بِهِ حِبْلَ الْعِدَا مُتَحَبِّلَا
test('one picked word offers its occurrences or a word search', () => {
  const { $, location } = boot('#v=5');
  assert.equal($('selection').hidden, true);
  $('verse-dialog').fire('click', wordClick(4, 1));
  assert.equal($('selection').hidden, false);
  assert.equal($('sheet-hint').hidden, true);
  assert.equal($('selection-words').textContent, 'فَحَبْلُ');
  assert.match($('selection-actions').innerHTML, /data-act="words".*data-act="word"/s);
  $('verse-dialog').fire('click', actClick('words'));
  assert.equal($('verse-dialog').open, false);
  assert.match(decodeURIComponent(location.hash), /^#m=shatibiyyah&tab=words&w=فَحَبْلُ$/);
  assert.match($('words-summary').textContent, /موضع واحد/);
});

test('consecutive picked words search the phrase', () => {
  const { $, location } = boot('#v=5');
  $('verse-dialog').fire('click', wordClick(4, 1));
  $('verse-dialog').fire('click', wordClick(4, 2));
  assert.equal($('selection-words').textContent, 'فَحَبْلُ اللهِ');
  assert.match($('selection-actions').innerHTML, /data-act="phrase".*data-act="two"/s);
  $('verse-dialog').fire('click', actClick('phrase'));
  assert.match(decodeURIComponent(location.hash), /^#m=shatibiyyah&q=فَحَبْلُ\+اللهِ&mode=phrase$/);
  assert.equal($('search-summary').textContent, 'بحث عن «فَحَبْلُ اللهِ» عبارةً متصلة: موضع واحد في بيت واحد');
});

test('two separate words search both in one verse; three need to be consecutive', () => {
  const { $ } = boot('#v=5');
  $('verse-dialog').fire('click', wordClick(4, 1));
  $('verse-dialog').fire('click', wordClick(4, 4));
  assert.equal($('selection-words').textContent, 'فَحَبْلُ … كِتَابُهُ');
  assert.doesNotMatch($('selection-actions').innerHTML, /data-act="phrase"/);
  assert.match($('selection-actions').innerHTML, /data-act="two"/);
  $('verse-dialog').fire('click', wordClick(4, 6));
  assert.match($('selection-actions').innerHTML, /اختر كلمات متتالية/);
  // Untapping a word drops it again.
  $('verse-dialog').fire('click', wordClick(4, 6));
  assert.match($('selection-actions').innerHTML, /data-act="two"/);
});

test('a word in another verse starts a new selection; clear empties it', () => {
  const { $ } = boot('#v=5');
  $('verse-dialog').fire('click', wordClick(4, 1));
  $('verse-dialog').fire('click', wordClick(5, 0));
  assert.equal($('selection-words').textContent.split(' ').length, 1);
  $('selection-clear').fire('click');
  assert.equal($('selection').hidden, true);
  assert.equal($('sheet-hint').hidden, false);
});

test('the verse sheet shows الوافي for the verse, or for the group it is explained with', () => {
  const { $ } = boot('#m=shatibiyyah&v=1');
  assert.equal($('sheet-sharh').hidden, false);
  assert.equal($('sheet-sharh-title').textContent, 'الوافي في شرح الشاطبية · البيت ١');
  assert.match($('sheet-sharh-body').innerHTML, /^<p>\[اللغة\]/);
  // Verses 15–17 are explained together after 17.
  const { $: $2 } = boot('#m=shatibiyyah&v=15');
  assert.equal($2('sheet-sharh-title').textContent, 'الوافي في شرح الشاطبية · الأبيات ١٥–١٧');
  // The Tayyibah and the Durrah have their own commentaries.
  const { $: $3 } = boot('#m=tayyibah&v=162');
  assert.equal($3('sheet-sharh-title').textContent, 'شرح طيبة النشر · البيت ١٦٢');
  assert.match($3('sheet-sharh-body').innerHTML, /^<p>حرف المد هو الألف/);
  const { $: $4 } = boot('#m=tayyibah&v=54');
  assert.match($4('sheet-sharh-body').innerHTML, /لم يُشرح هذا البيت في الكتاب/);
  // الإيضاح explains 10–12 together (from ketabonline, footnotes left out).
  const { $: $5 } = boot('#m=durrah&v=10');
  assert.equal($5('sheet-sharh-title').textContent, 'الإيضاح لمتن الدرة · الأبيات ١٠–١٢');
  const bare = (h) => h.replace(/[\u064B-\u0652]/g, '');
  assert.match(bare($5('sheet-sharh-body').innerHTML), /^<p>ترك الناظم باب الاستعاذة/);
  assert.match(bare($5('sheet-sharh-body').innerHTML), /<p>\[ باب البسملة \]<\/p>/); // a heading inside it
});

test('المتن can show the commentary under each bayt, once per explained group', () => {
  const { $ } = boot('#m=shatibiyyah&tab=read');
  assert.equal($('read-sharh-switch').hidden, false);
  assert.equal(countOf($('read-verses').innerHTML, 'sharh-row'), 0);
  $('read-sharh').fire('change', { target: { checked: true } });
  const html = $('read-verses').innerHTML;
  assert.equal(countOf(html, 'bayt-row'), 94);
  const groups = countOf(html, 'sharh-row');
  assert.ok(groups > 30 && groups < 94, `${groups} commentaries for 94 verses`);
  assert.match(html, /<summary>شرح الأبيات ١٥–١٧<\/summary>/);
  assert.equal(boot('#m=tayyibah&tab=read').$('read-sharh-switch').hidden, false);
  assert.equal(boot('#m=durrah&tab=read').$('read-sharh-switch').hidden, false);
});

test('a verse can be saved from its sheet with a note, and listed in المحفوظ', () => {
  const { $, localStorage } = boot('#m=shatibiyyah&tab=saved');
  assert.equal($('saved-empty').hidden, false);

  const { $: $2 } = boot('#m=shatibiyyah&v=581', localStorage);
  assert.equal($2('sheet-note').hidden, true);
  $2('dialog-save').fire('click');
  assert.equal($2('dialog-save').attrs['aria-pressed'], 'true');
  assert.equal($2('sheet-note').hidden, false);
  $2('note-input').value = 'هنا «يَاءٌ ضُمَّ»';
  $2('note-input').fire('input');

  // Next visit: listed in poem order with its note; marked in other lists too.
  const { $: $3 } = boot('#m=shatibiyyah&tab=saved', localStorage);
  assert.equal($3('saved-empty').hidden, true);
  assert.equal($3('saved-summary').textContent, 'المحفوظ: بيت واحد · بملاحظة: ١');
  assert.match($3('saved-results').innerHTML, /<li class="bayt-row saved" data-v="580"/);
  assert.match($3('saved-results').innerHTML, /<p class="saved-note">هنا «يَاءٌ ضُمَّ»<\/p>/);
  const { $: $4 } = boot('#m=shatibiyyah&mode=phrase&q=' + encodeURIComponent('ضم مع فتح ضمه'), localStorage);
  assert.match($4('search-results').innerHTML, /class="bayt-row saved" data-v="580"/);
  assert.match($4('search-results').innerHTML, /class="bayt-row" data-v="/); // the others stay unmarked
  // Saved per matn: the Durrah has none.
  const { $: $5 } = boot('#m=durrah&tab=saved', localStorage);
  assert.equal($5('saved-empty').hidden, false);

  // Unsaving (the note is confirmed away) empties the list.
  const { $: $6, ctx } = boot('#m=shatibiyyah&v=581', localStorage);
  ctx.confirm = () => false;
  $6('dialog-save').fire('click');
  assert.equal($6('dialog-save').attrs['aria-pressed'], 'true'); // kept: not confirmed
  ctx.confirm = () => true;
  $6('dialog-save').fire('click');
  assert.equal($6('dialog-save').attrs['aria-pressed'], 'false');
  assert.equal(boot('#m=shatibiyyah&tab=saved', localStorage).$('saved-empty').hidden, false);
});

test('the landing page offers to resume, and a matn reopens on its last bab', () => {
  const { $: $0 } = boot('');
  assert.equal($0('resume').hidden, true); // first visit

  const { localStorage } = boot('#m=tayyibah&tab=read&rb=5');
  const { $, location } = boot('', localStorage);
  assert.equal($('resume').hidden, false);
  assert.equal($('resume-title').textContent, 'الطيبة');
  assert.match($('resume-where').textContent, /^المتن · بَابُ هَاءِ الْكِنَايَةِ$/);
  $('resume').fire('click');
  assert.equal($('brand-title').textContent, 'طيبة النشر');
  assert.match(location.hash, /rb=5/);

  // Opening the matn from its card goes back to the bab last read.
  const { $: $2, location: loc2 } = boot('', localStorage);
  const card = { dataset: { m: 'tayyibah' } };
  const btn = { dataset: { open: 'read' } };
  $2('moton').fire('click', { target: { closest: (sel) => (sel === '.matn-card.ready' ? card : sel === '[data-open]' ? btn : null) } });
  assert.match(loc2.hash, /m=tayyibah&tab=read&rb=5/);
});

test('رموز are colored where a source marks them, and can be turned off', () => {
  const { $, root } = boot('#m=tayyibah&tab=read&rb=2');
  const html = $('read-verses').innerHTML;
  // 107: «بِي نَصَفْ * دُمْ ثِقْ رَجا … فَشَا», as Ibn al-Nazim marks them.
  assert.match(html, /<span class="ramz">بِ<\/span>ي <span class="ramz">نَ<\/span>صَفْ/);
  assert.match(html, /<span class="ramz">فَ<\/span>شَا/);
  // In a search match the ramz keeps its color.
  const { $: $s } = boot('#m=tayyibah&mode=phrase&q=' + encodeURIComponent('ضم حق'));
  assert.match($s('search-results').innerHTML, /<mark class="ramz">حَقْ<\/mark>/);
  // In the verse sheet, inside the word buttons.
  const { $: $d } = boot('#m=tayyibah&v=107');
  assert.match($d('dialog-verses').innerHTML, /<button type="button" class="w" data-i="\d+" aria-pressed="false"><span class="ramz">بِ<\/span>ي<\/button>/);
  // The Durrah, as الإيضاح marks them: «أَئِمَّةٌ … حُزْ فُزْ» (10); none in المقدمة.
  const durrah = boot('#m=durrah&tab=read&rb=1').$('read-verses').innerHTML;
  assert.match(durrah, /<span class="ramz">أَ<\/span>ئِمَّةٌ/);
  assert.match(durrah, /<span class="ramz">حُ<\/span>زْ <span class="ramz">فُ<\/span>زْ/);
  assert.doesNotMatch(boot('#m=durrah&tab=read&rb=0').$('read-verses').innerHTML, /class="ramz"/);
  // Settings switch.
  assert.equal(root.attrs['data-ramz'], 'on');
  $('ramz').checked = false;
  $('ramz').fire('change');
  assert.equal(root.attrs['data-ramz'], 'off');
});

test('settings change text size, theme and reader colors', () => {
  const { $, lists, root } = boot('#m=shatibiyyah');
  lists['input[name=size]'][3].fire('change');
  assert.equal(root.attrs['data-size'], 'xl');
  const metas = () => lists['meta[name=theme-color]'].map((m) => m.content);
  // Light by default, whatever the system prefers.
  assert.equal(root.attrs['data-theme'], 'light');
  assert.deepEqual(metas(), ['#f7f0de', '#f7f0de']);
  lists['input[name=theme]'][0].fire('change'); // تلقائي
  assert.deepEqual(metas(), ['#f7f0de', '#15120d']);
  lists['input[name=theme]'][2].fire('change');
  assert.equal(root.attrs['data-theme'], 'dark');
  assert.deepEqual(metas(), ['#15120d', '#15120d']); // status bar follows a manual theme
  lists['input[name=theme]'][0].fire('change');
  assert.equal(root.attrs['data-theme'], undefined);
  assert.deepEqual(metas(), ['#f7f0de', '#15120d']);
  $('qari').fire('change', { target: { checked: false } });
  assert.equal(root.attrs['data-qari'], 'off');
});

test('the moon button switches to dark and back, and the choice is kept', () => {
  const { $, root, localStorage } = boot('#m=shatibiyyah');
  assert.equal($('theme-toggle').attrs['aria-pressed'], 'false');
  $('theme-toggle').fire('click');
  assert.equal(root.attrs['data-theme'], 'dark');
  assert.equal($('theme-toggle').attrs['aria-pressed'], 'true');
  assert.equal($('theme-toggle').attrs['aria-label'], 'الوضع الفاتح');
  assert.equal(boot('', localStorage).root.attrs['data-theme'], 'dark'); // next visit
  $('theme-toggle').fire('click');
  assert.equal(root.attrs['data-theme'], 'light');
});

test('prefs saved before the light default read the old default auto as light', () => {
  const old = { data: new Map([['moton-prefs', JSON.stringify({ size: 'l', theme: 'auto', qari: true })]]) };
  old.getItem = (k) => (old.data.has(k) ? old.data.get(k) : null);
  old.setItem = (k, v) => old.data.set(k, v);
  const { root } = boot('', old);
  assert.equal(root.attrs['data-theme'], 'light');
  assert.equal(root.attrs['data-size'], 'l');
});
