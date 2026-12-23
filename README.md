# المتون

Static, offline, mobile-first RTL web app to search moton (starting with حرز الأماني ووجه التهاني) and compare متشابه wording. No backend, no dependencies.

The landing page lists every matn in `data/moton.js`; ready ones open into the tabs below (الشاطبية، الدرة، الطيبة); a matn without data shows as «قريبًا».

## Use

- Open `index.html` directly (works from `file://`), or serve the folder: `npm run serve` → http://localhost:8000.
- Hosted on any static host (e.g. GitHub Pages) it installs as an app and works offline through `sw.js`.

The design follows classic printed editions of the poem: ivory paper, Amiri naskh, sadr from the right margin and ajuz to the left, centered bab titles, readers' names in crimson, arabesque frames. Phones get a bottom tab bar and bottom sheets; wide screens get top tabs and two-column verses. Settings (⚙): text size, light/dark/auto theme, reader-name colors.

Tabs:
- **المتن**: the whole poem, bab by bab, with a bab jump menu.
- **بحث**: exact word, part of word, phrase, or two words in one verse. Text is always shown with tashkeel; search ignores tashkeel/tatweel and treats أ إ آ ٱ = ا, ءا = ا (القرءان = القرآن), ى = ي, ة = ه. Optional prefixes و ف ب ل ك ال (also لل as in للناس، لله). Bab filter; tap a verse to see the verses around it.
- **مواضع الكلمة**: every occurrence with the words before and after, sorted and grouped by the neighbouring words so similar wording sits together.
- **أبيات متشابهة**: verses sharing two or more consecutive words with a given verse, rarest shared wording first.
  «قارن مع» compares across moton instead: a verse against another matn, or, with no verse picked, every verse pair the two share wording in (e.g. 153 pairs between الشاطبية and الدرة). Tapping the other matn's verse opens it there, compared back.

Commentaries: الشاطبية has الوافي في شرح الشاطبية (عبد الفتاح القاضي, [Shamela book 38075](https://shamela.ws/book/38075)) and الطيبة has شرح طيبة النشر لابن الناظم ([book 29596](https://shamela.ws/book/29596)); `npm run fetch:wafi` / `fetch:nazim`, then `npm run build:sharh`. A commentary appears under the verse in the verse sheet, and under each bayt in المتن with the «الشرح تحت كل بيت» switch. Verses the book explains together share one commentary, shown after the last of them. It loads the first time it is shown; reports in `data/<matn>-<sharh>-report.md`.

- **المحفوظ**: verses starred from the verse sheet («حفظ»), each with an optional note, in poem order; saved verses get a gold star in every list. Export/import as a JSON file (merging: new verses are added, the more recently edited note wins).

Stored in this browser (`src/store.js`, localStorage): `moton-prefs` (display settings), `moton-resume` (last matn, and per matn the last tab and bab: the landing page offers «تابع من حيث توقفت», and a matn reopens on its last bab), `moton-saved-v1` (saved verses and notes). Storage can be cleared, so the doc page and the المحفوظ tab point to export.

رموز (the letters and words that stand for readers) are colored blue, only where a source marks them (`npm run build:rumuz` → `data/<matn>-rumuz.js` + report): الطيبة from Ibn al-Nazim's quotations, which put each ramz in parentheses (المقدمة left out, and a checked list of parenthesized non-rumuz words unmarked); الشاطبية from [ibra700m/Shatibiyyah](https://github.com/ibra700m/Shatibiyyah) (pinned in `sources/`, tagged in 662 of 1173 verses, no license stated); الدرة none. Marks are carried to our text by aligning the verses letter by letter; a letter is kept only when a neighbour aligns too. Settings can turn the color off.

Tap any verse for a sheet with the verses around it: step to the previous/next verse, copy it, open its similar verses, or tap a word to see all its occurrences.

Reader names (نافع، ورش، ابن ذكوان…) are detected automatically in `src/readers.js`; خلف and علي are skipped as ambiguous (خُلْف, على).

The URL hash holds the state, so any view can be bookmarked or shared.

`doc.html` (linked from the landing page and settings) explains the app to its users, in Arabic: what it does, where each matn and commentary comes from, how search and متشابه work, known limits and rights. Update it with the data.

## Adding a matn

1. Put its verses in `data/<id>.js`: `(window.MATN_DATA = window.MATN_DATA || {})['<id>'] = [{number, bab, sadr, ajuz}, …];`
2. In `data/moton.js`, set its entry to `status: 'ready'` with `data`, `verses`, `babs`, and optionally `readers` (names to color) and `examples`.
3. Add the data file to `ASSETS` in `sw.js`.

Tests check the counts against the data and that the file is cached. A matn's data loads only when it is opened.

## Data

| File | |
|---|---|
| `sources/` | Pinned copies of the two sources (commit SHAs and sha256 in `scripts/build-data.mjs`). |
| `data/shatibiyyah.json` | `{number, bab, sadr, ajuz}` × 1173, copied verbatim from the primary source `matn.txt` (vocalized). |
| `data/shatibiyyah.js` | Same data as a script, so the app works without a server. |
| `sources/<id>.shamela.txt` | طيبة النشر ([book 7795](https://shamela.ws/book/7795)) and الدرة المضية ([book 7749](https://shamela.ws/book/7749)) from Shamela, both ed. محمد تميم الزعبي; `npm run fetch:tayyibah` / `fetch:durrah`. |
| `data/tayyibah.json`, `data/durrah.json` | 1015 and 241 verses, verbatim; babs placed by the printed verse counts (`npm run build:shamela`). |
| `data/<id>-report.md` | Bab boundaries vs. Shamela heading positions, metadata fixes with their evidence, and tashkeel slips in the digital text. |
| `data/diff-report.md` | Every difference between `matn.txt` and the unvocalized cross-check `shatibiya.js`. |

```sh
npm run build:data      # regenerate data/ from sources/
npm run fetch:sources   # re-download the pinned sources, then build
npm test                # node --test
```

Verse text is never edited by the build. Corrections belong in the sources, after checking `diff-report.md` against a printed edition.

`fonts/`: Amiri (Arabic subset, SIL Open Font License, see `fonts/OFL.txt`).

After changing app files, keep `sw.js` `ASSETS` in sync (a test checks this).
