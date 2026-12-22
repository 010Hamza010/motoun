/* UI wiring. The landing page lists the moton (data/moton.js); a matn's
 * verses are loaded when it is opened. Search state lives in the URL hash, so
 * a view can be bookmarked or shared and the back button closes the verse
 * sheet. Display preferences (text size, theme, reader colors) stay in this
 * browser only. */
(function () {
  'use strict';
  const S = window.ShatSearch;
  const M = window.ShatMutashabih;
  const C = window.ShatCorpus;
  const R = window.ShatReaders;
  const MOTON = window.MOTON;
  let matn = null; // registry entry of the open matn
  let corpus = null; // its indexed verses
  let readers = R.createReaders();
  let loading = null; // id of a matn whose data file is being fetched
  let sharh = null; // the open matn's commentary {title, author, notes: [[paragraphs] per verse], group}
  let sharhLoading = false;

  const TABS = ['read', 'search', 'words', 'similar'];
  const SORTS = ['after', 'before', 'order'];
  const PAGE = { search: 50, similar: 20 };
  const DEFAULTS = { m: '', tab: 'search', rb: '0', q: '', mode: 'word', pre: '1', bab: '-1', w: '', sort: 'after', ctx: '3', sv: '', v: '' };
  const PLACEHOLDERS = { word: 'اكتب كلمة', part: 'اكتب جزءًا من كلمة', phrase: 'اكتب عبارة', two: 'اكتب كلمتين' };
  const ERRORS = {
    oneWord: 'اكتب كلمة واحدة، أو اختر «عبارة» أو «كلمتان في بيت».',
    twoWords: 'اكتب كلمتين بينهما مسافة.',
  };
  const SEP = '<span class="sep" title="بين الشطرين">*</span>';
  const PREFS_KEY = 'moton-prefs';
  const THEME_COLORS = { light: '#f7f0de', dark: '#15120d' }; // --paper in each theme

  let state = readState();
  const prefs = loadPrefs();
  const shown = { search: PAGE.search, similar: PAGE.similar };
  const drawn = {}; // last rendered key per panel, to skip redundant redraws
  let ngrams = null; // similar-verse index, built on first use
  let dialogPushed = false; // whether the open verse sheet has its own history entry
  let context = null; // verses in the sheet: {center, from, to, scrolled}
  let selection = null; // words picked in the sheet: {verse, words: Set of word indexes, text}
  const readerCache = new Map();

  const $ = (id) => document.getElementById(id);
  const all = (sel) => document.querySelectorAll(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = (n) => n.toLocaleString('ar-EG', { useGrouping: false });

  // Arabic counted noun: 1, 2, 3–10, 11–99, and 100/101/102… forms.
  const FORMS = {
    place: ['موضع واحد', 'موضعان', 'مواضع', 'موضعًا', 'موضع'],
    verse: ['بيت واحد', 'بيتان', 'أبيات', 'بيتًا', 'بيت'],
    bab: ['باب واحد', 'بابان', 'أبواب', 'بابًا', 'باب'],
  };
  function count(n, kind) {
    const [one, two, few, many, hundred] = FORMS[kind];
    if (n === 1) return one;
    if (n === 2) return two;
    const m = n % 100;
    return num(n) + ' ' + (m >= 3 && m <= 10 ? few : m >= 11 ? many : hundred);
  }

  function verseNumber(s) {
    const d = String(s).trim()
      .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 0x660)
      .replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 0x6f0);
    const n = /^\d+$/.test(d) ? Number(d) : NaN;
    return n >= 1 && n <= corpus.verses.length ? n : null;
  }

  // ------------------------------------------------------------ preferences

  function loadPrefs() {
    const p = { size: 'm', theme: 'auto', qari: true, sharh: false };
    try {
      Object.assign(p, JSON.parse(localStorage.getItem(PREFS_KEY)) || {});
    } catch (e) { /* private mode or blocked storage: keep defaults */ }
    return p;
  }

  function applyPrefs() {
    const root = document.documentElement;
    root.setAttribute('data-size', prefs.size);
    root.setAttribute('data-qari', prefs.qari ? 'on' : 'off');
    if (prefs.theme === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', prefs.theme);
    // Browser/status bar color: follow the chosen theme, or each meta's media query on auto.
    for (const m of all('meta[name=theme-color]')) {
      const own = m.media.includes('dark') ? 'dark' : 'light';
      m.content = THEME_COLORS[prefs.theme === 'auto' ? own : prefs.theme];
    }
    for (const r of all('input[name=size]')) r.checked = r.value === prefs.size;
    for (const r of all('input[name=theme]')) r.checked = r.value === prefs.theme;
    $('qari').checked = prefs.qari;
    $('read-sharh').checked = prefs.sharh;
  }

  function setPref(key, value) {
    prefs[key] = value;
    applyPrefs();
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (e) { /* not persisted; still applied for this visit */ }
  }

  // ------------------------------------------------------------------ state

  function readState() {
    const p = new URLSearchParams(location.hash.slice(1));
    const s = {};
    for (const k of Object.keys(DEFAULTS)) s[k] = p.get(k) ?? DEFAULTS[k];
    if (!TABS.includes(s.tab)) s.tab = DEFAULTS.tab;
    if (!S.MODES.includes(s.mode)) s.mode = DEFAULTS.mode;
    if (!SORTS.includes(s.sort)) s.sort = DEFAULTS.sort;
    if (!['2', '3', '4', '5'].includes(s.ctx)) s.ctx = DEFAULTS.ctx;
    // Links from before the landing page had no matn: they were all the Shatibiyya.
    if (!s.m && [...p.keys()].length) s.m = 'shatibiyyah';
    return s;
  }

  function setState(changes, push) {
    Object.assign(state, changes);
    const p = new URLSearchParams();
    for (const k of Object.keys(DEFAULTS)) if (state[k] !== DEFAULTS[k]) p.set(k, state[k]);
    const url = p.toString() ? '#' + p : location.pathname + location.search;
    history[push ? 'pushState' : 'replaceState'](null, '', url);
    render();
  }

  const resetState = () => Object.assign({}, DEFAULTS);

  function render() {
    const entry = MOTON.find((x) => x.id === state.m && x.status === 'ready');
    if (!entry) {
      if (state.m) return setState(resetState()); // unknown or not yet available
      return renderLanding();
    }
    if (!matn || matn.id !== entry.id) return loadMatn(entry);
    showView('matn');
    for (const t of TABS) {
      $('tab-' + t).setAttribute('aria-selected', String(state.tab === t));
      $('panel-' + t).hidden = state.tab !== t;
    }
    syncControls();
    if (state.tab === 'read') renderRead();
    else if (state.tab === 'search') renderSearch();
    else if (state.tab === 'words') renderWords();
    else renderSimilar();
    renderDialog();
  }

  function syncControls() {
    const set = (el, v) => { if (el.value !== v) el.value = v; };
    set($('q'), state.q);
    set($('w'), state.w);
    set($('sv'), state.sv);
    set($('bab'), state.bab);
    set($('read-bab'), state.rb);
    set($('ctx'), state.ctx);
    $('q').placeholder = PLACEHOLDERS[state.mode];
    for (const r of all('input[name=mode]')) r.checked = r.value === state.mode;
    for (const r of all('input[name=sort]')) r.checked = r.value === state.sort;
    for (const c of all('.prefixes')) c.checked = state.pre === '1';
    for (const b of all('[data-clear]')) b.hidden = !state[b.dataset.clear];
  }

  // ------------------------------------------------------------- moton

  function showView(view) {
    const landing = view === 'landing';
    $('landing').hidden = !landing;
    $('nav').hidden = landing;
    $('to-home').hidden = landing;
    document.documentElement.setAttribute('data-view', view);
    $('brand-title').textContent = landing ? 'المتون' : matn.title;
    $('brand-sub').textContent = landing ? 'البحث في المتون ومقارنة المتشابه' : `متن ${matn.known} · البحث والمتشابه`;
    document.title = landing ? 'المتون · البحث والمتشابه' : `${matn.known} · المتون`;
    if (landing) for (const t of TABS) $('panel-' + t).hidden = true;
  }

  // Fetch a matn's data file once (a plain script, so it also works from file://).
  function loadMatn(entry) {
    const data = window.MATN_DATA && window.MATN_DATA[entry.id];
    if (data) {
      useMatn(entry, data);
      return render();
    }
    if (loading === entry.id) return;
    loading = entry.id;
    const failed = () => {
      loading = null;
      toast('تعذّر تحميل المتن');
      setState(resetState());
    };
    loadScript(entry.data, () => {
      loading = null;
      if (!(window.MATN_DATA && window.MATN_DATA[entry.id])) return failed();
      if (state.m === entry.id) render();
    }, failed);
  }

  // A data file is a plain script, so it also loads from file://.
  function loadScript(src, onload, onerror) {
    const script = document.createElement('script');
    script.src = src;
    script.onload = onload;
    script.onerror = onerror;
    document.head.appendChild(script);
  }

  // The commentary is a separate, larger file, fetched the first time it is shown.
  function ensureSharh() {
    if (sharh || sharhLoading || !matn.sharh) return;
    sharhLoading = true;
    const id = matn.id;
    loadScript(matn.sharh.data, () => {
      sharhLoading = false;
      if (!matn || matn.id !== id) return;
      sharh = useSharh(window.MATN_SHARH && window.MATN_SHARH[id]);
      if (!sharh) return toast('تعذّر تحميل الشرح');
      delete drawn.read;
      render();
      if (context) renderSheetSharh();
    }, () => {
      sharhLoading = false;
      toast('تعذّر تحميل الشرح');
    });
  }

  // A commentary often explains several verses together, after the last one:
  // group[i] = {from, to} (0-based) of the verses sharing verse i's commentary.
  // notes[i] is [] for such a verse, and null when the book does not quote it.
  function useSharh(data) {
    if (!data) return null;
    const group = [];
    let pending = [];
    data.notes.forEach((paras, i) => {
      if (paras === null) return void (group[i] = { from: i, to: i });
      pending.push(i);
      if (!paras.length && i < data.notes.length - 1) return;
      for (const k of pending) group[k] = { from: pending[0], to: i };
      pending = [];
    });
    return Object.assign({}, data, { group });
  }

  const groupLabel = (g) => (g.from === g.to ? `البيت ${num(g.to + 1)}` : `الأبيات ${num(g.from + 1)}–${num(g.to + 1)}`);

  function sharhHtml(index) {
    const paras = sharh.notes[sharh.group[index].to];
    if (!paras || !paras.length) return '<p class="sharh-none">لم يُشرح هذا البيت في الكتاب.</p>';
    return paras.map((p) => (p === '[تصوير]'
      ? '<p class="sharh-none">[صورة أو جدول في الكتاب المطبوع]</p>'
      : `<p>${esc(p)}</p>`)).join('');
  }

  function useMatn(entry, data) {
    matn = entry;
    corpus = C.buildCorpus(data);
    sharh = useSharh(window.MATN_SHARH && window.MATN_SHARH[entry.id]);
    $('read-sharh-switch').hidden = !entry.sharh;
    readers = R.createReaders(entry.readers);
    ngrams = null;
    readerCache.clear();
    context = null;
    selection = null;
    for (const k of Object.keys(drawn)) delete drawn[k];
    shown.search = PAGE.search;
    shown.similar = PAGE.similar;
    if (!(Number(state.bab) >= -1 && Number(state.bab) < corpus.babs.length)) state.bab = DEFAULTS.bab;
    if (!(Number(state.rb) >= 0 && Number(state.rb) < corpus.babs.length)) state.rb = DEFAULTS.rb;

    const options = corpus.babs
      .map((b, i) => `<option value="${i}">${esc(b.name)} (${num(b.start + 1)}–${num(b.end)})</option>`)
      .join('');
    $('bab').innerHTML = '<option value="-1">كل الأبواب</option>' + options;
    $('read-bab').innerHTML = options;

    $('matn-known').textContent = `متن ${entry.known} المسمّى`;
    $('matn-title').textContent = entry.title;
    $('matn-subject').textContent = entry.subject;
    $('matn-author').textContent = 'تأليف ' + entry.author;
    $('matn-died').textContent = `المتوفى سنة ${num(entry.died)}هـ`;
    $('matn-note').textContent = `${count(corpus.verses.length, 'verse')} · ${count(corpus.babs.length, 'bab')} · التشكيل لا يؤثر في البحث · يعمل دون اتصال`;
    const ex = entry.examples || {};
    const chips = (title, items) => (items.length ? `<span>${title}</span>` + items.join('') : '');
    const searchLabel = (q, mode) => (mode === 'two' ? q.split(' ').join(' · ') : mode === 'part' ? `…${q}…` : q);
    $('search-examples').innerHTML = chips('جرّب:', (ex.search || []).map(([q, mode]) =>
      `<button type="button" class="chip" data-q="${esc(q)}" data-mode="${mode}">${esc(searchLabel(q, mode))}</button>`));
    $('words-examples').innerHTML = chips('جرّب:', (ex.words || []).map((w) =>
      `<button type="button" class="chip" data-w="${esc(w)}">${esc(w)}</button>`));
    $('similar-examples').innerHTML = chips('أمثلة:', (ex.similar || []).map((n) =>
      `<button type="button" class="chip" data-sv="${n}">${num(n)}</button>`));
  }

  function matnCardHtml(m) {
    const ready = m.status === 'ready';
    const meta = ready
      ? `<div class="matn-meta"><span>${count(m.verses, 'verse')}</span><span>${count(m.babs, 'bab')}</span></div>`
      : '<span class="soon-badge">قريبًا</span>';
    const actions = ready ? `<div class="matn-actions">
      <button type="button" class="btn primary" data-open="search"><svg class="icon"><use href="#i-search"/></svg>بحث</button>
      <button type="button" class="btn" data-open="read"><svg class="icon"><use href="#i-book"/></svg>المتن</button>
      <button type="button" class="btn" data-open="similar"><svg class="icon"><use href="#i-layers"/></svg>المتشابه</button>
    </div>` : '';
    return `<li class="matn-card ${ready ? 'ready' : 'soon'}" data-m="${m.id}"${ready ? '' : ' aria-disabled="true"'}>
  <div class="band" aria-hidden="true"></div>
  <div class="matn-body">
    <p class="matn-known">${esc(m.known)}</p>
    <h3>${esc(m.title)}</h3>
    <p class="matn-subject">${esc(m.subject)}</p>
    <p class="matn-author">${esc(m.author)} <small>ت ${num(m.died)}هـ</small></p>
    ${meta}${actions}
  </div>
</li>`;
  }

  function renderLanding() {
    showView('landing');
    if ($('verse-dialog').open) $('verse-dialog').close();
    if (drawn.landing) return;
    drawn.landing = true;
    $('moton').innerHTML = MOTON.map(matnCardHtml).join('');
  }

  function openMatn(id, tab) {
    setState(Object.assign(resetState(), { m: id, tab }), true);
    window.scrollTo(0, 0);
  }

  function goHome() {
    setState(resetState(), true);
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------------ verses

  function readerRanges(v) {
    if (!readerCache.has(v.index)) readerCache.set(v.index, readers.readerRanges(v));
    return readerCache.get(v.index);
  }

  function halfHtml(v, half, ranges) {
    const layers = [
      { cls: 'hl', ranges: ranges.filter((r) => r.half === half) },
      { cls: 'qari', ranges: readerRanges(v).filter((r) => r.half === half) },
    ];
    return S.segments(v.halves[half], layers).map((seg) => {
      const text = esc(seg.text);
      if (seg.cls.includes('hl')) return `<mark${seg.cls.includes('qari') ? ' class="qari"' : ''}>${text}</mark>`;
      return seg.cls.length ? `<span class="qari">${text}</span>` : text;
    }).join('');
  }

  // opts: {ranges, meta: show the bab under the verse, extra: html after it}
  function verseHtml(v, opts) {
    opts = opts || {};
    const ranges = opts.ranges || [];
    const meta = opts.meta ? `<span class="vmeta">${esc(corpus.babs[v.bab].name)}</span>` : '';
    return `<li class="bayt-row" data-v="${v.index}" tabindex="0">
  <span class="vnum">${num(v.number)}</span>
  <div class="bayt"><span class="sadr">${halfHtml(v, 0, ranges)}</span><span class="ajuz">${halfHtml(v, 1, ranges)}</span></div>${meta}${opts.extra || ''}
</li>`;
  }

  // Verses in poem order, with a centered bab title wherever the bab changes.
  // items: [{v, ranges?, after?: html placed after the verse's row}]
  function pageHtml(items) {
    let html = '';
    let bab = -1;
    for (const it of items) {
      if (it.v.bab !== bab) {
        bab = it.v.bab;
        html += `<li class="bab-title">${esc(corpus.babs[bab].name)}</li>`;
      }
      html += verseHtml(it.v, it) + (it.after || '');
    }
    return html;
  }

  // -------------------------------------------------------------- the poem

  function renderRead() {
    // One bab at a time: the whole poem at once is too heavy for phones.
    const i = Number(state.rb);
    const withSharh = prefs.sharh && !!matn.sharh;
    if (withSharh) ensureSharh();
    const key = [i, withSharh, !!sharh].join();
    if (drawn.read === key) return;
    drawn.read = key;
    const bab = corpus.babs[i];
    // With the commentary on, each bayt gets a collapsed «الشرح» right under it,
    // in its own row so opening it does not open the verse sheet.
    // As in the book: a commentary shared by several verses comes once, after the last of them.
    const after = (v) => {
      if (!withSharh) return '';
      if (!sharh) return v.index === bab.end - 1 ? '<li class="sharh-row"><p class="sharh-none">جارٍ تحميل الشرح…</p></li>' : '';
      const g = sharh.group[v.index];
      if (g.to !== v.index) return '';
      const label = g.from === g.to ? 'الشرح' : `شرح ${groupLabel(g)}`;
      return `<li class="sharh-row"><details class="sharh"><summary>${label}</summary>${sharhHtml(v.index)}</details></li>`;
    };
    $('read-verses').innerHTML = pageHtml(corpus.verses.slice(bab.start, bab.end).map((v) => ({ v, after: after(v) })));
    for (const [id, to] of [['read-prev', i - 1], ['read-next', i + 1]]) {
      const btn = $(id);
      btn.hidden = !corpus.babs[to];
      if (corpus.babs[to]) btn.querySelector('.pager-name').textContent = corpus.babs[to].name;
    }
  }

  // ------------------------------------------------------------------ search

  function renderSearch() {
    const key = [state.q, state.mode, state.pre, state.bab, shown.search].join('\u0000');
    if (drawn.search === key) return;
    drawn.search = key;
    const empty = !S.queryWords(state.q).length;
    $('search-hero').hidden = !empty;
    $('search-summary').hidden = empty;
    const res = S.search(corpus, { q: state.q, mode: state.mode, prefixes: state.pre === '1', bab: Number(state.bab) });
    let summary = '';
    if (res.error) summary = ERRORS[res.error];
    else if (!empty && !res.results.length) summary = 'لا توجد نتائج. جرّب «جزء كلمة» أو تفعيل السوابق.';
    else if (state.mode === 'two') summary = count(res.results.length, 'verse');
    else if (!empty) summary = `${count(res.total, 'place')} في ${count(res.results.length, 'verse')}`;
    $('search-summary').textContent = summary;
    $('search-results').innerHTML = pageHtml(res.results.slice(0, shown.search).map((r) => ({ v: corpus.verses[r.verse], ranges: r.ranges })));
    $('search-more').hidden = res.results.length <= shown.search;
  }

  // ------------------------------------------------------- word occurrences

  function kwicRowHtml(r) {
    const seq = r.before.concat([r.word], r.after);
    const nb = r.before.length;
    const cut = (k) => k > 0 && seq[k - 1].half !== seq[k].half; // sadr/ajuz boundary before seq[k]
    const words = (items, offset) => items.map((it, k) => (cut(offset + k) ? SEP + ' ' : '') + esc(it.text)).join(' ');
    let before = words(r.before, 0);
    if (cut(nb)) before += ' ' + SEP;
    return `<li class="kwic-row" data-v="${r.verse}" tabindex="0">
  <span class="k-num">${num(corpus.verses[r.verse].number)}</span>
  <span class="k-before"><bdi dir="rtl">${before}</bdi></span>
  <span class="k-word">${esc(r.word.text)}</span>
  <span class="k-after">${words(r.after, nb + 1)}</span>
</li>`;
  }

  function renderWords() {
    const key = [state.w, state.pre, state.sort, state.ctx].join('\u0000');
    if (drawn.words === key) return;
    drawn.words = key;
    const empty = !S.queryWords(state.w).length;
    $('words-empty').hidden = !empty;
    $('words-summary').hidden = empty;
    const res = M.concordance(corpus, state.w, { prefixes: state.pre === '1', sort: state.sort, context: Number(state.ctx) });
    let summary = '';
    if (res.error) summary = 'اكتب كلمة واحدة.';
    else if (!empty && !res.rows.length) summary = 'لا توجد نتائج.';
    else if (!empty) summary = `${count(res.rows.length, 'place')} في ${count(new Set(res.rows.map((r) => r.verse)).size, 'verse')}`;
    $('words-summary').textContent = summary;

    const side = state.sort === 'before' ? 'قبلها' : 'بعدها';
    const edge = state.sort === 'before' ? 'في أول البيت' : 'في آخر البيت';
    $('words-results').innerHTML = res.groups.map((g) => {
      const head = g.key === null ? '' : `<h3 class="group-head"><span>${g.label ? `${side}: «${esc(g.label)}»` : edge}</span><span class="badge">${num(g.rows.length)}</span></h3>`;
      return `<section class="group">${head}<ol class="kwic">${g.rows.map(kwicRowHtml).join('')}</ol></section>`;
    }).join('');
  }

  // --------------------------------------------------------- similar verses

  function renderSimilar() {
    const n = verseNumber(state.sv);
    const key = [n, shown.similar].join('\u0000');
    if (drawn.similar === key) return;
    drawn.similar = key;
    $('similar-more').hidden = true;
    $('similar-empty').hidden = !!n;
    $('similar-summary').hidden = !n;
    if (!n) {
      $('similar-source').innerHTML = '';
      $('similar-results').innerHTML = '';
      return;
    }
    ngrams = ngrams || M.buildIndex(corpus);
    const src = corpus.verses[n - 1];
    const sims = M.similarVerses(corpus, ngrams, src.index);
    const srcRanges = sims.flatMap((s) => s.runs.flatMap((r) => S.spanRanges(src, r.i, r.i + r.len)));
    $('similar-source').innerHTML = verseHtml(src, { ranges: srcRanges, meta: true });
    $('similar-summary').textContent = sims.length
      ? `أبيات تشترك معه في كلمتين متتاليتين أو أكثر: ${count(sims.length, 'verse')}، الأقرب أولًا.`
      : 'لا يشترك هذا البيت مع غيره في كلمتين متتاليتين.';
    $('similar-results').innerHTML = sims.slice(0, shown.similar).map((s) => {
      const v = corpus.verses[s.verse];
      const ranges = s.runs.flatMap((r) => S.spanRanges(v, r.j, r.j + r.len));
      const shared = [...new Set(s.runs.map((r) => src.words.slice(r.i, r.i + r.len).map((w) => C.wordText(src, w)).join(' ')))];
      const extra = `<span class="vmeta shared">المشترك: ${shared.map((t) => `«${esc(t)}»`).join('، ')}</span>`;
      return verseHtml(v, { ranges, meta: true, extra });
    }).join('');
    $('similar-more').hidden = sims.length <= shown.similar;
  }

  // ------------------------------------------------------------- verse sheet

  // Half-verse with each word as a toggle button for selecting words to search.
  function tappableHtml(v, half, readerWords) {
    const text = v.halves[half];
    let out = '';
    let pos = 0;
    v.words.forEach((w, i) => {
      if (w.half !== half) return;
      const word = esc(text.slice(w.s, w.e));
      const sel = !!selection && selection.verse === v.index && selection.words.has(i);
      const cls = 'w' + (readerWords.has(i) ? ' qari' : '') + (sel ? ' sel' : '');
      out += esc(text.slice(pos, w.s)) + `<button type="button" class="${cls}" data-i="${i}" aria-pressed="${sel}">${word}</button>`;
      pos = w.e;
    });
    return out + esc(text.slice(pos));
  }

  function drawDialog() {
    const v = corpus.verses[context.center];
    $('dialog-title').textContent = `البيت ${num(v.number)}`;
    $('dialog-bab').textContent = corpus.babs[v.bab].name;
    let html = '';
    for (let k = context.from; k < context.to; k++) {
      const u = corpus.verses[k];
      const bab = corpus.babs[u.bab];
      if (k === bab.start) html += `<li class="bab-title">${esc(bab.name)}</li>`;
      const readerWords = new Set(readers.readerSpans(u).flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i)));
      html += `<li class="bayt-row${k === context.center ? ' current' : ''}" data-ctx="${k}">
  <span class="vnum">${num(u.number)}</span>
  <div class="bayt"><span class="sadr">${tappableHtml(u, 0, readerWords)}</span><span class="ajuz">${tappableHtml(u, 1, readerWords)}</span></div>
</li>`;
    }
    $('dialog-verses').innerHTML = html;
    renderSheetSharh();
    document.querySelector('[data-expand=before]').hidden = context.from === 0;
    document.querySelector('[data-expand=after]').hidden = context.to === corpus.verses.length;
    for (const b of all('[data-nav]')) {
      const to = context.center + Number(b.dataset.nav);
      b.disabled = to < 0 || to >= corpus.verses.length;
    }
  }

  // The commentary on the sheet's verse, under the verses.
  function renderSheetSharh() {
    $('sheet-sharh').hidden = !matn.sharh;
    if (!matn.sharh) return;
    ensureSharh();
    $('sheet-sharh-title').textContent = `${matn.sharh.title} · ${sharh ? groupLabel(sharh.group[context.center]) : `البيت ${num(context.center + 1)}`}`;
    $('sheet-sharh-body').innerHTML = sharh ? sharhHtml(context.center) : '<p class="sharh-none">جارٍ تحميل الشرح…</p>';
  }

  function renderDialog() {
    const dlg = $('verse-dialog');
    const n = verseNumber(state.v);
    if (!n) {
      context = null;
      clearSelection();
      if (dlg.open) dlg.close();
      return;
    }
    const i = n - 1;
    if (!context || context.center !== i) {
      context = { center: i, from: Math.max(0, i - 3), to: Math.min(corpus.verses.length, i + 4), scrolled: false };
      clearSelection();
      drawDialog();
    }
    if (!dlg.open) dlg.showModal();
    if (!context.scrolled) {
      context.scrolled = true;
      dlg.querySelector('.current').scrollIntoView({ block: 'center' });
    }
  }

  // ------------------------------------------------------ word selection

  function setSelected(btn, on) {
    btn.classList.toggle('sel', on);
    btn.setAttribute('aria-pressed', String(on));
  }

  function clearSelection() {
    for (const b of $('verse-dialog').querySelectorAll('.w.sel')) setSelected(b, false);
    selection = null;
    renderSelection();
  }

  // Tapping words selects them, within one verse; a word in another verse
  // starts a new selection.
  function toggleWord(btn) {
    const verse = Number(btn.closest('[data-ctx]').dataset.ctx);
    const i = Number(btn.dataset.i);
    if (!selection || selection.verse !== verse) {
      clearSelection();
      selection = { verse, words: new Set(), text: '' };
    }
    const on = !selection.words.has(i);
    if (on) selection.words.add(i);
    else selection.words.delete(i);
    setSelected(btn, on);
    renderSelection();
  }

  // What can be done with n picked words.
  function selectionActions(n, consecutive) {
    if (n === 1) return [['words', 'مواضع الكلمة'], ['word', 'بحث']];
    const acts = [];
    if (consecutive) acts.push(['phrase', 'بحث عن العبارة']);
    if (n === 2) acts.push(['two', 'كلمتان في بيت']);
    return acts;
  }

  function renderSelection() {
    const idx = selection ? [...selection.words].sort((a, b) => a - b) : [];
    $('selection').hidden = !idx.length;
    $('sheet-hint').hidden = idx.length > 0;
    document.querySelector('.sheet-foot').setAttribute('data-selecting', String(idx.length > 0));
    if (!idx.length) return;
    const v = corpus.verses[selection.verse];
    const words = idx.map((i) => C.wordText(v, v.words[i]));
    const consecutive = idx.every((i, k) => k === 0 || i === idx[k - 1] + 1);
    selection.text = words.join(' ');
    $('selection-words').textContent = consecutive ? selection.text : words.join(' … ');
    const acts = selectionActions(idx.length, consecutive);
    $('selection-actions').innerHTML = acts.length
      ? acts.map(([act, label], k) => `<button type="button" class="btn${k === 0 ? ' primary' : ''}" data-act="${act}">${label}</button>`).join('')
      : '<p class="hint">للعبارة اختر كلمات متتالية، أو اختر كلمتين فقط.</p>';
  }

  function runSelection(act) {
    const q = selection.text;
    // Replace the sheet's history entry, so back returns to where it was opened.
    dialogPushed = false;
    if (act === 'words') setState({ tab: 'words', w: q, v: '' });
    else {
      shown.search = PAGE.search;
      setState({ tab: 'search', q, mode: act, bab: '-1', v: '' });
    }
    window.scrollTo(0, 0);
  }

  function openVerse(index) {
    dialogPushed = true;
    setState({ v: String(corpus.verses[index].number) }, true);
  }

  function closeDialog() {
    if (dialogPushed) {
      dialogPushed = false;
      history.back();
    } else setState({ v: '' });
  }

  let toastTimer = 0;
  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    // A popover sits above the modal sheet; without popover support, unhide.
    if (el.showPopover) {
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    } else el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidePopover ? el.hidePopover() : (el.hidden = true)), 1800);
  }

  async function copyVerse() {
    const v = corpus.verses[context.center];
    const text = `${v.halves[0]} * ${v.halves[1]}\n(${matn.known}، البيت ${num(v.number)})`;
    try {
      await navigator.clipboard.writeText(text);
      toast('نُسخ البيت');
    } catch (e) {
      toast('تعذّر النسخ');
    }
  }

  // ------------------------------------------------------------------ events

  $('moton').addEventListener('click', (e) => {
    const card = e.target.closest('.matn-card.ready');
    if (!card) return;
    const btn = e.target.closest('[data-open]');
    openMatn(card.dataset.m, btn ? btn.dataset.open : 'search');
  });
  $('to-home').addEventListener('click', goHome);
  $('brand').addEventListener('click', (e) => {
    e.preventDefault();
    goHome();
  });
  if ($('toast').showPopover) $('toast').hidden = false; // popover hides it until shown

  for (const b of all('[data-tab]')) {
    b.addEventListener('click', () => {
      if (state.tab === b.dataset.tab) return window.scrollTo({ top: 0, behavior: 'smooth' });
      setState({ tab: b.dataset.tab }, true);
      window.scrollTo(0, 0);
    });
  }
  for (const f of all('form')) {
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      document.activeElement.blur(); // hide the on-screen keyboard
    });
  }
  for (const b of all('[data-clear]')) {
    b.addEventListener('click', () => {
      setState({ [b.dataset.clear]: '' });
      $(b.dataset.clear).focus();
    });
  }

  $('q').addEventListener('input', (e) => {
    shown.search = PAGE.search;
    setState({ q: e.target.value });
  });
  for (const r of all('input[name=mode]')) {
    r.addEventListener('change', () => {
      shown.search = PAGE.search;
      setState({ mode: r.value });
    });
  }
  for (const c of all('.prefixes')) {
    c.addEventListener('change', () => setState({ pre: c.checked ? '1' : '0' }));
  }
  $('bab').addEventListener('change', (e) => {
    shown.search = PAGE.search;
    setState({ bab: e.target.value });
  });
  $('search-more').addEventListener('click', () => {
    shown.search += PAGE.search;
    render();
  });

  function showBab(i) {
    setState({ rb: String(i) });
    window.scrollTo(0, 0);
  }
  $('read-bab').addEventListener('change', (e) => showBab(Number(e.target.value)));
  $('read-prev').addEventListener('click', () => showBab(Number(state.rb) - 1));
  $('read-next').addEventListener('click', () => showBab(Number(state.rb) + 1));

  $('w').addEventListener('input', (e) => setState({ w: e.target.value }));
  for (const r of all('input[name=sort]')) r.addEventListener('change', () => setState({ sort: r.value }));
  $('ctx').addEventListener('change', (e) => setState({ ctx: e.target.value }));

  $('sv').addEventListener('input', (e) => {
    shown.similar = PAGE.similar;
    setState({ sv: e.target.value });
  });
  for (const b of all('.step')) {
    b.addEventListener('click', () => {
      const n = (verseNumber(state.sv) || 0) + Number(b.dataset.step);
      shown.similar = PAGE.similar;
      setState({ sv: String(Math.min(corpus.verses.length, Math.max(1, n))) });
    });
  }
  $('similar-more').addEventListener('click', () => {
    shown.similar += PAGE.similar;
    render();
  });

  // Example chips run their search; verses and occurrence rows open the verse sheet.
  function runChip(d) {
    if (d.q !== undefined) {
      shown.search = PAGE.search;
      setState({ q: d.q, mode: d.mode });
    } else if (d.w !== undefined) setState({ w: d.w });
    else {
      shown.similar = PAGE.similar;
      setState({ sv: d.sv });
    }
  }
  document.querySelector('main').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-q], [data-w], [data-sv]');
    if (chip) return runChip(chip.dataset);
    const item = e.target.closest('[data-v]');
    if (item) openVerse(Number(item.dataset.v));
  });
  document.querySelector('main').addEventListener('keydown', (e) => {
    const item = e.target.closest('[data-v]');
    if (item && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openVerse(Number(item.dataset.v));
    }
  });

  const dlg = $('verse-dialog');
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) return closeDialog(); // backdrop
    const word = e.target.closest('.w');
    if (word) return toggleWord(word);
    const act = e.target.closest('[data-act]');
    if (act) runSelection(act.dataset.act);
  });
  $('selection-clear').addEventListener('click', clearSelection);
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeDialog();
  });
  dlg.querySelector('.close').addEventListener('click', closeDialog);
  for (const b of all('[data-nav]')) {
    b.addEventListener('click', () => {
      const to = context.center + Number(b.dataset.nav);
      if (to >= 0 && to < corpus.verses.length) setState({ v: String(to + 1) });
    });
  }
  $('dialog-similar').addEventListener('click', () => {
    const sv = String(corpus.verses[context.center].number);
    dialogPushed = false;
    shown.similar = PAGE.similar;
    setState({ tab: 'similar', sv, v: '' });
    window.scrollTo(0, 0);
  });
  $('dialog-copy').addEventListener('click', copyVerse);
  for (const b of all('[data-expand]')) {
    b.addEventListener('click', () => {
      const before = b.dataset.expand === 'before';
      const height = dlg.scrollHeight;
      if (before) context.from = Math.max(0, context.from - 5);
      else context.to = Math.min(corpus.verses.length, context.to + 5);
      drawDialog();
      if (before) dlg.scrollTop += dlg.scrollHeight - height; // keep the view steady
    });
  }

  const settings = $('settings-dialog');
  $('open-settings').addEventListener('click', () => settings.showModal());
  settings.querySelector('.close').addEventListener('click', () => settings.close());
  settings.addEventListener('click', (e) => { if (e.target === settings) settings.close(); });
  for (const r of all('input[name=size]')) r.addEventListener('change', () => setPref('size', r.value));
  for (const r of all('input[name=theme]')) r.addEventListener('change', () => setPref('theme', r.value));
  $('qari').addEventListener('change', (e) => setPref('qari', e.target.checked));
  $('read-sharh').addEventListener('change', (e) => {
    setPref('sharh', e.target.checked);
    render();
  });

  window.addEventListener('popstate', () => {
    state = readState();
    if (!state.v) dialogPushed = false;
    render();
  });

  applyPrefs();
  render();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
