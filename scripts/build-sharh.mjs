#!/usr/bin/env node
// Builds verse-by-verse commentaries for the app from Shamela books (and one
// ketabonline.com book, see extract-ketabonline.mjs): data/<matn>-<id>.js and
// a report for each. The words are copied as they are; only line breaks are
// rejoined (both sites break at the printed line ends, often mid-sentence).
//
//   node scripts/build-sharh.mjs           all commentaries below
//   node scripts/build-sharh.mjs nazim     one
//
// Each commentary line belongs to the verse quoted before it. Verses are found
// by number (match: 'number', «٤٣ - sadr ... ajuz») or, for books that quote
// them unnumbered, by comparing each quotation with the next verses of the
// matn (match: 'text').
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { ROOT } from './build-data.mjs';

const require = createRequire(import.meta.url);
const { tokenize } = require('../src/normalize.js');

export const SHARHS = {
  wafi: {
    matn: 'shatibiyyah',
    match: 'number',
    title: 'الوافي في شرح الشاطبية',
    author: 'عبد الفتاح القاضي',
    book: 38075,
    edition: 'مكتبة السوادي، الطبعة الرابعة ١٤١٢هـ',
    file: 'wafi.shamela.txt',
    fetched: '2026-12-22',
    sha256: 'c69bd8ca9bd84677a4031c02a6eca6e15afd3f18793946a3642a1fec6c5c2dbe',
  },
  nazim: {
    matn: 'tayyibah',
    match: 'text',
    title: 'شرح طيبة النشر',
    author: 'ابن الناظم', // Shamela lists the book under ابن الجزري
    book: 29596,
    edition: 'ضبط أنس مهرة، دار الكتب العلمية، الطبعة الثانية ١٤٢٠هـ',
    file: 'ibn-alnazim.shamela.txt',
    fetched: '2026-12-22',
    sha256: '95c9c1764225dea0a83e8f311ae34cc3ce67131119a9706bed126bbb4f9a90a8',
  },
  idah: {
    matn: 'durrah',
    match: 'number',
    title: 'الإيضاح لمتن الدرة',
    author: 'عبد الفتاح القاضي',
    site: { name: 'ketabonline', url: 'https://ketabonline.com/ar/books/102713', label: 'ketabonline book 102713' },
    edition: 'تصحيح السادات السيد منصور أحمد، المكتبة الأزهرية للتراث، ٢٠٠٦م',
    file: 'durrah-idah.ketabonline.txt',
    fetched: '2026-12-24',
    sha256: '68cd08af764f5319b53dd5de539714260d0655f18b5a7fa31caacc787f26f3e3',
    // «12- عَنِ الْيَاءِ إِنْ تَسْكُنْ … * تَزُلْ (طَ) ـابَ…»; a verse explained in
    // two parts is quoted again with dots for the other part.
    verse: /^(\d+)\s*-\s*(.*\*.*)$/,
    // «الْإِدْغَامُ الْكَبِيرُ [4]», «سُورَةُ النِّسَاءِ [ 5 ]», «[ يُونُسُ ]».
    heading: /\[\s*[\d٠-٩]+\s*\]$|^\[[^\]]*\]$/,
    // The editor's afterword, the digital copy's note and the contents follow.
    end: /^#{5,}$/,
  },
};

const arNum = (s) => Number(s.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660));
// «N - sadr ... ajuz»; a verse explained in two parts is quoted twice, with
// dots standing for the half not quoted («٢٢٩ - وشىء وشيئا لم يزد ... ....»).
const VERSE = /^([٠-٩]+)\s*-\s*(.*\.\.\..*)$/;
const BAB = /^\[[٠-٩]+ .*\[[٠-٩]+ - [٠-٩]+\]\]$/; // «[١٣ باب وقف حمزة … [٢٣٥ - ٢٥٤]]»
const LEAD_IN = /^قال الناظم[^.]{0,30}:$/; // «قال الناظم رحمه الله تعالى:» before a verse (matched without tashkeel)
const bare = (s) => s.replace(/[\u064B-\u0652]/g, '');
export const PICTURE = '[تصوير]'; // a picture or table in the printed book
const SENTENCE_END = /[.؟!]$/;

export function readSource(id) {
  const { file, sha256 } = SHARHS[id];
  const text = readFileSync(path.join(ROOT, 'sources', file), 'utf8');
  if (createHash('sha256').update(text).digest('hex') !== sha256) {
    throw new Error(`sources/${file} does not match the pinned sha256`);
  }
  return text;
}

