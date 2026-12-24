#!/usr/bin/env node
// Turns the reader pages of a ketabonline.com book, saved by
// fetch-ketabonline.py, into plain text: one paragraph per line, like the
// Shamela copies. The words are kept as they are; left out are the running
// head of each page («الإيضاح لمتن الدرة … (13)»), the footnotes at the foot
// of each page (by the editor and by whoever prepared the digital copy, not
// by the author), and the footnote marks «(1)» in the text.
//
//   node scripts/extract-ketabonline.mjs sources/ketabonline-102713 sources/durrah-idah.ketabonline.txt
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { decodeEntities } from './fetch-shamela.mjs';

// The page arrives inside an escaped JavaScript string.
const unescapeJs = (s) => s.replace(/\\u([0-9A-Fa-f]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\"/g, '"');

// The paragraphs of one page, in order: [{kind: 'p' | 'title', text}].
export function pageParagraphs(html, book, page) {
  const s = unescapeJs(html);
  const out = [];
  const re = /<(p|div) class="(g-paragraph|g-title)[^"]*"([^>]*)>([\s\S]*?)<\/\1>/g;
  for (const m of s.matchAll(re)) {
    // Only this page's paragraphs (the site also embeds other parts of the book).
    if (m[2] === 'g-paragraph' && !m[3].includes(`id="p-${book}-${page}-`)) continue;
    const text = decodeEntities(m[4].replace(/<a [^>]*class="g-copy"[\s\S]*?<\/a>/g, '').replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ').trim();
    if (text) out.push({ kind: m[2] === 'g-title' ? 'title' : 'p', text });
  }
  return out;
}

// Matched without tashkeel: the marks come in either order (شَّ / شّـَ).
const bare = (s) => s.replace(/[\u064B-\u0652]/g, '');
const RUNNING_HEAD = /^(?:\(\d+\)\s*)?الإيضاح لمتن الدرة .*للشيخ القاضي(?:\s*\(\d+\))?$/;
// «(1) التَّجْرِيدُ فِي عِلْمِ الْبَلَاغَةِ…», or «= …» for a footnote carried over from the page before.
const FOOTNOTE = /^(?:\(\d+\)|=)\s/;
const FOOTNOTE_MARK = /\s?\(\d+\)/g; // «شَخْصًا (1) ،», «أَبُو دَاوُدَ(3)»

// One page → {lines, footnotes}: the text lines, and how many footnote lines were left out.
export function cleanPage(paragraphs) {
  const lines = [];
  let footnotes = 0;
  let inFootnotes = false;
  for (const { text } of paragraphs) {
    if (RUNNING_HEAD.test(bare(text))) continue;
    if (FOOTNOTE.test(text)) inFootnotes = true; // to the end of the page
    if (inFootnotes) { footnotes++; continue; }
    const line = text.replace(FOOTNOTE_MARK, '').trim();
    if (line) lines.push(line);
  }
  return { lines, footnotes };
}

function main() {
  const [dir, out] = process.argv.slice(2);
  if (!dir || !out) throw new Error('usage: extract-ketabonline.mjs <pages dir> <output file>');
  const book = path.basename(dir).match(/(\d+)$/)?.[1];
  if (!book) throw new Error(`${dir}: expected a directory named ketabonline-<book id>`);
  const files = readdirSync(dir).filter((f) => /^page-\d+\.html$/.test(f)).sort();
  const lines = [];
  let pages = 0;
  let footnotes = 0;
  for (const f of files) {
    const page = Number(f.match(/\d+/)[0]);
    const paras = pageParagraphs(readFileSync(path.join(dir, f), 'utf8'), book, page);
    if (!paras.length) break; // past the last page
    const r = cleanPage(paras);
    lines.push(...r.lines);
    footnotes += r.footnotes;
    pages++;
  }
  writeFileSync(out, lines.join('\n') + '\n');
  console.log(`${pages} pages, ${lines.length} lines (${footnotes} footnote lines left out) → ${out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
