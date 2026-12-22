#!/usr/bin/env node
// Builds data/shatibiyyah.json (+ a .js copy that works from file://) from the
// pinned primary source (the vocalized matn.txt, shown in the app), and writes
// data/diff-report.md comparing it with the cross-check source (the
// unvocalized shatibiya.js). Verse text is copied verbatim; nothing is corrected.
//
//   node scripts/build-data.mjs           build from sources/
//   node scripts/build-data.mjs --fetch   re-download the pinned sources first
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { tokenize } = require('../src/normalize.js');

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXPECTED_VERSES = 1173;
export const SOURCES = {
  primary: {
    repo: 'LamisIbraheem/shatibiyyah',
    commit: 'a415a2f13ab5b5eab2f4fb5e04efdf4838117f73',
    file: 'matn.txt',
    sha256: '6e0f383f942f42f59184a0c4fadf811dc15e53bfe45d5acd6c20f7c4d679b685',
  },
  crossCheck: {
    repo: 'Elghamry-Apps/mutashabihat',
    commit: '527f093e4dcf7297a50cd1855138d5931904439f',
    file: 'shatibiya.js',
    sha256: 'dde238447c4e8679defbaf43f66b30491b763de021685ae7f789df8f79d335ee',
  },
};

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const rawUrl = (s) => `https://raw.githubusercontent.com/${s.repo}/${s.commit}/${s.file}`;

export function readSource(key) {
  const s = SOURCES[key];
  const text = readFileSync(path.join(ROOT, 'sources', s.file), 'utf8');
  if (sha256(text) !== s.sha256) throw new Error(`sources/${s.file} does not match the pinned sha256`);
  return text;
}

// shatibiya.js is `window.SHATB={"v":[[sadr, ajuz]...], "h":[[startIndex, name]...], ...};`
// It is parsed as JSON, never executed.
export function parseShatibiyaJs(src) {
  const marker = 'window.SHATB=';
  const at = src.indexOf(marker);
  if (at < 0) throw new Error('shatibiya.js: "window.SHATB=" not found');
  const obj = JSON.parse(src.slice(at + marker.length).trim().replace(/;$/, ''));
  return {
    verses: obj.v.map(([sadr, ajuz]) => ({ sadr, ajuz })),
    babs: obj.h.map(([start, name]) => ({ start, name })),
  };
}

// matn.txt: `# bab name` header lines, then one `sadr * ajuz` line per verse.
export function parseMatnTxt(src) {
  const verses = [];
  const babs = [];
  src.split('\n').forEach((line, i) => {
    if (!line.trim()) return;
    if (line.startsWith('#')) {
      babs.push({ start: verses.length, name: line.slice(1).trim() });
      return;
    }
    const parts = line.split('*');
    if (parts.length !== 2) throw new Error(`matn.txt line ${i + 1}: expected exactly one "*"`);
    verses.push({ sadr: parts[0].trim(), ajuz: parts[1].trim() });
  });
  return { verses, babs };
}

export function buildVerses({ verses, babs }) {
  if (verses.length !== EXPECTED_VERSES) {
    throw new Error(`primary has ${verses.length} verses, expected ${EXPECTED_VERSES}`);
  }
  if (!babs.length || babs[0].start !== 0) throw new Error('first bab must start at verse 1');
  babs.forEach((b, i) => {
    const next = i + 1 < babs.length ? babs[i + 1].start : verses.length;
    if (!(b.start < next)) throw new Error(`bab "${b.name}" is empty or out of order`);
  });
  return verses.map((v, i) => {
    for (const half of [v.sadr, v.ajuz]) {
      if (typeof half !== 'string' || !half || half !== half.trim()) {
        throw new Error(`verse ${i + 1}: empty half or surrounding whitespace in the source`);
      }
    }
    const bab = babs.filter((b) => b.start <= i).pop().name;
    return { number: i + 1, bab, sadr: v.sadr, ajuz: v.ajuz };
  });
}

// ---------------------------------------------------------------- comparison

// Comparison uses the search normalization minus ة→ه, so ة/ه is reported.
const COMPARE = { taMarbuta: false };

export const CATEGORIES = {
  wording: 'Different words',
  boundary: 'Words placed in the other half-verse',
  spacing: 'Word spacing (joined vs separate)',
  silah: 'Silah written (extra و after م/ه)',
  rhymeAlif: 'Final ا vs ى at the end of a half-verse',
  taMarbuta: 'ة vs ه',
  hamza: 'Hamza seat (ء ئ ؤ)',
};

// Longest-common-subsequence diff; returns the changed runs as index ranges.
export function diffRuns(a, b) {
  const n = a.length;
  const m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const runs = [];
  const matches = [];
  let i = 0, j = 0, ai = 0, bj = 0;
  const flush = () => {
    if (i > ai || j > bj) runs.push({ a: [ai, i], b: [bj, j] });
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      flush();
      matches.push([i, j]);
      ai = ++i;
      bj = ++j;
    } else if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) i++;
    else j++;
  }
  flush();
  return { runs, matches };
}