const words = (s) => tokenize(s).map((t) => t.n);

// How well a quotation matches a verse: shared words over the shorter of the
// two, so a quotation of only one half still scores high.
export function quoteScore(verseWords, quoteWords) {
  const q = new Set(quoteWords);
  const shared = verseWords.filter((w) => q.has(w)).length;
  return shared / Math.max(1, Math.min(verseWords.length, quoteWords.length));
}

// For books quoting verses unnumbered: which verse a «sadr ... ajuz» line
// quotes, looking at the current verse (its second half may come later) and
// the next few. Returns the index, or -1 when the line is not a verse quote.
const WINDOW = 8;
// Commentaries print a ramz letter in parentheses, split from its word:
// «(خ) ذ (ل) نا» is «خُذْ لَنَا». Rejoined for matching only. A ramz word of
// several letters («(عمّ)») is a word of its own and stays apart.
export const joinRamz = (line) => line.replace(/\(([^\s()][\u064B-\u0652\u0640]*)\)\s*/g, '$1');

export function findQuoted(line, verseWords, current) {
  const q = words(joinRamz(line));
  if (q.length < 3) return -1;
  let best = -1;
  let bestScore = 0.6; // only the next few verses compete, so a wrong match is unlikely
  for (let j = Math.max(0, current); j < Math.min(verseWords.length, Math.max(0, current) + WINDOW); j++) {
    const score = quoteScore(verseWords[j], q);
    if (score > bestScore) [best, bestScore] = [j, score];
  }
  return best;
}

// Lines → {notes: [[paragraphs] per verse], quoted: [verse text as quoted],
// skipped: {bab, leadIn}}. Text before the first verse (the book's
// introduction) is not attached to any verse. `matnVerses` ([{sadr, ajuz}])
// is needed for match 'text'; for match 'number' it may be a count.
// `opts` (from SHARHS): `verse`, the pattern of a numbered quotation when not
// «N - sadr ... ajuz»; `heading`, headings dropped when a verse follows
// (bab titles) and kept inside a commentary; `end`, the line where it stops.
export function parseSharh(text, matnVerses, match = 'number', opts = {}) {
  const verseCount = typeof matnVerses === 'number' ? matnVerses : matnVerses.length;
  const verseWords = match === 'text' ? matnVerses.map((v) => words(`${v.sadr} ${v.ajuz}`)) : null;
  const notes = Array.from({ length: verseCount }, () => []);
  const quoted = Array.from({ length: verseCount }, () => []);
  const skipped = { bab: 0, leadIn: 0 };
  let current = -1;
  let open = false; // whether the last paragraph may continue on the next line
  const VERSE_RE = opts.verse || VERSE;
  let lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (opts.end) {
    const at = lines.findIndex((l) => opts.end.test(l));
    if (at >= 0) lines = lines.slice(0, at);
  }
  for (const [k, line] of lines.entries()) {
    const v = match === 'number' && line.match(VERSE_RE);
    if (v) {
      const n = arNum(v[1]);
      if (n < 1 || n > verseCount) throw new Error(`verse number ${n} out of range`);
      if (n < current + 1) throw new Error(`verse ${n} after ${current + 1}`);
      current = n - 1;
      quoted[current].push(v[2]);
      open = false;
      continue;
    }
    const j = match === 'text' && line.includes('...') ? findQuoted(line, verseWords, current) : -1;
    if (j >= 0) {
      current = j;
      quoted[current].push(line);
      open = false;
      continue;
    }
    if (current < 0) continue;
    const beforeVerse = match === 'number' && VERSE_RE.test(lines[k + 1] || '');
    if (BAB.test(line) || (opts.heading && opts.heading.test(line) && (beforeVerse || /\[\s*[\d٠-٩]+\s*\]$/.test(line)))) { skipped.bab++; open = false; continue; }
    if (LEAD_IN.test(bare(line))) { skipped.leadIn++; open = false; continue; }
    const paras = notes[current];
    if (opts.heading && opts.heading.test(line)) {
      // A heading inside a commentary («[ بَابُ الْبَسْمَلَةِ ]»): a paragraph of its own.
      paras.push(line);
      open = false;
      continue;
    }
    if (line === PICTURE) {
      paras.push(PICTURE);
      open = false;
    } else if (open && paras.length) paras[paras.length - 1] += ' ' + line;
    else paras.push(line);
    open = line !== PICTURE && !SENTENCE_END.test(line);
  }
  return { notes, quoted, skipped };
}

