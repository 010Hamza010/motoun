#!/usr/bin/env node
// Builds the رموز (the letters and words that stand for readers: «نَفَرٌ»،
// «حَلَا» = أبو عمرو، «بِي نَصَفْ» = قالون وعاصم) of a matn for coloring:
// data/<matn>-rumuz.js and a report. Nothing is guessed: a ramz is colored
// only where a source marks it.
//
//   node scripts/build-rumuz.mjs              all moton below
//   node scripts/build-rumuz.mjs tayyibah     one
//
// The sources quote the verses in their own edition and spelling, so each
// marked letter is carried over to our text by aligning the two verses letter
// by letter (tashkeel, spaces and punctuation ignored). A marked letter is
// kept only when a neighbouring letter aligns too, so a letter is never
// colored on the strength of a lone coincidence.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { ROOT } from './build-data.mjs';
import { SHARHS, readSource as readSharhSource, parseSharh } from './build-sharh.mjs';

const require = createRequire(import.meta.url);
const { normalizeWithMap } = require('../src/normalize.js');

export const RUMUZ = {
  shatibiyyah: {
    kind: 'tagged',
    label: 'ibra700m/Shatibiyyah',
    url: 'https://github.com/ibra700m/Shatibiyyah',
    commit: '9d78b26ab50abb046e7643fc0b5c643d2d4b5a66',
    file: 'ibra700m-shatibiyyah.json',
    sha256: '3c8b9f174dfe6d623a939b629e55d58c05cdaea4ccca8c3f654c1da1a5363cce',
    note: 'each ramz tagged on its word (`k`: L a letter, W a word; `h` the marked part)',
  },
  tayyibah: {
    kind: 'parens',
    sharh: 'nazim',
    label: 'شرح طيبة النشر لابن الناظم',
    url: `https://shamela.ws/book/${SHARHS.nazim.book}`,
    note: 'the verses as quoted in the commentary, each ramz in parentheses («(ب) ي (ن) صف»)',
    // المقدمة (verses 1–102) defines the rumuz and teaches tajweed: there the
    // parentheses hold reader names and letter groups, not codes.
    from: 103,
    // Parenthesized words that are not rumuz, checked one by one: Quran
    // words, the idgham mnemonic, a letter's name, and slips that split a
    // ramz («(فت) ى» for «فتى»), which would color it in part.
    unmark: {
      128: ['رض', 'سنشد', 'حجتك', 'بذل', 'قثم'],
      822: ['ال'],
      844: ['في', 'ا'],
      878: ['لل'],
      891: ['فت'],
      928: ['ويعملون'],
      939: ['اخرا'],
      995: ['الفاء'],
    },
  },
  durrah: {
    kind: 'parens',
    sharh: 'idah',
    label: 'الإيضاح لمتن الدرة لعبد الفتاح القاضي',
    url: 'https://ketabonline.com/ar/books/102713',
    note: 'the verses as quoted in the commentary, each ramz in parentheses («(حُـ) ـزْ (فُـ) ـزْ»)',
    // The introduction (verses 1–9) names the readers and their rumuz.
    from: 10,
    // Every ramz of the Durrah is one letter; parentheses that take in more
    // («(أُدْ)» 195، «(فُصِّـ) ـلاَ» 206) mark only their first letter.
    single: true,
    // The poem's name and its date by abjad, not rumuz.
    unmark: { 235: ['الدره', 'اضاحجي'] },
  },
};

const LETTER = /[ء-غف-يٱ-ۓ]/;
const fold = (c) => normalizeWithMap(c).text;

// ------------------------------------------------------------ marked streams

const letters = (s) => [...s].map(fold).filter((c) => c.length === 1 && LETTER.test(c));

