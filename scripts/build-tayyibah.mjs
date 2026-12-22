#!/usr/bin/env node
// Builds data/tayyibah.json (+ a .js copy for the app) from the Shamela text of
// متن طيبة النشر (sources/tayyibah.shamela.txt, see fetch-shamela.mjs), and
// writes data/tayyibah-report.md. Verse text is copied verbatim; nothing is
// corrected.
//
// Bab boundaries come from the verse counts the edition prints after each
// heading, «(١٠٢)», not from where the headings sit in the Shamela text: many
// headings there are a few verses late (e.g. باب المد والقصر is placed before
// verse 167, while its first verse, «إن حرف مد…», is 162 = 151 + 11). The
// report lists every heading that moved.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { ROOT, serializeJson } from './build-data.mjs';

export const SOURCE = {
  file: 'tayyibah.shamela.txt',
  url: 'https://shamela.ws/book/7795',
  edition: 'تحقيق محمد تميم الزعبي، دار الهدى، جدة، الطبعة الأولى ١٤١٤هـ',
  fetched: '2026-12-22',
  sha256: 'd118584255084e6a5bd28e5d18086ad591b328abd9908593bf98a374aed8e492',
};
export const EXPECTED_VERSES = 1015;

// Heading order the counts cannot reveal: Shamela puts باب وقف حمزة before
// باب السكت (both before verse 246), but the poem treats السكت first. Bab
// boundaries only; verse text is untouched.
export const ORDER_FIXES = [
  {
    move: 'بَابُ السَّكْتِ',
    before: 'بَابُ وَقفِ حَمْزَةَ',
    evidence: 'verse 235 «وَالسَّكْتُ عَنْ حَمْزةَ…» opens باب السكت (5 verses), and verse 240 «إِذَا اعْتَمَدْتَ الْوَقْفَ خَفِّفْ هَمْزَهْ» opens باب وقف حمزة (14 verses)',
  },
];

const arNum = (s) => Number(s.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660));
const VERSE = /^([٠-٩]+)\s*-\s*(.*)$/;
const COUNTED = /^(.*?)\s*\(([٠-٩]+)\)$/;
// Not part of the poem: basmala, separators, the book card, the closing line.
const SKIP = [/^بِسْمِ اللهِ/, /^\* \* \*$/, /^\.\.\.$/, /^الكتاب:/, /^تَأْلِيفُ:/, /^ملحوظة:/, /^تَمَّ بِحَمْدِ اللهِ/];

export function readSource() {
  const text = readFileSync(path.join(ROOT, 'sources', SOURCE.file), 'utf8');
  if (createHash('sha256').update(text).digest('hex') !== SOURCE.sha256) {
    throw new Error(`sources/${SOURCE.file} does not match the pinned sha256`);
  }
  return text;
}

// Lines → verses [{number, sadr, ajuz}] and headings [{name, count|null, at}],
// where `at` is the number of the verse that follows the heading in the text.
export function parseShamelaMatn(text) {
  const verses = [];
  const headings = [];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (SKIP.some((re) => re.test(line))) continue;
    const v = line.match(VERSE);
    if (v) {
      const halves = v[2].split('...');
      if (halves.length !== 2) throw new Error(`verse ${v[1]}: expected one "..." between the halves`);
      verses.push({ number: arNum(v[1]), sadr: halves[0].trim(), ajuz: halves[1].trim() });
      continue;
    }
    const c = line.match(COUNTED);
    headings.push({ name: (c ? c[1] : line).replace(/\s*:$/, ''), count: c ? arNum(c[2]) : null, at: verses.length + 1 });
  }
  return { verses, headings };
}

// Bab ranges from the printed counts. A heading without a count directly
// followed by another heading is a group title («باب الإدغام الصغير:» before
// its فصول) and is joined to the first of them; one followed by verses takes
// its length from the Shamela positions, the only information there is.
export function applyOrderFixes(headings, fixes) {
  const out = headings.slice();
  for (const fix of fixes) {
    const from = out.findIndex((h) => h.name.startsWith(fix.move));
    const to = out.findIndex((h) => h.name.startsWith(fix.before));
    if (from < 0 || to < 0) throw new Error(`order fix: heading «${from < 0 ? fix.move : fix.before}» not found`);
    if (from > to) out.splice(to, 0, out.splice(from, 1)[0]);
  }
  return out;
}

export function babsFromHeadings(headings, total) {
  const list = [];
  for (let k = 0; k < headings.length; k++) {
    const h = headings[k];
    const next = headings[k + 1];
    if (h.count === null && next && next.at === h.at) {
      headings[k + 1] = { ...next, name: `${h.name}: ${next.name}`, group: h.name };
      continue;
    }
    list.push(h);
  }
  const babs = [];
  let start = 1;
  list.forEach((h, k) => {
    const count = h.count ?? (k + 1 < list.length ? list[k + 1].at : total + 1) - h.at;
    babs.push({ name: h.name, start, count, printed: h.count, at: h.at, group: h.group });
    start += count;
  });
  if (start !== total + 1) throw new Error(`bab counts cover ${start - 1} verses, expected ${total}`);
  return babs;
}

