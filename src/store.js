/* What the app keeps in this browser besides the display preferences:
 * where the reader left off in each matn, and saved verses with notes.
 * Storage may be missing, full or blocked (private mode); everything then
 * still works for the visit, in memory. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShatStore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEYS = { resume: 'moton-resume', saved: 'moton-saved-v1' };
  const MAX_NOTE = 5000;
  const validId = (m) => typeof m === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(m);
  const validNumber = (n) => Number.isInteger(n) && n >= 1 && n <= 100000;

  // storage: a localStorage-like object, or null.
  function createStore(storage, now) {
    now = now || (() => new Date().toISOString());
    const read = (key, fallback) => {
      try {
        const v = JSON.parse(storage.getItem(key));
        return v && typeof v === 'object' ? v : fallback;
      } catch (e) {
        return fallback;
      }
    };
    const write = (key, value) => {
      try {
        storage.setItem(key, JSON.stringify(value));
      } catch (e) { /* kept in memory for this visit */ }
    };

    // ------------------------------------------------------------ resume
    // {last: matn id, moton: {id: {tab, rb, bab}}}: the last matn opened, and
    // in each matn the last tab and the bab shown in المتن (with its name).
    const resume = read(KEYS.resume, {});
    if (!resume.moton || typeof resume.moton !== 'object') resume.moton = {};
    let resumeJson = JSON.stringify(resume);

    function setResume(m, pos) {
      resume.last = m;
      resume.moton[m] = { tab: pos.tab, rb: pos.rb, bab: pos.bab };
      const json = JSON.stringify(resume);
      if (json === resumeJson) return; // unchanged: skip the write
      resumeJson = json;
      write(KEYS.resume, resume);
    }
    const lastMatn = () => resume.last || null;
    const position = (m) => resume.moton[m] || null;

    // ------------------------------------------------------------- saved
    // {items: {'<matn>:<verse number>': {m, n, note, at}}}
    const saved = read(KEYS.saved, {});
    const items = {};
    for (const it of Object.values(saved.items || {})) {
      const clean = cleanItem(it);
      if (clean) items[clean.m + ':' + clean.n] = clean;
    }
    const persist = () => write(KEYS.saved, { items });
    const key = (m, n) => m + ':' + n;

    function cleanItem(it) {
      if (!it || !validId(it.m) || !validNumber(it.n)) return null;
      const note = typeof it.note === 'string' ? it.note.slice(0, MAX_NOTE) : '';
      const at = typeof it.at === 'string' && !Number.isNaN(Date.parse(it.at)) ? it.at : now();
      return { m: it.m, n: it.n, note, at };
    }

    const isSaved = (m, n) => key(m, n) in items;
    const get = (m, n) => items[key(m, n)] || null;

    function save(m, n) {
      if (!isSaved(m, n)) items[key(m, n)] = { m, n, note: '', at: now() };
      persist();
    }
    function remove(m, n) {
      delete items[key(m, n)];
      persist();
    }
    function setNote(m, n, note) {
      const it = items[key(m, n)] || (items[key(m, n)] = { m, n, note: '', at: now() });
      it.note = String(note).slice(0, MAX_NOTE);
      it.at = now();
      persist();
    }
    // One matn's saved verses in poem order, or every matn's with no id.
    const list = (m) => Object.values(items)
      .filter((it) => !m || it.m === m)
      .sort((a, b) => (a.m < b.m ? -1 : a.m > b.m ? 1 : 0) || a.n - b.n);

    // A file to keep or move to another device.
    function exportData() {
      return { app: 'moton', kind: 'saved', version: 1, exported: now(), items: list() };
    }

    // Merges an exported file: new verses are added; for a verse saved in
    // both, the more recently edited note wins. Throws on a foreign file.
    function importData(data) {
      if (!data || data.app !== 'moton' || data.kind !== 'saved' || !Array.isArray(data.items)) throw new Error('notMoton');
      let added = 0;
      let updated = 0;
      let skipped = 0;
      for (const raw of data.items) {
        const it = cleanItem(raw);
        if (!it) {
          skipped++;
          continue;
        }
        const old = items[key(it.m, it.n)];
        if (!old) added++;
        else if (it.at > old.at && it.note !== old.note) updated++;
        else continue;
        items[key(it.m, it.n)] = it;
      }
      persist();
      return { added, updated, skipped };
    }

    return { setResume, lastMatn, position, isSaved, get, save, remove, setNote, list, exportData, importData };
  }

  return { KEYS, MAX_NOTE, createStore };
});