// A quotation with its rumuz in parentheses → [{c, m}] letters, m = marked.
// Words listed in `unmark` (normalized) stay unmarked inside parentheses;
// with `single`, only the first letter inside each pair is marked. An
// unbalanced «)» (a slip in the digital text) is ignored.
export function parenStream(text, unmark = [], { single = false } = {}) {
  const skip = new Set(unmark);
  const out = [];
  for (const part of text.split(/(\([^()]*\))/)) {
    const inside = /^\(.*\)$/.test(part);
    let first = true;
    for (const word of part.replace(/[()]/g, ' ').split(/\s+/)) {
      const ls = letters(word);
      const m = inside && !skip.has(ls.join(''));
      for (const c of ls) {
        out.push({ c, m: m && (!single || first) });
        if (m) first = false;
      }
    }
  }
  return out;
}

// Tagged words [{t, k, p?, h?}] → letters; the marked part is `h`, after an
// optional unmarked prefix `p` (the و of «وَحَقٌّ»).
export function taggedStream(tokens) {
  const out = [];
  const push = (s, m) => {
    for (const ch of s) {
      const c = fold(ch);
      if (c.length === 1 && LETTER.test(c)) out.push({ c, m });
    }
  };
  for (const t of tokens) {
    if (t.k === 'N' || !t.h) push(t.t, false);
    else {
      const p = t.p || '';
      push(p, false);
      push(t.h, true);
      push(t.t.slice(p.length + t.h.length), false);
    }
  }
  return out;
}

// --------------------------------------------------------------- alignment

// Our verse as letters, each with its place in the original half-verse.
export function verseLetters(v) {
  const out = [];
  [v.sadr, v.ajuz].forEach((text, half) => {
    const nm = normalizeWithMap(text);
    for (let k = 0; k < nm.text.length; k++) {
      if (LETTER.test(nm.text[k])) out.push({ c: nm.text[k], half, i: nm.map[k] });
    }
  });
  return out;
}

// Longest common subsequence of two letter lists: pairs [a index, b index].
export function align(a, b) {
  const n = a.length;
  const m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i][j] = a[i].c === b[j].c ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const pairs = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i].c === b[j].c) pairs.push([i++, j++]);
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

const STRIP = /[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۨ-ۭـ]/;

// Carries the marked letters of `stream` over to verse `v`. Returns
// {ranges: [[half, s, e]] on the original text (with the letters' tashkeel),
// marked: letters marked in the source, kept, lost: [letters not carried]}.
export function transfer(stream, v) {
  const ours = verseLetters(v);
  const pairs = align(stream, ours);
  const to = new Map(pairs);
  const marked = stream.filter((x) => x.m).length;
  const hit = new Set();
  const lost = [];
  stream.forEach((x, k) => {
    if (!x.m) return;
    const j = to.get(k);
    // A neighbour must align to the neighbouring letter of ours too.
    const ok = j !== undefined && (to.get(k - 1) === j - 1 || to.get(k + 1) === j + 1);
    if (ok) hit.add(j);
    else lost.push(x.c);
  });
  // Consecutive marked letters of one word form one range.
  const ranges = [];
  const halves = [v.sadr, v.ajuz];
  for (const j of [...hit].sort((x, y) => x - y)) {
    const { half, i } = ours[j];
    let e = i + 1;
    while (e < halves[half].length && STRIP.test(halves[half][e])) e++;
    const last = ranges[ranges.length - 1];
    const prev = ours[j - 1];
    if (last && hit.has(j - 1) && prev.half === half && /^[ؐ-ًؚ-ٰٟۖ-ۭـ]*$/.test(halves[half].slice(last[2], i))) last[2] = e;
    else ranges.push([half, i, e]);
  }
  return { ranges, marked, kept: hit.size, lost };
}

// ------------------------------------------------------------------ build

function readPinned(S) {
  const text = readFileSync(path.join(ROOT, 'sources', S.file), 'utf8');
  if (createHash('sha256').update(text).digest('hex') !== S.sha256) throw new Error(`sources/${S.file} does not match the pinned sha256`);
  return text;
}

