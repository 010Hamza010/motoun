#!/usr/bin/env node
// Cross-checks the Shatibiyya shown in the app (data/shatibiyyah.json, built
// from Shamela by build-shamela.mjs) against two independent GitHub copies,
// and writes data/diff-report.md: every remaining difference, word by word.
// The same comparison fixes the Shamela typos, 2 of 3 (majorityFix).
//
//   node scripts/build-data.mjs           write the report
//   node scripts/build-data.mjs --fetch   re-download the pinned GitHub copies first
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { tokenize } = require('../src/normalize.js');

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXPECTED_VERSES = 1173;
// primary: vocalized; crossCheck: unvocalized.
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

// --------------------------------------------------------------- 2 of 3

// The Shamela edition shown in the app has typos of its own («ثَلاَتَةٌ»،
// «مُنْرَلَا», a dropped «ثُمَّ»). Where it differs in wording from both
// GitHub copies and those two agree, the vocalized copy's word is taken.
// Spelling differences (hamza seat, ة/ه, final ا/ى, spacing) are left as they
// are. Returns {verse, fixes: [{half, from, to}]}.
export function majorityFix(v, primary, cross) {
  const A = verseWords(v);
  const B = verseWords(primary);
  const C = verseWords(cross);
  const a = A.words.map((w) => w.n);
  const b = B.words.map((w) => w.n);
  const c = C.words.map((w) => w.n);
  const halfOf = (W, i) => (i < W.split ? 0 : 1);
  // Candidate edits: A words [s, e) → B words [bs, be).
  const edits = [];
  for (const r of diffRuns(a, b).runs) {
    const ra = a.slice(...r.a);
    const rb = b.slice(...r.b);
    if (ra.join('') === rb.join('')) continue; // spacing
    if (ra.length === rb.length) {
      ra.forEach((w, k) => {
        const i = r.a[0] + k;
        const halfEnd = i === A.split - 1 || i === a.length - 1;
        if (w !== rb[k] && wordCategory(w, rb[k], halfEnd) === 'wording') edits.push({ s: i, e: i + 1, bs: r.b[0] + k, be: r.b[0] + k + 1 });
      });
    } else edits.push({ s: r.a[0], e: r.a[1], bs: r.b[0], be: r.b[1] });
  }
  const halves = [v.sadr, v.ajuz];
  const fixes = [];
  // Right to left, so earlier offsets stay valid.
  for (const ed of edits.reverse()) {
    // The cross-check must read the same: the edit brings our words closer to
    // it, and every word put in is matched there.
    const fixed = [...a.slice(0, ed.s), ...b.slice(ed.bs, ed.be), ...a.slice(ed.e)];
    const dist = (x) => x.length + c.length - 2 * diffRuns(x, c).matches.length;
    const matched = new Set(diffRuns(fixed, c).matches.map(([i]) => i));
    let agree = dist(fixed) < dist(a);
    for (let i = ed.s; i < ed.s + ed.be - ed.bs; i++) if (!matched.has(i)) agree = false;
    if (!agree) continue;
    // Never across the half-verse boundary, in either copy.
    const bh = ed.be > ed.bs ? halfOf(B, ed.bs) : null;
    if (bh !== null && halfOf(B, ed.be - 1) !== bh) continue;
    const to = bh === null ? '' : primary[bh ? 'ajuz' : 'sadr'].slice(B.words[ed.bs].s, B.words[ed.be - 1].e);
    let h, start, end, insert;
    if (ed.e > ed.s) {
      h = halfOf(A, ed.s);
      if (halfOf(A, ed.e - 1) !== h || (bh !== null && bh !== h)) continue;
      start = A.words[ed.s].s;
      end = A.words[ed.e - 1].e;
      insert = to;
    } else {
      // A word missing in our text: put it after the word before it.
      h = bh;
      const prev = ed.s - 1;
      if (prev >= 0 && halfOf(A, prev) === h) {
        start = end = A.words[prev].e;
        insert = ' ' + to;
      } else if (ed.s < a.length && halfOf(A, ed.s) === h) {
        start = end = A.words[ed.s].s;
        insert = to + ' ';
      } else continue;
    }
    // A word dropped: with one of the spaces around it.
    if (!insert && /\s/.test(halves[h][end] || '')) end++;
    else if (!insert && start > 0) start--;
    const from = halves[h].slice(start, end).trim();
    halves[h] = halves[h].slice(0, start) + insert + halves[h].slice(end);
    fixes.unshift({ half: h ? 'ajuz' : 'sadr', from, to });
  }
  return { verse: { ...v, sadr: halves[0], ajuz: halves[1] }, fixes };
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
const isWording = (d) => d.cat === 'wording' || d.cat === 'boundary';

export function renderReport(app, vsPrimary, vsCross) {
  const p = SOURCES.primary;
  const c = SOURCES.crossCheck;
  const babOf = (n) => app.verses[n - 1].bab;
  const rows = new Map();
  for (const [key, cmp] of [['primary', vsPrimary], ['cross', vsCross]]) {
    for (const v of cmp.verses) {
      const row = rows.get(v.number) || { number: v.number, primary: [], cross: [] };
      row[key] = v.diffs;
      rows.set(v.number, row);
    }
  }
  const all = [...rows.values()].sort((x, y) => x.number - y.number);
  const wording = all.filter((r) => r.primary.some(isWording) || r.cross.some(isWording));
  const spelling = all.filter((r) => !wording.includes(r));
  const perCat = {};
  for (const r of all) {
    for (const d of [...r.primary, ...r.cross]) {
      perCat[d.cat] ??= new Set();
      perCat[d.cat].add(r.number);
    }
  }
  const list = (ds) => ds.map((d) => `${cell(d.a || '—')} / ${cell(d.b || '—')} _(${d.cat})_`).join('<br>') || '=';
  const table = (rs) => [
    `| # | Bab | Our text | vs ${p.repo.split('/')[0]} | vs ${c.repo.split('/')[0]} |`,
    '|---|---|---|---|---|',
    ...rs.map((r) => {
      const v = app.verses[r.number - 1];
      return `| ${r.number} | ${cell(babOf(r.number))} | ${cell(v.sadr)} * ${cell(v.ajuz)} | ${list(r.primary)} | ${list(r.cross)} |`;
    }),
  ];
  const babStarts = (cmp) => cmp.babs.filter((b) => b.startDiffers).length;
  return [
    '# Source comparison report',
    '',
    '_Generated by `scripts/build-data.mjs`. Do not edit by hand._',
    '',
    '- **Our text** (shown in the app): Shamela book 7754, ed. محمد تميم الزعبي, with the 2-of-3 corrections listed in `shatibiyyah-report.md`.',
    `- **${p.repo}** (vocalized): [${p.repo}@${p.commit.slice(0, 7)}](${rawUrl(p)}) \`${p.file}\``,
    `- **${c.repo}** (unvocalized): [${c.repo}@${c.commit.slice(0, 7)}](${rawUrl(c)}) \`${c.file}\``,
    '',
    'Text is compared word by word after removing tashkeel and tatweel and treating أ إ آ ٱ as ا and ى as ي',
    '(the same rules as the search). Each cell reads "our word / their word"; "=" means no difference.',
    'Where both copies agree against our text, it was corrected, so what remains below is our text siding with',
    'one copy against the other, or all three differing.',
    '',
    '## Summary',
    '',
    `- Verses: ours ${app.verses.length}, ${p.repo} ${vsPrimary.counts.cross}, ${c.repo} ${vsCross.counts.cross}`,
    `- Bab starts that differ: ${babStarts(vsPrimary)} from ${p.repo} (${vsPrimary.counts.crossBabs} babs), ${babStarts(vsCross)} from ${c.repo} (${vsCross.counts.crossBabs} babs); ours has ${app.babs.length}`,
    `- **${all.length} verses differ** from at least one copy: ${wording.length} in wording or half-verse split, ${spelling.length} in spelling or spacing only`,
    '',
    '| Category | Verses |',
    '|---|---|',
    ...Object.keys(CATEGORIES).filter((k) => perCat[k]).map((k) => `| ${CATEGORIES[k]} (\`${k}\`) | ${perCat[k].size} |`),
    '',
    `## 1. Different words or half-verse split (${wording.length} verses)`,
    '',
    ...table(wording),
    '',
    `## 2. Spelling or spacing only (${spelling.length} verses)`,
    '',
    ...table(spelling),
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

// Our verses with their babs, in the shape compareSources takes.
export function readApp() {
  const verses = JSON.parse(readFileSync(path.join(ROOT, 'data', 'shatibiyyah.json'), 'utf8'));
  const babs = [];
  verses.forEach((v, i) => {
    if (!i || verses[i - 1].bab !== v.bab) babs.push({ start: i, name: v.bab });
  });
  return { verses, babs };
}

export function build() {
  const app = readApp();
  const vsPrimary = compareSources(app, parseMatnTxt(readSource('primary')));
  const vsCross = compareSources(app, parseShatibiyaJs(readSource('crossCheck')));
  return { vsPrimary, vsCross, report: renderReport(app, vsPrimary, vsCross) };
}

export function serializeJson(verses) {
  return '[\n' + verses.map((v) => JSON.stringify(v)).join(',\n') + '\n]\n';
}

async function main() {
  if (process.argv.includes('--fetch')) await fetchSources();
  const { vsPrimary, vsCross, report } = build();
  writeFileSync(path.join(ROOT, 'data', 'diff-report.md'), report);
  console.log(`diff-report.md: ${vsPrimary.verses.length} verses differ from ${SOURCES.primary.repo}, ${vsCross.verses.length} from ${SOURCES.crossCheck.repo}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
