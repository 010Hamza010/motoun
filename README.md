# البحث في الشاطبية

Static, offline, mobile-first RTL web app to search حرز الأماني ووجه التهاني and compare متشابه wording. No backend, no dependencies.

## Use

- Open `index.html` directly (works from `file://`), or serve the folder: `npm run serve` → http://localhost:8000.
- Hosted on any static host (e.g. GitHub Pages) it installs as an app and works offline through `sw.js`.

The design follows classic printed editions of the poem: ivory paper, Amiri naskh, sadr from the right margin and ajuz to the left, centered bab titles, readers' names in crimson, arabesque frames. Phones get a bottom tab bar and bottom sheets; wide screens get top tabs and two-column verses. Settings (⚙): text size, light/dark/auto theme, reader-name colors.

Tabs:
- **المتن**: the whole poem, bab by bab, with a bab jump menu.
- **بحث**: exact word, part of word, phrase, or two words in one verse. Text is always shown with tashkeel; search ignores tashkeel/tatweel and treats أ إ آ ٱ = ا, ءا = ا (القرءان = القرآن), ى = ي, ة = ه. Optional prefixes و ف ب ل ك ال (also لل as in للناس، لله). Bab filter; tap a verse to see the verses around it.
- **مواضع الكلمة**: every occurrence with the words before and after, sorted and grouped by the neighbouring words so similar wording sits together.
- **أبيات متشابهة**: verses sharing two or more consecutive words with a given verse, rarest shared wording first.

Tap any verse for a sheet with the verses around it: step to the previous/next verse, copy it, open its similar verses, or tap a word to see all its occurrences.

Reader names (نافع، ورش، ابن ذكوان…) are detected automatically in `src/readers.js`; خلف and علي are skipped as ambiguous (خُلْف, على).

The URL hash holds the state, so any view can be bookmarked or shared.

## Data

| File | |
|---|---|
| `sources/` | Pinned copies of the two sources (commit SHAs and sha256 in `scripts/build-data.mjs`). |
| `data/shatibiyyah.json` | `{number, bab, sadr, ajuz}` × 1173, copied verbatim from the primary source `matn.txt` (vocalized). |
| `data/shatibiyyah.js` | Same data as a script, so the app works without a server. |
| `data/diff-report.md` | Every difference between `matn.txt` and the unvocalized cross-check `shatibiya.js`. |

```sh
npm run build:data      # regenerate data/ from sources/
npm run fetch:sources   # re-download the pinned sources, then build
npm test                # node --test
```

Verse text is never edited by the build. Corrections belong in the sources, after checking `diff-report.md` against a printed edition.

`fonts/`: Amiri (Arabic subset, SIL Open Font License, see `fonts/OFL.txt`).

After changing app files, keep `sw.js` `ASSETS` in sync (a test checks this).
