#!/usr/bin/env node
// Downloads a Shamela book page by page and saves its text, one paragraph per
// line, with HTML tags removed and nothing else changed. Pages are fetched one
// per second (Shamela's robots.txt allows crawling).
//
//   node scripts/fetch-shamela.mjs <book id> <output file>
//   node scripts/fetch-shamela.mjs 7795 sources/tayyibah.shamela.txt
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

// The book text of one page: the paragraphs of <div class="nass">.
export function pageParagraphs(page) {
  const nass = page.match(/<div class="nass[^"]*"[^>]*>([\s\S]*?)<\/div>/);
  if (!nass) return [];
  return [...nass[1].matchAll(/<p>([\s\S]*?)<\/p>/g)]
    .map((m) => m[1].replace(/<a href="#p\d+"[\s\S]*?<\/a>/g, '')) // per-paragraph copy button
    .map((p) => decodeEntities(p.replace(/<[^>]+>/g, '')).trim())
    .filter(Boolean);
}

// Network errors and server errors are retried with a growing pause, so one
// dropped connection does not lose a long download.
async function fetchPage(url, tries = 6) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'moton-search (+https://shamela.ws/robots.txt)' } });
      if (res.ok || res.status === 404) return res;
      if (res.status < 500 && res.status !== 429) throw Object.assign(new Error(`${url}: HTTP ${res.status}`), { fatal: true });
      if (attempt >= tries) throw new Error(`${url}: HTTP ${res.status}`);
    } catch (err) {
      if (err.fatal || attempt >= tries) throw err;
    }
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }
}

async function main() {
  const [book, out] = process.argv.slice(2);
  if (!book || !out) throw new Error('usage: fetch-shamela.mjs <book id> <output file>');
  const lines = [];
  for (let page = 1; ; page++) {
    const res = await fetchPage(`https://shamela.ws/book/${book}/${page}`);
    if (res.status === 404) break; // past the last page
    lines.push(...pageParagraphs(await res.text()));
    process.stdout.write(`\rpage ${page}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  writeFileSync(out, lines.join('\n') + '\n');
  console.log(`\n${lines.length} lines → ${out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
