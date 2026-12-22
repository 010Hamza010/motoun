/* Indexes the verse list once: each verse's words with their positions in
 * the original text, and the babs as verse ranges. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./normalize.js'));
  else root.ShatCorpus = factory(root.ShatNormalize);
})(typeof self !== 'undefined' ? self : this, function (N) {
  'use strict';

  // data: [{number, bab, sadr, ajuz}] as in shatibiyyah.json.
  function buildCorpus(data) {
    const babs = [];
    const verses = data.map((d, index) => {
      if (!babs.length || babs[babs.length - 1].name !== d.bab) babs.push({ name: d.bab, start: index, end: index });
      babs[babs.length - 1].end = index + 1;
      const halves = [d.sadr, d.ajuz];
      const words = [];
      halves.forEach((text, half) => {
        for (const t of N.tokenize(text)) words.push(Object.assign(t, { half }));
      });
      return { index, number: d.number, bab: babs.length - 1, halves, words };
    });
    return { verses, babs };
  }

  // Original text of a word.
  function wordText(verse, word) {
    return verse.halves[word.half].slice(word.s, word.e);
  }

  return { buildCorpus, wordText };
});