// One marked stream per verse (null when the source has nothing for it).
function streams(id, verses) {
  const S = RUMUZ[id];
  if (S.kind === 'parens') {
    const { quoted } = parseSharh(readSharhSource(S.sharh), verses, SHARHS[S.sharh].match, SHARHS[S.sharh]);
    return quoted.map((parts, i) => (parts.length && i + 1 >= S.from ? parenStream(parts.join(' '), S.unmark[i + 1], S) : null));
  }
  const src = JSON.parse(readPinned(S));
  if (src.verses.length !== verses.length) throw new Error(`${S.file}: ${src.verses.length} verses, expected ${verses.length}`);
  return src.verses.map((x, i) => {
    if (x.n !== i + 1) throw new Error(`${S.file}: verse ${i + 1} is numbered ${x.n}`);
    const tokens = x.st.concat(x.at);
    return tokens.some((t) => t.k !== 'N') ? taggedStream(tokens) : null;
  });
}

export function build(id) {
  const S = RUMUZ[id];
  const verses = JSON.parse(readFileSync(path.join(ROOT, 'data', `${id}.json`), 'utf8'));
  const all = streams(id, verses);
  let marked = 0;
  let kept = 0;
  const lostIn = [];
  const out = all.map((stream, i) => {
    if (!stream) return null;
    const r = transfer(stream, verses[i]);
    marked += r.marked;
    kept += r.kept;
    if (r.lost.length) lostIn.push(`${verses[i].number} (${r.lost.join('')})`);
    return r.ranges;
  });
  const withMarks = out.filter((r) => r && r.length).length;
  if (marked && kept / marked < 0.95) throw new Error(`only ${kept} of ${marked} marked letters could be placed`);
  const js = `/* Generated by scripts/build-rumuz.mjs from ${S.label}. [half (0 sadr, 1 ajuz), start, end] per verse; null: not covered by the source. */\n`
    + `(window.MATN_RUMUZ = window.MATN_RUMUZ || {})['${id}'] = ${JSON.stringify(out)};\n`;
  const report = [
    `# رموز ${id}: source report`,
    '',
    '_Generated by `scripts/build-rumuz.mjs`. Do not edit by hand._',
    '',
    `- **Source**: [${S.label}](${S.url})${S.commit ? ` @ \`${S.commit.slice(0, 7)}\` (\`sources/${S.file}\`)` : ''}: ${S.note}.`,
    '- Only what the source marks is colored. Marked letters are carried to our text by aligning the two verses letter by letter;',
    '  a letter is kept only when a neighbouring letter aligns too.',
    '',
    '## Checks',
    '',
    ...(S.from ? [`- Left out: verses before ${S.from} (المقدمة: its parentheses hold names and letter groups, not codes).`] : []),
    ...(S.single ? ['- One letter per ramz: parentheses that take in more mark only their first letter.'] : []),
    ...(S.unmark && Object.keys(S.unmark).length ? [`- Parenthesized words checked and left uncolored as not rumuz: ${Object.entries(S.unmark).map(([n, w]) => `${n} (${w.join('، ')})`).join('; ')}.`] : []),
    `- Verses the source covers: ${out.filter(Boolean).length} of ${verses.length}; with at least one ramz: ${withMarks}.`,
    `- Marked letters placed on our text: ${kept} of ${marked} (${((kept / Math.max(1, marked)) * 100).toFixed(1)}%).`,
    `- Not placed (the editions differ there, or the source slipped): ${lostIn.length ? lostIn.join(', ') : 'none'}.`,
    '',
  ].join('\n');
  return { js, report, out, marked, kept };
}

function main() {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(RUMUZ);
  for (const id of ids) {
    if (!RUMUZ[id]) throw new Error(`unknown matn «${id}»; known: ${Object.keys(RUMUZ).join(', ')}`);
    const { js, report, out, marked, kept } = build(id);
    writeFileSync(path.join(ROOT, 'data', `${id}-rumuz.js`), js);
    writeFileSync(path.join(ROOT, 'data', `${id}-rumuz-report.md`), report);
    console.log(`${id}-rumuz.js: ${out.filter((r) => r && r.length).length} verses with rumuz, ${kept}/${marked} letters, ${(js.length / 1024).toFixed(0)} KB`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