export function buildVerses({ verses }, babs) {
  if (verses.length !== EXPECTED_VERSES) throw new Error(`${verses.length} verses, expected ${EXPECTED_VERSES}`);
  verses.forEach((v, i) => {
    if (v.number !== i + 1) throw new Error(`verse numbering breaks at ${i + 1} (found ${v.number})`);
    if (!v.sadr || !v.ajuz) throw new Error(`verse ${v.number}: empty half`);
  });
  return verses.map((v) => {
    const bab = babs.filter((b) => b.start <= v.number).pop();
    return { number: v.number, bab: bab.name, sadr: v.sadr, ajuz: v.ajuz };
  });
}

// Tashkeel slips in the digital text, reported (not fixed): a mark with no
// letter before it (e.g. «َربَّنا»), or two vowel marks on one letter («الْحَمْدُِ»).
const VOWEL = 'ً-ِْ';
export function markSlips(text) {
  const slips = [];
  for (const m of text.matchAll(new RegExp(`(^|\\s)[\\u064B-\\u0652]+\\S*`, 'g'))) slips.push({ kind: 'mark without letter', word: m[0].trim() });
  for (const m of text.matchAll(new RegExp(`\\S*[${VOWEL}]\\u0651?[${VOWEL}]\\S*`, 'g'))) slips.push({ kind: 'two vowel marks', word: m[0] });
  return slips;
}

export function renderReport(parsed, babs, verses) {
  const cell = (s) => String(s).replace(/\|/g, '\\|');
  const moved = babs.filter((b) => b.printed !== null && b.at !== b.start);
  const uncounted = babs.filter((b) => b.printed === null);
  const slips = verses.flatMap((v) => [['sadr', v.sadr], ['ajuz', v.ajuz]].flatMap(([half, t]) => markSlips(t).map((s) => ({ ...s, number: v.number, half }))));
  return [
    '# طيبة النشر: source report',
    '',
    '_Generated by `scripts/build-tayyibah.mjs`. Do not edit by hand._',
    '',
    `- **Source**: [Shamela book 7795](${SOURCE.url}), ${SOURCE.edition}; fetched ${SOURCE.fetched} with \`scripts/fetch-shamela.mjs\` into \`sources/${SOURCE.file}\`.`,
    '- Verse text is copied verbatim into `tayyibah.json`. Nothing below has been corrected.',
    '',
    '## Checks',
    '',
    `- Verses numbered 1–${verses.length} without gaps, each split into sadr and ajuz: ✓`,
    `- Babs: ${babs.length}; the printed counts plus ${uncounted.length} uncounted headings cover all ${verses.length} verses: ✓`,
    '',
    '## Bab boundaries',
    '',
    ...(ORDER_FIXES.length ? [
      'Heading order corrected (bab boundaries only; verse text untouched):',
      '',
      ...ORDER_FIXES.map((f) => `- «${f.move}» moved before «${f.before}»: ${f.evidence}.`),
      '',
    ] : []),
    `Boundaries follow the verse count printed after each heading. ${moved.length} headings sit elsewhere in the Shamela text`,
    `(shown under "Shamela"). ${uncounted.length} headings have no count; their length comes from the Shamela positions and should be checked against the printed edition.`,
    '',
    '| # | Bab | Verses | Printed count | Shamela | Note |',
    '|---|---|---|---|---|---|',
    ...babs.map((b, i) => {
      const note = [
        b.printed === null ? 'no printed count' : '',
        b.printed !== null && b.at !== b.start ? `heading ${b.at - b.start > 0 ? b.at - b.start + ' verses late' : b.start - b.at + ' verses early'}` : '',
        b.group ? `group title «${cell(b.group)}» joined` : '',
      ].filter(Boolean).join('; ');
      return `| ${i + 1} | ${cell(b.name)} | ${b.start}–${b.start + b.count - 1} | ${b.printed ?? '—'} | before ${b.at} | ${note} |`;
    }),
    '',
    `## Tashkeel slips (${slips.length})`,
    '',
    'Marks with no letter before them, or two vowel marks on one letter. They are shown as they are in the app; search ignores them.',
    '',
    '| Verse | Half | Kind | Word |',
    '|---|---|---|---|',
    ...slips.map((s) => `| ${s.number} | ${s.half} | ${s.kind} | ${cell(s.word)} |`),
    '',
  ].join('\n');
}

export function build() {
  const parsed = parseShamelaMatn(readSource());
  const babs = babsFromHeadings(applyOrderFixes(parsed.headings, ORDER_FIXES), parsed.verses.length);
  const verses = buildVerses(parsed, babs);
  return { verses, babs, report: renderReport(parsed, babs, verses) };
}

function main() {
  const { verses, babs, report } = build();
  const json = serializeJson(verses);
  writeFileSync(path.join(ROOT, 'data', 'tayyibah.json'), json);
  writeFileSync(
    path.join(ROOT, 'data', 'tayyibah.js'),
    "/* Generated from tayyibah.json by scripts/build-tayyibah.mjs. */\n(window.MATN_DATA = window.MATN_DATA || {})['tayyibah'] = " + json.trimEnd() + ';\n'
  );
  writeFileSync(path.join(ROOT, 'data', 'tayyibah-report.md'), report);
  console.log(`tayyibah.json: ${verses.length} verses, ${babs.length} babs`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
