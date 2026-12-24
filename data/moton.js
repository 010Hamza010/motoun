/* The moton on the platform, in the order shown on the landing page.
 *
 * To add a matn:
 *  1. Put its verses in data/<id>.js as
 *     (window.MATN_DATA = window.MATN_DATA || {})['<id>'] = [{number, bab, sadr, ajuz}, …];
 *  2. Set its entry below to status 'ready' with `data`, `verses` and `babs`
 *     (a test checks these against the data file).
 *  3. Add the data file to ASSETS in sw.js (a test checks this too).
 *
 * sharh (optional): {title, author, data} of a commentary, built by
 * scripts/build-sharh.mjs; its data file must be cached in sw.js too.
 *
 * rumuz (optional): {data, source} of the رموز to color, built by
 * scripts/build-rumuz.mjs from a source that marks them; cached in sw.js too.
 *
 * readers: names shown in crimson (normalized: no tashkeel, ة written ه).
 * `single` words, or `pairs` of [first words, allowed second words]. */
window.MOTON = [
  {
    id: 'shatibiyyah',
    status: 'ready',
    known: 'الشاطبية',
    title: 'حرز الأماني ووجه التهاني',
    subject: 'في القراءات السبع',
    author: 'الإمام القاسم بن فِيرُّه الشاطبي الرُّعيني الأندلسي',
    died: 590,
    data: 'data/shatibiyyah.js',
    verses: 1173,
    babs: 78,
    // Commentary shown under each bayt; loaded the first time it is shown.
    sharh: { title: 'الوافي في شرح الشاطبية', author: 'عبد الفتاح القاضي', data: 'data/shatibiyyah-wafi.js' },
    // Tagged in 662 verses by ibra700m/Shatibiyyah; the rest stay uncolored.
    rumuz: { data: 'data/shatibiyyah-rumuz.js', source: 'ibra700m/Shatibiyyah' },
    // The seven readers and their rawis. Left out on purpose: خلف (in the poem
    // mostly خُلْف, "disagreement") and علي (the same as على once ى = ي).
    readers: {
      single: ['نافع', 'قالون', 'ورش', 'البزي', 'قنبل', 'الدوري', 'السوسي', 'هشام', 'شعبه', 'حفص', 'حمزه', 'خلاد', 'الكسائي', 'عاصم'],
      pairs: [
        [['ابن'], ['عامر', 'كثير', 'ذكوان']],
        [['ابو', 'ابي', 'ابا'], ['عمرو', 'الحارث']],
      ],
    },
    examples: {
      search: [['وصل', 'word'], ['حبل الله', 'phrase'], ['سما علا', 'two'], ['همز', 'part']],
      words: ['وصل', 'الهمز', 'سما'],
      similar: [581, 845, 540],
    },
  },
  {
    id: 'durrah',
    status: 'ready',
    known: 'الدرة',
    title: 'الدرة المضية',
    subject: 'في القراءات الثلاث المتممة للعشر',
    author: 'الإمام محمد بن محمد ابن الجزري',
    died: 833,
    data: 'data/durrah.js',
    verses: 241,
    babs: 37,
    sharh: { title: 'الإيضاح لمتن الدرة', author: 'عبد الفتاح القاضي', data: 'data/durrah-idah.js' },
    // Marked in parentheses in الإيضاح's quotations (verses 10–241).
    rumuz: { data: 'data/durrah-rumuz.js', source: 'الإيضاح لمتن الدرة' },
    // أبو جعفر، يعقوب، خلف العاشر and their rawis, plus the base readers the
    // poem compares with («كحفص»، «كقالون»). Left out on purpose: روح (verse
    // 214 «فروح» is the Quranic word), يعقوب and إسحاق (هود), خلف (خُلْف).
    readers: {
      single: ['نافع', 'قالون', 'ورش', 'حمزه', 'الكسائي', 'عاصم', 'حفص', 'شعبه', 'هشام', 'رويس', 'ادريس'],
      pairs: [
        [['ابن'], ['وردان', 'جماز', 'عامر', 'كثير', 'ذكوان']],
        [['ابو', 'ابي', 'ابا'], ['جعفر', 'عمرو']],
      ],
    },
    examples: {
      search: [['حلا', 'word'], ['خير الانام', 'phrase'], ['افتح اضمم', 'two'], ['همز', 'part']],
      words: ['حلا', 'افتح', 'خاطب'],
      similar: [63, 86, 2],
    },
  },
  {
    id: 'tayyibah',
    status: 'ready',
    known: 'الطيبة',
    title: 'طيبة النشر',
    subject: 'في القراءات العشر',
    author: 'الإمام محمد بن محمد ابن الجزري',
    died: 833,
    data: 'data/tayyibah.js',
    verses: 1015,
    babs: 64,
    sharh: { title: 'شرح طيبة النشر', author: 'ابن الناظم', data: 'data/tayyibah-nazim.js' },
    // As Ibn al-Nazim's commentary prints them, in parentheses.
    rumuz: { data: 'data/tayyibah-rumuz.js', source: 'شرح ابن الناظم' },
    // The ten readers and their rawis. Left out on purpose: خلف (mostly خُلْف,
    // "disagreement"), روح (would also color الرُّوح in the farsh), and يعقوب
    // and إسحاق (also Quranic words discussed in the farsh).
    readers: {
      single: ['نافع', 'قالون', 'ورش', 'الازرق', 'الاصبهاني', 'البزي', 'قنبل', 'الدوري', 'السوسي', 'هشام', 'شعبه', 'حفص', 'حمزه', 'خلاد', 'الكسائي', 'عاصم', 'رويس', 'ادريس'],
      pairs: [
        [['ابن'], ['عامر', 'كثير', 'ذكوان', 'وردان', 'جماز']],
        [['ابو', 'ابي', 'ابا'], ['عمرو', 'جعفر', 'الحارث']],
      ],
    },
    examples: {
      search: [['الخلف', 'word'], ['وفي الكهف', 'phrase'], ['اضمم اشدد', 'two'], ['همز', 'part']],
      words: ['خلف', 'شفا', 'اضمم'],
      similar: [613, 730, 203],
    },
  },
];
