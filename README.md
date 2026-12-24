<div align="center">

<img src="icons/icon-192.png" width="96" height="96" alt="">

# مُتقِن · Mutqin

**Master the moton of the qirāʾāt: search them and compare their متشابه, offline.**

الشاطبية · الدرة · الطيبة, with الوافي, الإيضاح and شرح ابن الناظم under each bayt

[**Open the app →**](https://010hamza010.github.io/motoun/) &nbsp;·&nbsp; [▶ Watch the 1-minute demo](https://010hamza010.github.io/motoun/doc.html#demo) &nbsp;·&nbsp; [About the sources (Arabic)](https://010hamza010.github.io/motoun/doc.html)

![Offline](https://img.shields.io/badge/works-offline-1d5a8e)
![No dependencies](https://img.shields.io/badge/dependencies-none-a3242c)
![Installable](https://img.shields.io/badge/PWA-installable-b08a3e)
![Tests](https://img.shields.io/badge/tests-node%20--test-6a604f)

</div>

<p align="center">
  <img src="docs/screenshots/landing.jpg" width="230" alt="Landing page: the star pattern, resume card and matn cards">
  <img src="docs/screenshots/search.jpg" width="230" alt="Search for «سما» ignoring tashkeel, with رموز in blue">
  <img src="docs/screenshots/compare.jpg" width="230" alt="متشابه between الشاطبية and الدرة: verse pairs with shared words highlighted">
</p>

<p align="center"><a href="docs/demo.mp4"><img src="docs/demo-poster.jpg" width="200" alt="Demo video (56 s): tap to play"></a><br><sub>▶ <a href="docs/demo.mp4">Demo video</a> (56 s, also on the <a href="https://010hamza010.github.io/motoun/doc.html#demo">doc page</a>)</sub></p>

A static, mobile-first, right-to-left web app for people who memorize the
manẓūmāt of the qirāʾāt and need to tell near-identical verses apart. No
backend, no build step, no dependencies: open `index.html`, or install it on
a phone from the [live site](https://010hamza010.github.io/motoun/).

## Features

| | |
|---|---|
| **المتن** | Each poem bab by bab, as printed: sadr from the right margin, ajuz to the left, bab titles centered, reader names in crimson, **رموز in blue**. Optional commentary under every bayt. |
| **بحث** | Type a word or a phrase: it is searched whole, then as part of a word (or as two words anywhere in a verse), and the line above the results says which. The modes (exact word, part of a word, phrase, two words in one verse) stay under «خيارات البحث». Text is always shown with tashkeel; search ignores it, unifies أ إ آ ٱ / ى ي / ة ه / ءا ا, and can match attached و ف ب ل ك ال. |
| **المواضع** | Every occurrence of a word with the words around it, sorted and grouped by its neighbour, so similar wording sits together and the point where two verses part is visible. |
| **المتشابه** | Verses sharing two or more consecutive words, rarest shared wording first, **in one matn or between two** (151 verse pairs between الشاطبية and الدرة, 812 with الطيبة). |
| **المحفوظ** | Star a verse, write a note on it, find it later; export and import as JSON. |
| **Verse sheet** | Tap any verse: the verses around it, its commentary, copy, save, or tap words to search them. |
| **Comfort** | Light by default, dark with one tap (☾); four text sizes; resumes where you left off; every view has a shareable URL. |

<p align="center">
  <img src="docs/screenshots/sheet.jpg" width="230" alt="Verse sheet of الطيبة 107 with its رموز in blue">
  <img src="docs/screenshots/words.jpg" width="230" alt="Occurrences of «حرك» grouped by the following word">
  <img src="docs/screenshots/saved.jpg" width="230" alt="Saved verses with personal notes">
  <img src="docs/screenshots/read-dark.jpg" width="230" alt="باب هاء الكناية in dark mode">
</p>

<p align="center">
  <img src="docs/screenshots/desktop.jpg" width="760" alt="Wide screen: top tabs and sadr/ajuz side by side">
</p>

## Install it as an app

The site is a Progressive Web App: after the first visit everything,
including the commentaries, works without a connection.

- **Android (Chrome):** open the [live site](https://010hamza010.github.io/motoun/), then ⋮ → **Install app**.
- **iPhone (Safari):** Share → **Add to Home Screen**. Installing also keeps Safari from clearing saved verses after a few idle days.
- **APK / Play Store:** enter the site URL at [pwabuilder.com](https://www.pwabuilder.com) → Android.

Pushing to `master` redeploys GitHub Pages through `.github/workflows/static.yml`.

## Where the texts come from

Nothing is retyped or corrected by hand: each source is pinned (commit or
download date plus sha256) in `sources/`, and every build writes a report of
what it found. The one rule-based exception: a word of the Shatibiyya is
replaced where Shamela differs from two independent copies that agree.

| Text | Source | Notes |
|---|---|---|
| **الشاطبية**: 1173 verses, 78 babs | [Shamela 7754](https://shamela.ws/book/7754), ed. محمد تميم الزعبي | Checked word by word against [LamisIbraheem/shatibiyyah](https://github.com/LamisIbraheem/shatibiyyah) and [Elghamry-Apps/mutashabihat](https://github.com/Elghamry-Apps/mutashabihat). Where both copies agree against Shamela (26 words, mostly typos like «مُنْرَلَا»), their word is used; [report](data/shatibiyyah-report.md), remaining differences in [`data/diff-report.md`](data/diff-report.md). |
| **الدرة المضية**: 241 verses, 37 babs | [Shamela 7749](https://shamela.ws/book/7749), ed. محمد تميم الزعبي | Babs placed by the printed verse counts; [report](data/durrah-report.md). |
| **طيبة النشر**: 1015 verses, 64 babs | [Shamela 7795](https://shamela.ws/book/7795), ed. محمد تميم الزعبي | Two bab headings put back in order; [report](data/tayyibah-report.md). |
| **الوافي** (عبد الفتاح القاضي) | [Shamela 38075](https://shamela.ws/book/38075) | Matched by verse number: 1173 / 1173; [report](data/shatibiyyah-wafi-report.md). |
| **شرح ابن الناظم** | [Shamela 29596](https://shamela.ws/book/29596) | Verses unnumbered, matched by text: 1013 / 1015; [report](data/tayyibah-nazim-report.md). |
| **الإيضاح لمتن الدرة** (عبد الفتاح القاضي) | [ketabonline 102713](https://ketabonline.com/ar/books/102713) | Pages saved by `scripts/fetch-ketabonline.py`, text by `scripts/extract-ketabonline.mjs` (page footnotes, by the editor and the digital copy's preparer, left out). Matched by verse number: 241 / 241; [report](data/durrah-idah-report.md). |
| **رموز** of الدرة | الإيضاح's quotations, each ramz in parentheses | 216 verses (المقدمة left out), one letter per ramz; [report](data/durrah-rumuz-report.md). |
| **رموز** of الطيبة | Ibn al-Nazim's quotations, which put each ramz in parentheses | 727 verses (المقدمة left out); [report](data/tayyibah-rumuz-report.md). |
| **رموز** of الشاطبية | [ibra700m/Shatibiyyah](https://github.com/ibra700m/Shatibiyyah) | Tagged in 662 of 1173 verses; the rest stay uncolored; [report](data/shatibiyyah-rumuz-report.md). |

A ramz is colored only where a source marks it; nothing is guessed. Marks are
carried onto our text by aligning the two editions letter by letter, and a
letter is kept only when its neighbour aligns too.

The in-app [doc page](https://010hamza010.github.io/motoun/doc.html) explains all of this in Arabic for readers.

## Development

```sh
npm run serve     # http://localhost:8000 (or just open index.html)
npm test          # node --test: 114 tests, no packages to install
```

| Command | What it does |
|---|---|
| `npm run build:shamela` | The three moton (`data/<id>.json`) from the Shamela copies; the Shatibiyya with its 2-of-3 fixes |
| `npm run build:data` | `data/diff-report.md`: the Shatibiyya against the two GitHub copies |
| `npm run build:sharh` | The commentaries, one file per matn, attached verse by verse |
| `npm run build:rumuz` | The رموز ranges to color, from the marked sources |
| `npm run fetch:*` | Re-download a pinned source (`shatibiyyah`, `durrah`, `tayyibah`, `wafi`, `nazim`, and `idah`, and `sources` for the GitHub copies) |

```
index.html, doc.html    the app and its Arabic doc page (with the demo video)
docs/                   README screenshots, demo.mp4 and its poster
src/                    plain browser scripts (UMD, so tests load them too)
  app.js                UI, URL state, verse sheet
  search.js corpus.js normalize.js   search and Arabic normalization
  mutashabih.js         concordance, similar verses, pairs between moton
  readers.js store.js   reader names; saved verses and resume (localStorage)
  pattern.js motion.js  the star pattern; quiet entrance motion
data/                   built verses, commentaries, رموز, and their reports
sources/                pinned copies of every source
scripts/                the builders above
sw.js                   offline cache (a test keeps it in sync)
```

### Adding a matn

1. Put its verses in `data/<id>.js`: `(window.MATN_DATA = window.MATN_DATA || {})['<id>'] = [{number, bab, sadr, ajuz}, …];`
2. In `data/moton.js`, set its entry to `status: 'ready'` with `data`, `verses`, `babs`, and optionally `readers`, `examples`, `sharh` and `rumuz`.
3. Add its files to `ASSETS` in `sw.js`.

Tests check the counts against the data and that every file is cached. A matn's data loads only when it is opened.

## Privacy and storage

Everything runs in the browser. Settings, the last place read, and saved
verses with notes stay in that browser's `localStorage` (`moton-prefs`,
`moton-resume`, `moton-saved-v1`) and are never sent anywhere. Clearing site
data erases them, so export saved verses from the المحفوظ tab now and then.

## Credits and rights

- The three moton are classical texts in the public domain. Editions and
  digital transcriptions belong to their editors and to [al-Maktaba al-Shamela](https://shamela.ws).
- **الوافي** and **الإيضاح** are by a modern author (d. 1403 AH) and are under copyright. They are included here for personal study.
- The GitHub sources ([LamisIbraheem](https://github.com/LamisIbraheem/shatibiyyah), [Elghamry-Apps](https://github.com/Elghamry-Apps/mutashabihat), [ibra700m](https://github.com/ibra700m/Shatibiyyah)) state no license. Check with their authors before any public or commercial reuse.
- Font: [Amiri](https://github.com/aliftype/amiri), SIL Open Font License (`fonts/OFL.txt`).
