/* Names of the seven readers and their rawis, so they can be shown in crimson
 * as in printed editions of the poem. Display only; the text is unchanged.
 * Left out on purpose: خلف (in the poem mostly خُلْف, "disagreement") and
 * علي (the same as على once ى and ي are unified). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./search.js'));
  else root.ShatReaders = factory(root.ShatSearch);
})(typeof self !== 'undefined' ? self : this, function (S) {
  'use strict';

  const SINGLE = ['نافع', 'قالون', 'ورش', 'البزي', 'قنبل', 'الدوري', 'السوسي', 'هشام', 'شعبه', 'حفص', 'حمزه', 'خلاد', 'الكسائي', 'عاصم']
    .map((w) => S.wordMatcher(w, true));
  // Two-word names: [first-word matchers, allowed second words].
  const PAIRS = [
    [['ابن'], ['عامر', 'كثير', 'ذكوان']],
    [['ابو', 'ابي', 'ابا'], ['عمرو', 'الحارث']],
  ].map(([firsts, seconds]) => [firsts.map((w) => S.wordMatcher(w, true)), seconds]);

  // Word spans [from, to) of reader names in a corpus verse.
  function readerSpans(verse) {
    const W = verse.words;
    const spans = [];
    for (let i = 0; i < W.length; i++) {
      const pair = i + 1 < W.length && PAIRS.some(([firsts, seconds]) => firsts.some((m) => m(W[i].n)) && seconds.includes(W[i + 1].n));
      if (pair) {
        spans.push([i, i + 2]);
        i++;
      } else if (SINGLE.some((m) => m(W[i].n))) spans.push([i, i + 1]);
    }
    return spans;
  }

  function readerRanges(verse) {
    return readerSpans(verse).flatMap(([from, to]) => S.spanRanges(verse, from, to));
  }

  return { readerSpans, readerRanges };
});
