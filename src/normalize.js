/* Arabic normalization for search and comparison.
 * Strips tashkeel and tatweel, unifies letter variants, and keeps a map from
 * every normalized character back to its index in the original string so
 * matches can be highlighted on the original (unchanged) text. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShatNormalize = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Harakat, Quranic annotation marks, dagger alef (U+0670), tatweel (U+0640).
  const STRIP = /[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۨ-ۭـ]/;
  // Characters that belong to a word (after stripping).
  const WORD = /[ء-غف-يٱ-ۓ٠-٩۰-۹0-9]/;
  const UNIFY = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي' };

  // opts.taMarbuta (default true): also treat ة as ه. Search uses it; the
  // source comparison turns it off so ة/ه differences are reported.
  function normalizeWithMap(text, opts) {
    const ta = !opts || opts.taMarbuta !== false;
    let out = '';
    const map = [];
    for (let i = 0; i < text.length; i++) {
      let c = text[i];
      if (STRIP.test(c)) continue;
      if (UNIFY[c]) c = UNIFY[c];
      else if (ta && c === 'ة') c = 'ه';
      out += c;
      map.push(i);
    }
    return { text: out, map };
  }

  function normalize(text, opts) {
    return normalizeWithMap(text, opts).text;
  }

  // Original index just past position i, including any trailing marks.
  function extendEnd(text, i) {
    while (i < text.length && STRIP.test(text[i])) i++;
    return i;
  }

  // Words of `text` as {n: normalized, s, e: original range, m: per-char map}.
  function tokenize(text, opts) {
    const nm = normalizeWithMap(text, opts);
    const tokens = [];
    let start = -1;
    for (let i = 0; i <= nm.text.length; i++) {
      const inWord = i < nm.text.length && WORD.test(nm.text[i]);
      if (inWord && start < 0) start = i;
      else if (!inWord && start >= 0) {
        const m = nm.map.slice(start, i);
        tokens.push({ n: nm.text.slice(start, i), s: m[0], e: extendEnd(text, m[m.length - 1] + 1), m });
        start = -1;
      }
    }
    return tokens;
  }

  // Original range covering normalized chars [from, to) of a token.
  function subRange(text, token, from, to) {
    return { s: token.m[from], e: extendEnd(text, token.m[to - 1] + 1) };
  }

  return { normalize, normalizeWithMap, tokenize, subRange };
});