function wordCategory(a, b, atHalfEnd) {
  if (a.replace(/ة/g, 'ه') === b.replace(/ة/g, 'ه')) return 'taMarbuta';
  if (atHalfEnd && a.slice(0, -1) === b.slice(0, -1) && /^[اي]$/.test(a.slice(-1)) && /^[اي]$/.test(b.slice(-1))) {
    return 'rhymeAlif';
  }
  if (/[مه]$/.test(a) && b === a + 'و') return 'silah';
  if (/[مه]$/.test(b) && a === b + 'و') return 'silah';
  if (a.replace(/[ؤئ]/g, 'ء') === b.replace(/[ؤئ]/g, 'ء')) return 'hamza';
  return 'wording';
}

function verseWords(v) {
  const sadr = tokenize(v.sadr, COMPARE).map((t) => ({ ...t, text: v.sadr.slice(t.s, t.e) }));
  const ajuz = tokenize(v.ajuz, COMPARE).map((t) => ({ ...t, text: v.ajuz.slice(t.s, t.e) }));
  return { words: [...sadr, ...ajuz], split: sadr.length };
}

// Differences for one verse: [{cat, a, b}] plus whether the half-verse split differs.
export function compareVerse(pv, cv) {
  const A = verseWords(pv);
  const B = verseWords(cv);
  const a = A.words.map((w) => w.n);
  const b = B.words.map((w) => w.n);
  const { runs, matches } = diffRuns(a, b);
  const diffs = [];
  const halfEnd = (i) => i === A.split - 1 || i === a.length - 1;
  const text = (W, [s, e]) => W.slice(s, e).map((w) => w.text).join(' ');
  for (const r of runs) {
    const ra = a.slice(...r.a);
    const rb = b.slice(...r.b);
    if (ra.join('') === rb.join('')) {
      diffs.push({ cat: 'spacing', a: text(A.words, r.a), b: text(B.words, r.b) });
    } else if (ra.length === rb.length) {
      ra.forEach((w, k) => {
        if (w === rb[k]) return;
        const i = r.a[0] + k;
        diffs.push({
          cat: wordCategory(w, rb[k], halfEnd(i)),
          a: A.words[i].text,
          b: B.words[r.b[0] + k].text,
        });
      });
    } else {
      diffs.push({ cat: 'wording', a: text(A.words, r.a), b: text(B.words, r.b) });
    }
  }
  // A matched word that sits in a different half in each source.
  const boundary = matches.some(([i, j]) => (i < A.split) !== (j < B.split));
  if (boundary) diffs.push({ cat: 'boundary', a: text(A.words, [0, A.split]), b: text(B.words, [0, B.split]) });
  return diffs;
}

export function compareSources(primary, cross) {
  const verses = [];
  const count = Math.min(primary.verses.length, cross.verses.length);
  for (let i = 0; i < count; i++) {
    const diffs = compareVerse(primary.verses[i], cross.verses[i]);
    if (diffs.length) verses.push({ number: i + 1, primary: primary.verses[i], cross: cross.verses[i], diffs });
  }
  const babKey = (s) => tokenize(s, COMPARE).map((t) => t.n).join(' ');
  const babs = [];
  const babCount = Math.max(primary.babs.length, cross.babs.length);
  for (let i = 0; i < babCount; i++) {
    const p = primary.babs[i];
    const c = cross.babs[i];
    const startDiffers = !p || !c || p.start !== c.start;
    if (startDiffers || babKey(p.name) !== babKey(c.name)) babs.push({ index: i + 1, primary: p, cross: c, startDiffers });
  }
  return {
    counts: { primary: primary.verses.length, cross: cross.verses.length, primaryBabs: primary.babs.length, crossBabs: cross.babs.length },
    verses,
    babs,
  };
}

// -------------------------------------------------------------------- report

const cell = (s) => String(s).replace(/\|/g, '\\|');

