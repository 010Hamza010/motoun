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
  const store = window.ShatStore.createStore(storageOrNull());
  const MOTON = window.MOTON;
  let matn = null; // registry entry of the open matn
  let corpus = null; // its indexed verses
  let readers = R.createReaders();
  let loading = null; // id of a matn whose data file is being fetched
  let sharh = null; // the open matn's commentary {title, author, notes: [[paragraphs] per verse], group}
  let sharhLoading = false;
  let rumuz = null; // the open matn's رموز: [[half, s, e], …] per verse, null where no source covers it
  const others = new Map(); // other moton opened for comparison: id -> {entry, corpus, readers, cache, index}
  const otherLoading = new Set();
  const crossCache = new Map(); // 'a|b' -> crossPairs(a, b)

  const TABS = ['read', 'search', 'words', 'similar', 'saved'];
  const TAB_NAMES = { read: 'المتن', search: 'بحث', words: 'المواضع', similar: 'المتشابه', saved: 'المحفوظ' };
  const SORTS = ['after', 'before', 'order'];
  const PAGE = { search: 50, similar: 20 };
  const DEFAULTS = { m: '', tab: 'search', rb: '0', q: '', mode: 'auto', pre: '1', bab: '-1', w: '', sort: 'after', ctx: '3', sv: '', cmp: '', v: '' };
  const PLACEHOLDERS = { auto: 'اكتب كلمة أو عبارة', word: 'اكتب كلمة', part: 'اكتب جزءًا من كلمة', phrase: 'اكتب عبارة', two: 'اكتب كلمتين' };
  const MODE_NAMES = { auto: 'تلقائي', word: 'كلمة', part: 'جزء كلمة', phrase: 'عبارة', two: 'كلمتان في بيت' };
  // How the summary line names what was searched: «بحث عن «سما» كلمةً كاملة».
  const MODE_AS = { word: 'كلمةً كاملة', part: 'جزءًا من كلمة', phrase: 'عبارةً متصلة', two: 'كلمتين في بيت واحد' };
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
    verseIn: ['بيت واحد', 'بيتين', 'أبيات', 'بيتًا', 'بيت'], // after «في»: «موضعان في بيتين»
    bab: ['باب واحد', 'بابان', 'أبواب', 'بابًا', 'باب'],
    pair: ['زوج واحد', 'زوجان', 'أزواج', 'زوجًا', 'زوج'],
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

  function storageOrNull() {
    try {
      return window.localStorage || null;
    } catch (e) {
      return null; // access itself can throw when storage is blocked
    }
  }

  // ------------------------------------------------------------ preferences

  // v2: the default theme became light. Prefs saved before it stored the
  // old default 'auto' along with any other setting, so that 'auto' is read
  // as light once; choosing «تلقائي» again is kept from then on.
  function loadPrefs() {
    const p = { v: 2, size: 'm', theme: 'light', qari: true, ramz: true, sharh: false };
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
      if (!saved.v && saved.theme === 'auto') saved.theme = 'light';
      Object.assign(p, saved, { v: 2 });
    } catch (e) { /* private mode or blocked storage: keep defaults */ }
    return p;
  }

  // Whether the page shows dark now: chosen, or on auto from the system.
  const isDark = () => prefs.theme === 'dark'
    || (prefs.theme === 'auto' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);

  function applyPrefs() {
    const root = document.documentElement;
    root.setAttribute('data-size', prefs.size);
    root.setAttribute('data-qari', prefs.qari ? 'on' : 'off');
    root.setAttribute('data-ramz', prefs.ramz ? 'on' : 'off');
    if (prefs.theme === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', prefs.theme);
    // Browser/status bar color: follow the chosen theme, or each meta's media query on auto.
    for (const m of all('meta[name=theme-color]')) {
      const own = m.media.includes('dark') ? 'dark' : 'light';
      m.content = THEME_COLORS[prefs.theme === 'auto' ? own : prefs.theme];
    }
    for (const r of all('input[name=size]')) r.checked = r.value === prefs.size;
    for (const r of all('input[name=theme]')) r.checked = r.value === prefs.theme;
    // The header button: a moon to go dark, a sun to come back.
    const dark = isDark();
    const toggle = $('theme-toggle');
    toggle.setAttribute('aria-pressed', String(dark));
    toggle.setAttribute('aria-label', dark ? 'الوضع الفاتح' : 'الوضع الداكن');
    toggle.querySelector('use').setAttribute('href', dark ? '#i-sun' : '#i-moon');
    $('qari').checked = prefs.qari;
    $('ramz').checked = prefs.ramz;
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
    if (state.cmp && !compareEntry()) state.cmp = DEFAULTS.cmp; // unknown, not ready, or the open matn itself
    showView('matn');
    const bab = corpus.babs[Number(state.rb)];
    store.setResume(matn.id, { tab: state.tab, rb: state.rb, bab: bab ? bab.name : '' });
    for (const t of TABS) {
      $('tab-' + t).setAttribute('aria-selected', String(state.tab === t));
      $('panel-' + t).hidden = state.tab !== t;
    }
    syncControls();
    if (state.tab === 'read') renderRead();
    else if (state.tab === 'search') renderSearch();
    else if (state.tab === 'words') renderWords();
    else if (state.tab === 'similar') renderSimilar();
    else renderSaved();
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
    set($('cmp'), state.cmp);
    $('q').placeholder = PLACEHOLDERS[state.mode];
    $('search-mode-name').textContent = state.mode === 'auto' ? '' : MODE_NAMES[state.mode];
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
    $('brand-title').textContent = landing ? 'مُتقِن' : matn.title;
    $('brand-sub').textContent = landing ? 'البحث في المتون ومقارنة المتشابه' : `متن ${matn.known} · البحث والمتشابه`;
    document.title = landing ? 'مُتقِن · بحث المتون ومقارنة المتشابه' : `${matn.known} · مُتقِن`;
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
    fetchData(entry, () => {
      loading = null;
      if (state.m === entry.id) render();
    }, () => {
      loading = null;
      toast('تعذّر تحميل المتن');
      setState(resetState());
    });
  }

  function fetchData(entry, ok, fail) {
    loadScript(entry.data, () => (window.MATN_DATA && window.MATN_DATA[entry.id] ? ok() : fail()), fail);
  }

  // The matn chosen in «قارن مع», if it is a ready matn other than the open one.
  function compareEntry() {
    return state.cmp !== matn.id && MOTON.find((x) => x.id === state.cmp && x.status === 'ready');
  }

  // Another matn's verses, for comparing with the open one; null while loading.
  function otherText(entry) {
    if (others.has(entry.id)) return others.get(entry.id);
    const data = window.MATN_DATA && window.MATN_DATA[entry.id];
    if (data) {
      const corpus = C.buildCorpus(data);
      const t = { entry, corpus, readers: R.createReaders(entry.readers), cache: new Map(), index: M.buildIndex(corpus) };
      others.set(entry.id, t);
      return t;
    }
    if (!otherLoading.has(entry.id)) {
      otherLoading.add(entry.id);
      fetchData(entry, () => {
        otherLoading.delete(entry.id);
        delete drawn.similar;
        render();
      }, () => {
        otherLoading.delete(entry.id);
        toast('تعذّر تحميل المتن');
        setState({ cmp: DEFAULTS.cmp });
      });
    }
    return null;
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

  // The رموز are a small separate file, fetched with the matn; verses show
  // uncolored until it arrives.
  let rumuzLoading = false;
  function ensureRumuz() {
    if (rumuz || rumuzLoading || !matn.rumuz) return;
    rumuzLoading = true;
    const id = matn.id;
    loadScript(matn.rumuz.data, () => {
      rumuzLoading = false;
      if (!matn || matn.id !== id || !(window.MATN_RUMUZ && window.MATN_RUMUZ[id])) return;
      rumuz = window.MATN_RUMUZ[id];
      for (const k of Object.keys(drawn)) if (k !== 'landing') delete drawn[k];
      render();
      if (context) drawDialog();
    }, () => {
      rumuzLoading = false;
    });
  }

  // Ranges of a verse's رموز in one half; a verse of another matn uses that
  // matn's رموز if they are already loaded.
  function ramzRanges(v, half, other) {
    const list = other ? (window.MATN_RUMUZ || {})[other.entry.id] : rumuz;
    const r = list && list[v.index];
    return r ? r.filter((x) => x[0] === half).map((x) => ({ half, s: x[1], e: x[2] })) : [];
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
    rumuz = (window.MATN_RUMUZ && window.MATN_RUMUZ[entry.id]) || null;
    ensureRumuz();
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
    // Each example names its kind of search, so the chips teach the modes.
    $('search-examples').innerHTML = chips('جرّب:', (ex.search || []).map(([q, mode]) =>
      `<button type="button" class="chip" data-q="${esc(q)}" data-mode="${mode}">${esc(q)}<small>${MODE_NAMES[mode]}</small></button>`));
    $('words-examples').innerHTML = chips('جرّب:', (ex.words || []).map((w) =>
      `<button type="button" class="chip" data-w="${esc(w)}">${esc(w)}</button>`));
    $('cmp').innerHTML = '<option value="">في المتن نفسه</option>' + MOTON
      .filter((x) => x.status === 'ready' && x.id !== entry.id)
      .map((x) => `<option value="${x.id}">مع ${esc(x.known)}</option>`).join('');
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
    renderResume();
    if (drawn.landing) return;
    drawn.landing = true;
    $('moton').innerHTML = MOTON.map(matnCardHtml).join('');
  }

  // «تابع»: back to the last matn, tab and bab read.
  function renderResume() {
    const m = store.lastMatn();
    const entry = MOTON.find((x) => x.id === m && x.status === 'ready');
    const pos = entry && store.position(m);
    $('resume').hidden = !pos || !TABS.includes(pos.tab);
    if ($('resume').hidden) return;
    const where = [TAB_NAMES[pos.tab]];
    if (pos.tab === 'read' && pos.bab) where.push(pos.bab);
    $('resume-title').textContent = entry.known;
    $('resume-where').textContent = where.join(' · ');
  }

  // A matn opens on the bab it was last read at.
  function openMatn(id, tab) {
    const pos = store.position(id);
    setState(Object.assign(resetState(), { m: id, tab, rb: pos && pos.rb ? String(pos.rb) : DEFAULTS.rb }), true);
    window.scrollTo(0, 0);
  }

  function goHome() {
    setState(resetState(), true);
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------------ verses

  // other: a text from otherText() when v is a verse of another matn.
  function readerRanges(v, other) {
    const cache = other ? other.cache : readerCache;
    if (!cache.has(v.index)) cache.set(v.index, (other ? other.readers : readers).readerRanges(v));
    return cache.get(v.index);
  }

  function halfHtml(v, half, ranges, other) {
    const layers = [
      { cls: 'hl', ranges: ranges.filter((r) => r.half === half) },
      { cls: 'qari', ranges: readerRanges(v, other).filter((r) => r.half === half) },
      { cls: 'ramz', ranges: ramzRanges(v, half, other) },
    ];
    return S.segments(v.halves[half], layers).map((seg) => {
      const text = esc(seg.text);
      const cls = seg.cls.filter((c) => c !== 'hl').join(' ');
      if (seg.cls.includes('hl')) return `<mark${cls ? ` class="${cls}"` : ''}>${text}</mark>`;
      return cls ? `<span class="${cls}">${text}</span>` : text;
    }).join('');
  }

  // opts: {ranges, meta: show the bab under the verse (after the matn's name
  // with `named`), extra: html after it, other: v is a verse of this other
  // text, cls: extra row class}
  function verseHtml(v, opts) {
    opts = opts || {};
    const ranges = opts.ranges || [];
    const o = opts.other;
    const bab = (o ? o.corpus : corpus).babs[v.bab].name;
    const named = opts.named || o ? `${(o ? o.entry : matn).known} · ` : '';
    const meta = opts.meta ? `<span class="vmeta">${esc(named + bab)}</span>` : '';
    const at = o ? `data-om="${o.entry.id}" data-ov="${v.index}"` : `data-v="${v.index}"`;
    const cls = (opts.cls ? ' ' + opts.cls : '') + (store.isSaved((o ? o.entry : matn).id, v.number) ? ' saved' : '');
    return `<li class="bayt-row${cls}" ${at} tabindex="0">
  <span class="vnum">${num(v.number)}</span>
  <div class="bayt"><span class="sadr">${halfHtml(v, 0, ranges, o)}</span><span class="ajuz">${halfHtml(v, 1, ranges, o)}</span></div>${meta}${opts.extra || ''}
</li>`;
  }

  const sharedHtml = (src, runs) => {
    const shared = [...new Set(runs.map((r) => src.words.slice(r.i, r.i + r.len).map((w) => C.wordText(src, w)).join(' ')))];
    return `<span class="vmeta shared">المشترك: ${shared.map((t) => `«${esc(t)}»`).join('، ')}</span>`;
  };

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
    $('search-summary').textContent = empty ? '' : searchSummary(res);
    $('search-results').innerHTML = pageHtml(res.results.slice(0, shown.search).map((r) => ({ v: corpus.verses[r.verse], ranges: r.ranges })));
    $('search-more').hidden = res.results.length <= shown.search;
  }

  // One line saying what was searched and how, so the modes explain
  // themselves; with 'auto', also when the first choice found nothing.
  function searchSummary(res) {
    if (res.error) return ERRORS[res.error];
    const q = `«${S.queryWords(state.q).length ? state.q.trim().replace(/\s+/g, ' ') : ''}»`;
    const where = state.bab !== '-1' ? ' في هذا الباب' : '';
    const found = res.mode === 'two'
      ? count(res.results.length, 'verse')
      : `${count(res.total, 'place')} في ${count(res.results.length, 'verseIn')}`;
    if (!res.results.length) {
      const hint = state.mode === 'auto' ? '' : ' جرّب «تلقائي» من خيارات البحث.';
      return `لا توجد نتائج لـ${q}${where}.${hint}`;
    }
    if (res.fallback === 'word') return `لا توجد ${q} كلمةً كاملة${where}، وهذه مواضعها جزءًا من كلمة: ${found}`;
    if (res.fallback === 'phrase') return `لا توجد العبارة ${q} متصلة${where}، وهذه أبيات فيها الكلمتان: ${found}`;
    return `بحث عن ${q} ${MODE_AS[res.mode]}${where}: ${found}`;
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
    else if (!empty) summary = `${count(res.rows.length, 'place')} في ${count(new Set(res.rows.map((r) => r.verse)).size, 'verseIn')}`;
    $('words-summary').textContent = summary;

    const side = state.sort === 'before' ? 'قبلها' : 'بعدها';
    const edge = state.sort === 'before' ? 'في أول البيت' : 'في آخر البيت';
    $('words-results').innerHTML = res.groups.map((g) => {
      const head = g.key === null ? '' : `<h3 class="group-head"><span>${g.label ? `${side}: «${esc(g.label)}»` : edge}</span><span class="badge">${num(g.rows.length)}</span></h3>`;
      return `<section class="group">${head}<ol class="kwic">${g.rows.map(kwicRowHtml).join('')}</ol></section>`;
    }).join('');
  }

  // --------------------------------------------------------- similar verses

  // Similar verses in the open matn, or with «قارن مع» in another one; with
  // another matn and no verse picked, the closest pairs between the two.
  function renderSimilar() {
    const n = verseNumber(state.sv);
    const cmp = compareEntry();
    const other = cmp ? otherText(cmp) : null;
    const key = [n, state.cmp, !!other, shown.similar].join('\u0000');
    if (drawn.similar === key) return;
    drawn.similar = key;
    $('similar-more').hidden = true;
    $('similar-empty').hidden = !!n || !!cmp;
    $('similar-summary').hidden = !n && !cmp;
    $('similar-source').innerHTML = '';
    $('similar-results').innerHTML = '';
    if (cmp && !other) {
      $('similar-summary').textContent = `جارٍ تحميل ${cmp.known}…`;
      return;
    }
    if (!n) return cmp ? renderPairs(other) : undefined;

    const target = other ? other.corpus : corpus;
    const index = other ? other.index : (ngrams = ngrams || M.buildIndex(corpus));
    const src = corpus.verses[n - 1];
    const sims = M.similarVerses(corpus, index, src.index, target);
    const srcRanges = sims.flatMap((s) => s.runs.flatMap((r) => S.spanRanges(src, r.i, r.i + r.len)));
    $('similar-source').innerHTML = verseHtml(src, { ranges: srcRanges, meta: true, named: !!other });
    const where = other ? `من ${cmp.known} ` : '';
    $('similar-summary').textContent = sims.length
      ? `أبيات ${where}تشترك معه في كلمتين متتاليتين أو أكثر: ${count(sims.length, 'verse')}، الأقرب أولًا.`
      : `لا يشترك هذا البيت مع ${other ? `أبيات ${cmp.known}` : 'غيره'} في كلمتين متتاليتين.`;
    $('similar-results').innerHTML = sims.slice(0, shown.similar).map((s) => {
      const v = target.verses[s.verse];
      const ranges = s.runs.flatMap((r) => S.spanRanges(v, r.j, r.j + r.len));
      return verseHtml(v, { ranges, meta: true, other, extra: sharedHtml(src, s.runs) });
    }).join('');
    $('similar-more').hidden = sims.length <= shown.similar;
  }

  // The closest verse pairs between the open matn and another, each pair as
  // the open matn's verse over the other's.
  function renderPairs(other) {
    const k = matn.id + '|' + other.entry.id;
    if (!crossCache.has(k)) crossCache.set(k, M.crossPairs(corpus, other.corpus, other.index));
    const pairs = crossCache.get(k);
    $('similar-summary').textContent = pairs.length
      ? `أبيات متشابهة بين ${matn.known} و${other.entry.known}: ${count(pairs.length, 'pair')}، الأقرب أولًا. اختر رقم بيت لمقارنته وحده.`
      : `لا تشترك أبيات ${matn.known} و${other.entry.known} في كلمتين متتاليتين.`;
    $('similar-results').innerHTML = pairs.slice(0, shown.similar).map((p) => {
      const a = corpus.verses[p.a];
      const b = other.corpus.verses[p.b];
      return verseHtml(a, { ranges: p.runs.flatMap((r) => S.spanRanges(a, r.i, r.i + r.len)), meta: true, named: true, cls: 'pair-a' })
        + verseHtml(b, { ranges: p.runs.flatMap((r) => S.spanRanges(b, r.j, r.j + r.len)), meta: true, other, cls: 'pair-b', extra: sharedHtml(a, p.runs) });
    }).join('');
    $('similar-more').hidden = pairs.length <= shown.similar;
  }

  // A verse of the compared matn opens in its own matn, compared back with
  // this one, with its verse sheet on top.
  function openOther(id, index) {
    const n = String(index + 1);
    dialogPushed = false; // closing the sheet stays in that matn
    setState(Object.assign(resetState(), { m: id, tab: 'similar', sv: n, cmp: matn.id, v: n }), true);
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------ saved verses

  function renderSaved() {
    const items = store.list(matn.id).filter((it) => it.n <= corpus.verses.length);
    const key = JSON.stringify(items);
    if (drawn.saved === key) return;
    drawn.saved = key;
    $('saved-empty').hidden = items.length > 0;
    const noted = items.filter((it) => it.note.trim()).length;
    $('saved-summary').textContent = items.length
      ? `المحفوظ: ${count(items.length, 'verse')}${noted ? ` · بملاحظة: ${num(noted)}` : ''}`
      : '';
    $('saved-results').innerHTML = pageHtml(items.map((it) => ({
      v: corpus.verses[it.n - 1],
      extra: it.note.trim() ? `<p class="saved-note">${esc(it.note)}</p>` : '',
    })));
  }

  function exportSaved() {
    const data = store.exportData();
    if (!data.items.length) return toast('لا محفوظات لتصديرها');
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `moton-saved-${data.exported.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`صُدّر ${count(data.items.length, 'verse')}`);
  }

  async function importSaved(file) {
    try {
      const res = store.importData(JSON.parse(await file.text()));
      savedChanged();
      toast(res.added || res.updated
        ? `أُضيف ${num(res.added)} وحُدّث ${num(res.updated)}`
        : 'لا جديد في الملف');
    } catch (e) {
      toast('الملف ليس ملف محفوظات من هذا التطبيق');
    }
  }

  // Saved marks show in every list: redraw them all.
  function savedChanged() {
    for (const k of Object.keys(drawn)) if (k !== 'landing') delete drawn[k];
    render();
  }

  // ------------------------------------------------------------- verse sheet

  // Half-verse with each word as a toggle button for selecting words to search.
  function tappableHtml(v, half, readerWords) {
    const text = v.halves[half];
    const ramz = ramzRanges(v, half);
    let out = '';
    let pos = 0;
    v.words.forEach((w, i) => {
      if (w.half !== half) return;
      // The word, with its ramz letters colored inside the button.
      const inWord = ramz.filter((r) => r.s < w.e && r.e > w.s).map((r) => ({ s: r.s - w.s, e: r.e - w.s }));
      const word = S.segments(text.slice(w.s, w.e), [{ cls: 'ramz', ranges: inWord }])
        .map((seg) => (seg.cls.length ? `<span class="ramz">${esc(seg.text)}</span>` : esc(seg.text))).join('');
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
    renderSheetSave();
    renderSheetSharh();
    document.querySelector('[data-expand=before]').hidden = context.from === 0;
    document.querySelector('[data-expand=after]').hidden = context.to === corpus.verses.length;
    for (const b of all('[data-nav]')) {
      const to = context.center + Number(b.dataset.nav);
      b.disabled = to < 0 || to >= corpus.verses.length;
    }
  }

  // «حفظ» and, for a saved verse, its note.
  function renderSheetSave() {
    const n = corpus.verses[context.center].number;
    const it = store.get(matn.id, n);
    const btn = $('dialog-save');
    btn.setAttribute('aria-pressed', String(!!it));
    btn.querySelector('span').textContent = it ? 'محفوظ' : 'حفظ';
    $('sheet-note').hidden = !it;
    const input = $('note-input');
    if (input.value !== (it ? it.note : '')) input.value = it ? it.note : '';
  }

  function toggleSave() {
    const n = corpus.verses[context.center].number;
    const it = store.get(matn.id, n);
    if (it) {
      if (it.note.trim() && typeof confirm === 'function' && !confirm('إزالة البيت من المحفوظ تحذف ملاحظتك عليه. أتريد المتابعة؟')) return;
      store.remove(matn.id, n);
      toast('أُزيل من المحفوظ');
    } else {
      store.save(matn.id, n);
      toast('حُفظ البيت');
    }
    renderSheetSave();
    savedChanged();
    if (!it) $('note-input').focus();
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
  $('cmp').addEventListener('change', (e) => {
    shown.similar = PAGE.similar;
    setState({ cmp: e.target.value });
  });
  $('similar-more').addEventListener('click', () => {
    shown.similar += PAGE.similar;
    render();
  });

  // Example chips run their search; verses and occurrence rows open the verse sheet.
  function runChip(d) {
    if (d.q !== undefined) {
      shown.search = PAGE.search;
      // Left on 'auto' when that searches the same way, so typing next works as usual.
      const auto = S.search(corpus, { q: d.q, mode: 'auto', prefixes: state.pre === '1', bab: -1 }).mode === d.mode;
      setState({ q: d.q, mode: auto ? 'auto' : d.mode });
    } else if (d.w !== undefined) setState({ w: d.w });
    else {
      shown.similar = PAGE.similar;
      setState({ sv: d.sv });
    }
  }
  document.querySelector('main').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-q], [data-w], [data-sv]');
    if (chip) return runChip(chip.dataset);
    const far = e.target.closest('[data-om]');
    if (far) return openOther(far.dataset.om, Number(far.dataset.ov));
    const item = e.target.closest('[data-v]');
    if (item) openVerse(Number(item.dataset.v));
  });
  document.querySelector('main').addEventListener('keydown', (e) => {
    const far = e.target.closest('[data-om]');
    const item = e.target.closest('[data-v]');
    if ((far || item) && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      if (far) openOther(far.dataset.om, Number(far.dataset.ov));
      else openVerse(Number(item.dataset.v));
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
  $('dialog-save').addEventListener('click', toggleSave);
  $('note-input').addEventListener('input', (e) => {
    store.setNote(matn.id, corpus.verses[context.center].number, e.target.value);
    delete drawn.saved; // the sheet stays as it is while typing
  });
  $('saved-export').addEventListener('click', exportSaved);
  $('saved-import').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) importSaved(file);
    e.target.value = ''; // the same file can be picked again
  });
  $('resume').addEventListener('click', () => {
    const m = store.lastMatn();
    const pos = store.position(m);
    setState(Object.assign(resetState(), { m, tab: pos.tab, rb: String(pos.rb || DEFAULTS.rb) }), true);
    window.scrollTo(0, 0);
  });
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
  $('theme-toggle').addEventListener('click', () => setPref('theme', isDark() ? 'light' : 'dark'));
  $('qari').addEventListener('change', (e) => setPref('qari', e.target.checked));
  $('ramz').addEventListener('change', (e) => setPref('ramz', e.target.checked));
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
