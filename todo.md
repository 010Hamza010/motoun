Build a static, mobile-first, RTL Arabic web app to search
حرز الأماني (الشاطبية), mainly to compare متشابه wording.

DATA
- Primary: shatibiya.js from
  github.com/Elghamry-Apps/mutashabihat
- Cross-check: matn.txt from
  github.com/LamisIbraheem/shatibiyyah
- Convert to shatibiyyah.json:
  {number, bab, sadr, ajuz}
- Verify 1173 verses and report every difference between
  the two sources. Never write or "fix" verse text
  yourself.

SEARCH
- Ignore tashkeel and tatweel; unify أ إ آ ا, and ى ي.
  Keep the original text for display.
- Modes: exact word, part of word, phrase,
  two words in the same verse.
- Also match attached prefixes (و ف ب ل ك ال).
- Show total count, verse number, bab, highlighted matches.
- Filter by bab; tap a verse to see the verses around it.

MUTASHABIH
- List all occurrences of a word side by side with the
  words before and after it.
- For each verse, suggest similar verses that share
  two or more consecutive words.

No backend. Works offline. Show me a plan first.