// Share of our verse's words found in the commentary's quotation of it, to
// confirm each commentary sits on the right verse.
export function overlap(ours, quotedParts) {
  const theirs = new Set(quotedParts.map(joinRamz).flatMap(words));
  const mine = words(ours);
  return mine.length ? mine.filter((w) => theirs.has(w)).length / mine.length : 0;
}

// notes[i]: paragraphs on verse i; [] when it is explained together with the
// next verses (after the last of them); null when the book does not quote it.
export function build(id) {
  const S = SHARHS[id];
  const verses = JSON.parse(readFileSync(path.join(ROOT, 'data', `${S.matn}.json`), 'utf8'));
  const { notes, quoted, skipped } = parseSharh(readSource(id), S.match === 'text' ? verses : verses.length, S.match, S);
  const missing = quoted.map((q, i) => (q.length ? null : i + 1)).filter(Boolean);
  if (S.match === 'number' && missing.length) throw new Error(`no commentary for verses ${missing.slice(0, 10).join(', ')}…`);
  for (const n of missing) notes[n - 1] = null;
  if (missing.length > verses.length * 0.05) throw new Error(`${missing.length} verses not found in the commentary`);
  const checks = verses.map((v, i) => ({ number: v.number, score: quoted[i].length ? overlap(`${v.sadr} ${v.ajuz}`, quoted[i]) : null, parts: quoted[i].length }));
  const scores = checks.filter((c) => c.score !== null);
  const weak = scores.filter((c) => c.score < 0.6);
  const data = { title: S.title, author: S.author, notes };
  const site = S.site || { name: 'Shamela', url: `https://shamela.ws/book/${S.book}`, label: `Shamela book ${S.book}` };
  const js = `/* Generated by scripts/build-sharh.mjs from ${site.label}. */\n(window.MATN_SHARH = window.MATN_SHARH || {})['${S.matn}'] = ${JSON.stringify(data)};\n`;
  const pictures = notes.reduce((n, p) => n + (p || []).filter((x) => x === PICTURE).length, 0);
  const report = [
    `# ${S.title}: source report`,
    '',
    '_Generated by `scripts/build-sharh.mjs`. Do not edit by hand._',
    '',
    `- **Source**: [${site.label}](${site.url}), ${S.author}, ${S.edition}; fetched ${S.fetched} into \`sources/${S.file}\`` + (S.site ? ' (pages saved by `scripts/fetch-ketabonline.py`, text by `scripts/extract-ketabonline.mjs`).' : '.'),
    `- Verses found ${S.match === 'number' ? 'by their numbers' : 'by comparing each quoted «sadr ... ajuz» with the next verses of the matn'}.`,
    '- Words are copied as they are. Line breaks are rejoined until a line ends a sentence; the book\'s introduction, its bab headings',
    `  (${skipped.bab}) and the lead-in «قال الناظم…:» before verses (${skipped.leadIn}) are left out. ` + (S.site ? 'Footnotes (by the editor and the digital copy\'s preparer) were left out when extracting, and so were the afterword and contents after the last verse.' : 'Footnotes are not in the Shamela text.'),
    '',
    '## Checks',
    '',
    `- Verses quoted in the commentary: ${verses.length - missing.length} of ${verses.length}.` + (missing.length ? ` Not found (shown as «not explained»): ${missing.join(', ')}.` : ' ✓'),
    `- Verses explained in two parts (quoted twice and joined): ${checks.filter((c) => c.parts > 1).map((c) => c.number).join(', ') || 'none'}`,
    `- Pictures or tables in the printed book, shown as a note: ${pictures}`,
    `- Alignment: share of each verse's words (from \`${S.matn}.json\`) found in the commentary's quotation of it.`,
    `  Lowest: ${Math.min(...scores.map((c) => c.score)).toFixed(2)}; verses under 0.60: ${weak.length ? weak.map((c) => `${c.number} (${c.score.toFixed(2)})`).join(', ') : 'none'}.`,
    '',
  ].join('\n');
  return { js, report, notes, checks };
}

function main() {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHARHS);
  for (const id of ids) {
    const S = SHARHS[id];
    if (!S) throw new Error(`unknown commentary «${id}»; known: ${Object.keys(SHARHS).join(', ')}`);
    const { js, report, notes } = build(id);
    writeFileSync(path.join(ROOT, 'data', `${S.matn}-${id}.js`), js);
    writeFileSync(path.join(ROOT, 'data', `${S.matn}-${id}-report.md`), report);
    console.log(`${S.matn}-${id}.js: ${notes.length} verses, ${(js.length / 1024).toFixed(0)} KB`);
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
