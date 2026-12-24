/* Search modes over the corpus. Results carry highlight ranges on the
 * original half-verse text: {half: 0 (sadr) | 1 (ajuz), s, e}. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./normalize.js'));
  else root.ShatSearch = factory(root.ShatNormalize);
})(typeof self !== 'undefined' ? self : this, function (N) {
  'use strict';

  const MODES = ['auto', 'word', 'part', 'phrase', 'two'];

  function queryWords(q) {
    return N.tokenize(q || '').map((t) => t.n);
  }

  // Exact match for one normalized query word. With `prefixes`, also the word
  // with attached و/ف, then ب/ك/ل, then ال; ل + ال is written لل (للناس، لله).
  function wordMatcher(word, prefixes) {
    if (!prefixes) return (n) => n === word;
    let alts;
    if (word.length > 2 && word.startsWith('ال')) {
      const base = word.slice(2);
      alts = ['[وف]?[بك]?ال' + base, '[وف]?لل' + base];
      if (base[0] === 'ل') alts.push('[وف]?ل' + base); // الليل → لليل، الله → لله
    } else {
      alts = ['[وف]?[بكل]?' + word, '[وف]?[بك]?ال' + word, '[وف]?لل' + word];
    }
    const re = new RegExp('^(?:' + alts.join('|') + ')$');
    return (n) => re.test(n);
  }

  // Ranges covering words [from, to) of a verse, one per run in the same half.
  function spanRanges(verse, from, to) {
    const out = [];
    for (let i = from; i < to; i++) {
      const w = verse.words[i];
      const last = out[out.length - 1];
      if (last && last.half === w.half && i > from) last.e = w.e;
      else out.push({ half: w.half, s: w.s, e: w.e });
    }
    return out;
  }

  const finders = {
    word(q, pre) {
      const m = wordMatcher(q[0], pre);
      return (v) => {
        const ranges = v.words.filter((w) => m(w.n)).map((w) => ({ half: w.half, s: w.s, e: w.e }));
        return ranges.length ? { count: ranges.length, ranges } : null;
      };
    },
    part(q) {
      const s = q[0];
      return (v) => {
        const ranges = [];
        for (const w of v.words) {
          for (let k = w.n.indexOf(s); k >= 0; k = w.n.indexOf(s, k + s.length)) {
            ranges.push(Object.assign({ half: w.half }, N.subRange(v.halves[w.half], w, k, k + s.length)));
          }
        }
        return ranges.length ? { count: ranges.length, ranges } : null;
      };
    },
    phrase(q, pre) {
      const ms = q.map((w) => wordMatcher(w, pre));
      return (v) => {
        const ranges = [];
        let count = 0;
        for (let i = 0; i + ms.length <= v.words.length; i++) {
          if (!ms.every((m, j) => m(v.words[i + j].n))) continue;
          count++;
          ranges.push(...spanRanges(v, i, i + ms.length));
          i += ms.length - 1;
        }
        return count ? { count, ranges } : null;
      };
    },
    two(q, pre) {
      const m1 = wordMatcher(q[0], pre);
      const m2 = wordMatcher(q[1], pre);
      return (v) => {
        const a = [];
        const b = [];
        v.words.forEach((w, i) => {
          if (m1(w.n)) a.push(i);
          if (m2(w.n)) b.push(i);
        });
        // Two different words of the verse, even when both queries match one word.
        if (!a.some((i) => b.some((j) => j !== i))) return null;
        const hit = new Set(a.concat(b));
        const ranges = v.words.filter((w, i) => hit.has(i)).map((w) => ({ half: w.half, s: w.s, e: w.e }));
        return { count: 1, ranges };
      };
    },
  };

  // opts: {q, mode, prefixes (default true), bab: index into corpus.babs or -1}
  // Returns {results: [{verse, count, ranges}], total, mode, fallback,
  // error: null|'oneWord'|'twoWords'}; `mode` is the one searched.
  //
  // 'auto' picks it: one word is searched as a whole word, else as part of a
  // word; several words as a phrase, else (two words) anywhere in one verse.
  // `fallback` names the first choice when it found nothing.
  function search(corpus, opts) {
    const q = queryWords(opts.q);
    if (opts.mode === 'auto') {
      const first = q.length > 1 ? 'phrase' : 'word';
      const second = q.length === 1 ? 'part' : q.length === 2 ? 'two' : null;
      const res = search(corpus, Object.assign({}, opts, { mode: first }));
      if (res.results.length || !second) return res;
      return Object.assign(search(corpus, Object.assign({}, opts, { mode: second })), { fallback: first });
    }
    const mode = MODES.includes(opts.mode) ? opts.mode : 'word';
    const none = (error) => ({ results: [], total: 0, mode, fallback: null, error });
    if (!q.length) return none(null);
    if ((mode === 'word' || mode === 'part') && q.length !== 1) return none('oneWord');
    if (mode === 'two' && q.length !== 2) return none('twoWords');

    const find = finders[mode](q, opts.prefixes !== false);
    const bab = corpus.babs[opts.bab];
    const verses = bab ? corpus.verses.slice(bab.start, bab.end) : corpus.verses;
    const results = [];
    let total = 0;
    for (const v of verses) {
      const hit = find(v);
      if (!hit) continue;
      results.push({ verse: v.index, count: hit.count, ranges: hit.ranges });
      total += hit.count;
    }
    return { results, total, mode, fallback: null, error: null };
  }

  // Splits text into [{text, cls: [...]}] segments for overlapping layers of
  // ranges, e.g. [{cls: 'hl', ranges}, {cls: 'qari', ranges}].
  function segments(text, layers) {
    const cuts = new Set([0, text.length]);
    for (const l of layers) for (const r of l.ranges) cuts.add(Math.max(0, r.s)).add(Math.min(text.length, r.e));
    const points = [...cuts].sort((a, b) => a - b);
    const out = [];
    for (let k = 0; k + 1 < points.length; k++) {
      const s = points[k];
      const e = points[k + 1];
      const cls = layers.filter((l) => l.ranges.some((r) => r.s <= s && r.e >= e)).map((l) => l.cls);
      const last = out[out.length - 1];
      if (last && last.cls.join() === cls.join()) last.text += text.slice(s, e);
      else out.push({ text: text.slice(s, e), cls });
    }
    return out;
  }

  return { MODES, queryWords, wordMatcher, spanRanges, search, segments };
});
