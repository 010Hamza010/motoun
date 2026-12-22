/* Finds readers' names in verses, so they can be shown in crimson as in
 * printed editions. Display only; the text is unchanged. The names differ per
 * matn and come from its entry in data/moton.js. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./search.js'));
  else root.ShatReaders = factory(root.ShatSearch);
})(typeof self !== 'undefined' ? self : this, function (S) {
  'use strict';

  // config: {single: [names], pairs: [[first words], [allowed second words]]},
  // all normalized; attached prefixes (و ف ب ل ك ال) are allowed.
  function createReaders(config) {
    const single = ((config && config.single) || []).map((w) => S.wordMatcher(w, true));
    const pairs = ((config && config.pairs) || []).map(([firsts, seconds]) => [firsts.map((w) => S.wordMatcher(w, true)), seconds]);

    // Word spans [from, to) of reader names in a corpus verse.
    function readerSpans(verse) {
      const W = verse.words;
      const spans = [];
      for (let i = 0; i < W.length; i++) {
        const pair = i + 1 < W.length && pairs.some(([firsts, seconds]) => firsts.some((m) => m(W[i].n)) && seconds.includes(W[i + 1].n));
        if (pair) {
          spans.push([i, i + 2]);
          i++;
        } else if (single.some((m) => m(W[i].n))) spans.push([i, i + 1]);
      }
      return spans;
    }

    function readerRanges(verse) {
      return readerSpans(verse).flatMap(([from, to]) => S.spanRanges(verse, from, to));
    }

    return { readerSpans, readerRanges };
  }

  return { createReaders };
});
