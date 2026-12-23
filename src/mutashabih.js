/* Tools for comparing متشابه wording: every occurrence of a word with its
 * neighbours (a concordance), and verses that share consecutive words. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./search.js'), require('./corpus.js'));
  else root.ShatMutashabih = factory(root.ShatSearch, root.ShatCorpus);
})(typeof self !== 'undefined' ? self : this, function (S, C) {
  'use strict';

  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  // opts: {prefixes (default true), context: words per side (default 3),
  //        sort: 'after' (default) | 'before' | 'order'}
  // Sorting by the neighbouring words puts similar wording next to each other;
  // rows are grouped by the nearest neighbour on that side.
  function concordance(corpus, q, opts) {
    opts = opts || {};
    const words = S.queryWords(q);
    if (!words.length) return { rows: [], groups: [], error: null };
    if (words.length !== 1) return { rows: [], groups: [], error: 'oneWord' };
    const ctx = opts.context || 3;
    const sort = opts.sort || 'after';
    const m = S.wordMatcher(words[0], opts.prefixes !== false);

    const rows = [];
    for (const v of corpus.verses) {
      const item = (w) => ({ text: C.wordText(v, w), n: w.n, half: w.half });
      v.words.forEach((w, i) => {
        if (!m(w.n)) return;
        rows.push({
          verse: v.index,
          at: i,
          before: v.words.slice(Math.max(0, i - ctx), i).map(item),
          word: item(w),
          after: v.words.slice(i + 1, i + 1 + ctx).map(item),
        });
      });
    }
    if (sort === 'order') return { rows, groups: [{ key: null, label: null, rows }], error: null };

    const key = sort === 'before'
      ? (r) => r.before.map((w) => w.n).reverse().join(' ')
      : (r) => r.after.map((w) => w.n).join(' ');
    const neighbour = sort === 'before' ? (r) => r.before[r.before.length - 1] : (r) => r.after[0];
    rows.sort((a, b) => cmp(key(a), key(b)) || a.verse - b.verse || a.at - b.at);

    const groups = [];
    for (const r of rows) {
      const nb = neighbour(r);
      const k = nb ? nb.n : '';
      const last = groups[groups.length - 1];
      if (last && last.key === k) last.rows.push(r);
      else groups.push({ key: k, label: nb ? nb.text : null, rows: [r] });
    }
    return { rows, groups, error: null };
  }

  // Index of consecutive word pairs, with an idf weight so rare shared
  // wording ranks above common pairs like «من بعد».
  function buildIndex(corpus) {
    const grams = new Map();
    for (const v of corpus.verses) {
      for (let i = 0; i + 1 < v.words.length; i++) {
        const k = v.words[i].n + ' ' + v.words[i + 1].n;
        if (!grams.has(k)) grams.set(k, []);
        grams.get(k).push([v.index, i]);
      }
    }
    const idf = new Map();
    grams.forEach((list, k) => {
      const df = new Set(list.map((p) => p[0])).size;
      idf.set(k, Math.log(corpus.verses.length / df));
    });
    return { grams, idf };
  }

  // Verses of `target` (default: the same corpus) sharing two or more
  // consecutive words with verse `verseIndex` of `corpus`; `index` is
  // buildIndex(target). Returns [{verse, runs: [{i, j, len}], maxLen, score}],
  // best first, where a run is words [i, i+len) of the given verse = words
  // [j, j+len) of `verse` in the target.
  function similarVerses(corpus, index, verseIndex, target) {
    target = target || corpus;
    const A = corpus.verses[verseIndex].words;
    const found = new Map();
    for (let i = 0; i + 1 < A.length; i++) {
      for (const [u, j] of index.grams.get(A[i].n + ' ' + A[i + 1].n) || []) {
        if (target === corpus && u === verseIndex) continue;
        const B = target.verses[u].words;
        if (i > 0 && j > 0 && A[i - 1].n === B[j - 1].n) continue; // inside a longer run
        let len = 2;
        while (i + len < A.length && j + len < B.length && A[i + len].n === B[j + len].n) len++;
        let score = 0;
        for (let k = 0; k + 1 < len; k++) score += index.idf.get(A[i + k].n + ' ' + A[i + k + 1].n);
        if (!found.has(u)) found.set(u, { verse: u, runs: [], maxLen: 0, score: 0 });
        const e = found.get(u);
        e.runs.push({ i, j, len });
        e.maxLen = Math.max(e.maxLen, len);
        e.score += score;
      }
    }
    return Array.from(found.values()).sort((a, b) => b.score - a.score || b.maxLen - a.maxLen || a.verse - b.verse);
  }

  // The most similar verse pairs between two moton: every verse of `a` with
  // each verse of `b` it shares consecutive words with (`index` is
  // buildIndex(b)). Returns [{a, b, runs, maxLen, score}], best first.
  function crossPairs(a, b, index) {
    const pairs = [];
    for (const v of a.verses) {
      for (const s of similarVerses(a, index, v.index, b)) {
        pairs.push({ a: v.index, b: s.verse, runs: s.runs, maxLen: s.maxLen, score: s.score });
      }
    }
    return pairs.sort((x, y) => y.score - x.score || y.maxLen - x.maxLen || x.a - y.a || x.b - y.b);
  }

  return { concordance, buildIndex, similarVerses, crossPairs };
});