export function renderReport(cmp, primary) {
  const { counts, verses, babs } = cmp;
  const babOf = (n) => primary.babs.filter((b) => b.start < n).pop().name;
  const perCat = {};
  for (const v of verses) {
    for (const d of v.diffs) {
      perCat[d.cat] ??= { diffs: 0, verses: new Set() };
      perCat[d.cat].diffs++;
      perCat[d.cat].verses.add(v.number);
    }
  }
  const wordingVerses = verses.filter((v) => v.diffs.some((d) => d.cat === 'wording' || d.cat === 'boundary'));
  const spellingVerses = verses.filter((v) => !wordingVerses.includes(v));
  const ok = (cond) => (cond ? '✓' : '✗');
  const p = SOURCES.primary;
  const c = SOURCES.crossCheck;

  const table = (list) => [
    '| # | Bab | Primary | Cross-check | Differences (primary / cross-check) |',
    '|---|---|---|---|---|',
    ...list.map((v) => {
      const diffs = v.diffs.map((d) => `${cell(d.a || '—')} / ${cell(d.b || '—')} _(${d.cat})_`).join('<br>');
      return `| ${v.number} | ${cell(babOf(v.number))} | ${cell(v.primary.sadr)} * ${cell(v.primary.ajuz)} | ${cell(v.cross.sadr)} * ${cell(v.cross.ajuz)} | ${diffs} |`;
    }),
  ];

  return [
    '# Source comparison report',
    '',
    '_Generated by `scripts/build-data.mjs`. Do not edit by hand._',
    '',
    `- **Primary** (shown in the app and copied verbatim to \`shatibiyyah.json\`; vocalized): [${p.repo}@${p.commit.slice(0, 7)}](${rawUrl(p)}) \`${p.file}\``,
    `- **Cross-check** (unvocalized): [${c.repo}@${c.commit.slice(0, 7)}](${rawUrl(c)}) \`${c.file}\``,
    '',
    '## Checks',
    '',
    `- Verses: primary ${counts.primary}, cross-check ${counts.cross} (expected ${EXPECTED_VERSES}) ${ok(counts.primary === EXPECTED_VERSES && counts.cross === EXPECTED_VERSES)}`,
    `- Babs: primary ${counts.primaryBabs}, cross-check ${counts.crossBabs} ${ok(counts.primaryBabs === counts.crossBabs)}`,
    `- Bab start verses identical: ${ok(!babs.some((b) => b.startDiffers))}`,
    '',
    'Text is compared word by word after removing tashkeel and tatweel and treating أ إ آ ٱ as ا and ى as ي',
    '(the same rules as the search). Every remaining difference is listed below. Categories are hints only;',
    'every row should be checked against a trusted printed edition.',
    '',
    '## Summary',
    '',
    `**${verses.length} verses differ** in at least one word: ${wordingVerses.length} with different words or a different`,
    `half-verse split, ${spellingVerses.length} with spelling or spacing differences only.`,
    '',
    '| Category | Differences | Verses |',
    '|---|---|---|',
    ...Object.keys(CATEGORIES)
      .filter((k) => perCat[k])
      .map((k) => `| ${CATEGORIES[k]} (\`${k}\`) | ${perCat[k].diffs} | ${perCat[k].verses.size} |`),
    '',
    `## 1. Different words or half-verse split (${wordingVerses.length} verses)`,
    '',
    ...table(wordingVerses),
    '',
    `## 2. Spelling or spacing only (${spellingVerses.length} verses)`,
    '',
    ...table(spellingVerses),
    '',
    `## 3. Bab names (${babs.length} differ)`,
    '',
    '| # | Start verse | Primary | Cross-check |',
    '|---|---|---|---|',
    ...babs.map((b) => `| ${b.index} | ${b.primary ? b.primary.start + 1 : '—'}${b.startDiffers ? ` / ${b.cross ? b.cross.start + 1 : '—'}` : ''} | ${cell(b.primary?.name ?? '—')} | ${cell(b.cross?.name ?? '—')} |`),
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------- main

async function fetchSources() {
  mkdirSync(path.join(ROOT, 'sources'), { recursive: true });
  for (const s of Object.values(SOURCES)) {
    const res = await fetch(rawUrl(s));
    if (!res.ok) throw new Error(`${rawUrl(s)}: HTTP ${res.status}`);
    writeFileSync(path.join(ROOT, 'sources', s.file), await res.text());
  }
}

export function build() {
  const primary = parseMatnTxt(readSource('primary'));
  const cross = parseShatibiyaJs(readSource('crossCheck'));
  const verses = buildVerses(primary);
  const cmp = compareSources(primary, cross);
  return { verses, cmp, report: renderReport(cmp, primary) };
}

export function serializeJson(verses) {
  return '[\n' + verses.map((v) => JSON.stringify(v)).join(',\n') + '\n]\n';
}

async function main() {
  if (process.argv.includes('--fetch')) await fetchSources();
  const { verses, cmp, report } = build();
  const out = path.join(ROOT, 'data');
  mkdirSync(out, { recursive: true });
  const json = serializeJson(verses);
  writeFileSync(path.join(out, 'shatibiyyah.json'), json);
  writeFileSync(
    path.join(out, 'shatibiyyah.js'),
    "/* Generated from shatibiyyah.json by scripts/build-data.mjs. */\n(window.MATN_DATA = window.MATN_DATA || {})['shatibiyyah'] = " + json.trimEnd() + ';\n'
  );
  writeFileSync(path.join(out, 'diff-report.md'), report);
  console.log(`shatibiyyah.json: ${verses.length} verses`);
  console.log(`diff-report.md: ${cmp.verses.length} verses differ, ${cmp.babs.length} bab names differ`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
