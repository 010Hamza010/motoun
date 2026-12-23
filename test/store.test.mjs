import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { KEYS, MAX_NOTE, createStore } = require('../src/store.js');

function memory(initial) {
  const data = new Map(Object.entries(initial || {}));
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}
let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 23, 0, 0, tick++)).toISOString();

test('resume remembers the last matn and, per matn, the tab and bab', () => {
  const st = memory();
  const a = createStore(st, clock);
  assert.equal(a.lastMatn(), null);
  a.setResume('durrah', { tab: 'read', rb: '3', bab: 'باب' });
  a.setResume('shatibiyyah', { tab: 'search', rb: '0', bab: 'المقدمة' });
  const b = createStore(st, clock); // next visit
  assert.equal(b.lastMatn(), 'shatibiyyah');
  assert.deepEqual(b.position('durrah'), { tab: 'read', rb: '3', bab: 'باب' });
  assert.equal(b.position('tayyibah'), null);
});

test('resume skips writing when nothing changed', () => {
  const st = memory();
  let writes = 0;
  const set = st.setItem;
  st.setItem = (k, v) => { writes++; set(k, v); };
  const s = createStore(st, clock);
  s.setResume('durrah', { tab: 'read', rb: '1', bab: 'x' });
  s.setResume('durrah', { tab: 'read', rb: '1', bab: 'x' });
  assert.equal(writes, 1);
});

test('saved verses keep their notes across visits, listed in poem order', () => {
  const st = memory();
  const a = createStore(st, clock);
  a.save('shatibiyyah', 581);
  a.save('shatibiyyah', 12);
  a.setNote('shatibiyyah', 12, 'هنا وصل');
  a.save('durrah', 5);
  const b = createStore(st, clock);
  assert.ok(b.isSaved('shatibiyyah', 581));
  assert.equal(b.get('shatibiyyah', 12).note, 'هنا وصل');
  assert.deepEqual(b.list('shatibiyyah').map((it) => it.n), [12, 581]);
  assert.equal(b.list().length, 3);
  b.remove('shatibiyyah', 581);
  assert.equal(createStore(st, clock).isSaved('shatibiyyah', 581), false);
});

test('notes are capped and a note saves its verse', () => {
  const s = createStore(memory(), clock);
  s.setNote('durrah', 2, 'x'.repeat(MAX_NOTE + 10));
  assert.ok(s.isSaved('durrah', 2));
  assert.equal(s.get('durrah', 2).note.length, MAX_NOTE);
});

test('broken or foreign storage is ignored, and blocked storage still works in memory', () => {
  const bad = createStore(memory({ [KEYS.saved]: '{not json', [KEYS.resume]: '42' }), clock);
  assert.deepEqual(bad.list(), []);
  assert.equal(bad.lastMatn(), null);
  const odd = createStore(memory({ [KEYS.saved]: JSON.stringify({ items: { a: { m: 'durrah', n: 0 }, b: { m: '<x>', n: 1 }, c: { m: 'durrah', n: 3, note: 7 } } }) }), clock);
  assert.deepEqual(odd.list().map((it) => [it.m, it.n, it.note]), [['durrah', 3, '']]);
  const thrower = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const none = createStore(thrower, clock);
  none.save('durrah', 1);
  assert.ok(none.isSaved('durrah', 1));
  assert.ok(createStore(null, clock).list);
});

test('export and import move saved verses between devices; newer notes win', () => {
  const phone = createStore(memory(), clock);
  phone.save('shatibiyyah', 1);
  phone.setNote('shatibiyyah', 2, 'قديم');
  const laptop = createStore(memory(), clock);
  laptop.save('durrah', 9);
  laptop.setNote('shatibiyyah', 2, 'جديد'); // edited later than the phone's
  const file = JSON.parse(JSON.stringify(laptop.exportData()));
  assert.equal(file.app, 'moton');
  assert.equal(file.items.length, 2);

  assert.deepEqual(phone.importData(file), { added: 1, updated: 1, skipped: 0 });
  assert.equal(phone.get('shatibiyyah', 2).note, 'جديد');
  assert.ok(phone.isSaved('durrah', 9));
  assert.ok(phone.isSaved('shatibiyyah', 1)); // kept: not in the file
  // Importing the same file again changes nothing.
  assert.deepEqual(phone.importData(file), { added: 0, updated: 0, skipped: 0 });
  // An older note in the file does not overwrite a newer one here.
  phone.setNote('durrah', 9, 'أحدث');
  phone.importData(file);
  assert.equal(phone.get('durrah', 9).note, 'أحدث');
});

test('import rejects files that are not saved-verse exports and skips bad rows', () => {
  const s = createStore(memory(), clock);
  for (const bad of [null, {}, { app: 'other', kind: 'saved', items: [] }, { app: 'moton', kind: 'saved', items: 'x' }]) {
    assert.throws(() => s.importData(bad), /notMoton/);
  }
  const res = s.importData({ app: 'moton', kind: 'saved', version: 1, items: [{ m: 'durrah', n: 4, note: 'ok', at: '2026-01-01T00:00:00Z' }, { m: 'durrah', n: -1 }, 'junk'] });
  assert.deepEqual(res, { added: 1, updated: 0, skipped: 2 });
});
