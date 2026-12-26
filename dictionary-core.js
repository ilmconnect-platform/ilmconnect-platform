export const DICTIONARY_ENTRIES = Object.freeze({
  bad: { subjects: ["english"], ur: "برا، خراب", sd: "خراب، بڇڙو", urExplanation: "کسی چیز کا اچھا یا درست نہ ہونا۔", sdExplanation: "ڪنهن شيءِ جو سٺو يا صحيح نه هجڻ." },
  nice: { subjects: ["english"], ur: "اچھا، خوشگوار", sd: "سٺو، وڻندڙ", urExplanation: "ایسی چیز یا بات جو پسند آئے۔", sdExplanation: "اهڙي شيءِ يا ڳالهه جيڪا وڻي." },
  good: { subjects: ["english"], ur: "اچھا، مفید، نیک", sd: "سٺو، فائديمند، نيڪ", urExplanation: "سیاق کے مطابق اچھے معیار، فائدے یا اخلاق کے لیے استعمال ہوتا ہے۔", sdExplanation: "حالت موجب سٺي معيار، فائدي يا اخلاق لاءِ استعمال ٿيندو آهي." },
  goat: { subjects: ["english", "biology"], ur: "بکری، بکرا", sd: "ٻڪري، ٻڪر", urExplanation: "ایک پالتو ممالیہ جانور۔", sdExplanation: "هڪ پالتو ٿڻائتو جانور." },
  god: { subjects: ["english"], ur: "خدا، معبود", sd: "خدا، معبود", urExplanation: "مذہبی یا فلسفیانہ سیاق میں استعمال ہونے والی اصطلاح۔", sdExplanation: "مذهبي يا فلسفياتي حوالي ۾ استعمال ٿيندڙ اصطلاح." },
  photosynthesis: { subjects: ["biology"], ur: "ضیائی تالیف", sd: "ضیائي ترڪيب", urExplanation: "وہ عمل جس میں سبز پودے روشنی کی توانائی استعمال کرکے کاربن ڈائی آکسائیڈ اور پانی سے غذا بناتے ہیں اور آکسیجن خارج کرتے ہیں۔", sdExplanation: "اهو عمل جنهن ۾ ساوا ٻوٽا روشنيءَ جي توانائي سان ڪاربان ڊاءِ آڪسائيڊ ۽ پاڻي مان خوراڪ ٺاهين ٿا ۽ آڪسيجن خارج ڪن ٿا." },
  inertia: { subjects: ["physics"], ur: "جمود", sd: "جمود", urExplanation: "کسی جسم کی یہ خاصیت کہ وہ اپنی سکون یا یکساں سیدھی حرکت کی حالت میں تبدیلی کی مزاحمت کرتا ہے۔", sdExplanation: "ڪنهن جسم جي اها خاصيت، جنهن سبب اهو پنهنجي سڪون يا هڪجهڙي سڌي حرڪت واري حالت ۾ تبديليءَ جي مخالفت ڪري ٿو." },
  atom: { subjects: ["chemistry"], ur: "ایٹم، جوہر", sd: "ايٽم، جوهر", urExplanation: "کسی عنصر کا سب سے چھوٹا ذرہ جو اس عنصر کی کیمیائی شناخت برقرار رکھتا ہے۔", sdExplanation: "ڪنهن عنصر جو سڀ کان ننڍڙو ذرڙو، جيڪو ان عنصر جي ڪيميائي سڃاڻپ برقرار رکي ٿو." },
  mitosis: { subjects: ["biology"], ur: "مساوی خلیاتی تقسیم", sd: "مساوي خلوي ورهاست", urExplanation: "خلیے کی تقسیم جس میں ایک خلیہ دو جینیاتی طور پر تقریباً یکساں دختر خلیے بناتا ہے۔", sdExplanation: "خلئي جي اهڙي ورهاست، جنهن ۾ هڪ خانو ٻه جينياتي طور لڳ ڀڳ هڪجهڙا نوان خانا ٺاهي ٿو." },
  cell: {
    subjects: ["biology", "english"], ambiguous: true,
    meanings: {
      biology: { ur: "خلیہ", sd: "خانو", urExplanation: "جانداروں کی ساخت اور کام کی بنیادی اکائی۔", sdExplanation: "جاندارن جي بناوت ۽ ڪم جو بنيادي ايڪو." },
      english: { ur: "چھوٹا خانہ، کوٹھڑی", sd: "ننڍو خانو، ڪوٺڙي", urExplanation: "عام انگریزی میں چھوٹے کمرے یا الگ حصے کے لیے بھی آتا ہے۔", sdExplanation: "عام انگريزيءَ ۾ ننڍي ڪمري يا الڳ حصي لاءِ به استعمال ٿئي ٿو." }
    }
  },
  force: { subjects: ["physics"], ur: "قوت", sd: "قوت", urExplanation: "دھکا یا کھینچاؤ جو جسم کی حرکت یا شکل بدل سکتا ہے؛ اس کی اکائی نیوٹن ہے۔", sdExplanation: "ڌڪو يا ڇڪ، جيڪو جسم جي حرڪت يا شڪل بدلائي سگهي ٿو؛ ان جو ايڪو نيوٽن آهي." },
  molecule: { subjects: ["chemistry"], ur: "سالمہ", sd: "ماليڪيول", urExplanation: "دو یا زیادہ ایٹموں کے کیمیائی بند سے مل کر بننے والا ذرہ۔", sdExplanation: "ٻن يا وڌيڪ ايٽمن جي ڪيميائي ڳانڍاپي سان ٺهندڙ ذرڙو." },
  element: { subjects: ["chemistry"], ur: "عنصر", sd: "عنصر", urExplanation: "خالص مادہ جو ایک ہی قسم کے ایٹموں پر مشتمل ہو۔", sdExplanation: "خالص مادو، جيڪو هڪ ئي قسم جي ايٽمن تي مشتمل هجي." },
  nucleus: { subjects: ["biology", "chemistry"], ambiguous: true, meanings: {
    biology: { ur: "مرکزہ", sd: "مرڪزڪ", urExplanation: "خلیے کا حصہ جس میں زیادہ تر جینیاتی مادہ موجود ہوتا ہے۔", sdExplanation: "خلئي جو اهو حصو، جنهن ۾ گهڻو ڪري جينياتي مادو موجود هوندو آهي." },
    chemistry: { ur: "جوہری مرکزہ", sd: "ايٽمي مرڪز", urExplanation: "ایٹم کا مرکزی حصہ جس میں پروٹون اور نیوٹران ہوتے ہیں۔", sdExplanation: "ايٽم جو مرڪزي حصو، جنهن ۾ پروٽان ۽ نيوٽران هوندا آهن." }
  }},
  diffusion: { subjects: ["biology", "chemistry"], ur: "انتشار", sd: "ڦهلاءُ", urExplanation: "ذرات یا سالمات کا زیادہ ارتکاز والے علاقے سے کم ارتکاز والے علاقے کی طرف پھیلنا۔", sdExplanation: "ذرڙن يا ماليڪيولن جو وڌيڪ مقدار واري هنڌ کان گهٽ مقدار واري هنڌ ڏانهن پکڙجڻ." },
  osmosis: { subjects: ["biology"], ur: "اسموسس، تناضح", sd: "اسموسس", urExplanation: "پانی کے سالمات کا نیم نفوذ پذیر جھلی سے کم حل شدہ مادے والے محلول سے زیادہ حل شدہ مادے والے محلول کی طرف خالص گزر۔", sdExplanation: "پاڻيءَ جي ماليڪيولن جو نيم نفوذپذير جھليءَ مان گهٽ محلول واري پاسي کان وڌيڪ محلول واري پاسي ڏانهن خالص گذر." },
  respiration: { subjects: ["biology"], ur: "تنفس، خلوی تنفس", sd: "تنفس، خلوي تنفس", urExplanation: "خلیوں میں غذا کے سالمات سے توانائی حاصل کرنے کا عمل؛ اس کی مختلف صورتیں ہو سکتی ہیں۔", sdExplanation: "خلين ۾ خوراڪ جي ماليڪيولن مان توانائي حاصل ڪرڻ جو عمل؛ ان جون مختلف صورتون ٿي سگهن ٿيون." },
  ecosystem: { subjects: ["biology"], ur: "ماحولیاتی نظام", sd: "ماحولياتي سرشتو", urExplanation: "کسی علاقے کے جانداروں اور ان کے غیر جاندار ماحول کے باہمی تعامل کا نظام۔", sdExplanation: "ڪنهن علائقي جي جاندارن ۽ انهن جي بي جان ماحول جي پاڻ ۾ لاڳاپن وارو سرشتو." },
  velocity: { subjects: ["physics"], ur: "سمتی رفتار", sd: "سمتي رفتار", urExplanation: "وقت کے لحاظ سے مقام کی تبدیلی کی شرح، جس کی سمت بھی ہوتی ہے۔", sdExplanation: "وقت سان گڏ جاءِ جي تبديليءَ جي شرح، جنهن جي هڪ سمت به هوندي آهي." },
  acceleration: { subjects: ["physics"], ur: "تعجیل", sd: "تعجيل", urExplanation: "وقت کے لحاظ سے سمتی رفتار کی تبدیلی کی شرح۔", sdExplanation: "وقت جي لحاظ کان سمتي رفتار جي تبديليءَ جي شرح." },
  mass: { subjects: ["physics", "chemistry"], ur: "کمیت", sd: "ڪتلو", urExplanation: "کسی جسم میں مادے کی مقدار کا پیمانہ؛ اسے عموماً کلوگرام میں ناپتے ہیں۔", sdExplanation: "ڪنهن جسم ۾ مادي جي مقدار جو ماپو؛ عام طور ڪلوگرام ۾ ماپيو ويندو آهي." },
  proton: { subjects: ["chemistry", "physics"], ur: "پروٹون", sd: "پروٽان", urExplanation: "مثبت برقی بار رکھنے والا زیرِ ایٹمی ذرہ جو عام ایٹم کے مرکزے میں پایا جاتا ہے۔", sdExplanation: "مثبت برقي بار رکندڙ ذيلي ايٽمي ذرڙو، جيڪو عام ايٽم جي مرڪز ۾ هوندو آهي." },
  compound: { subjects: ["chemistry"], ur: "مرکب", sd: "مرڪب", urExplanation: "ایسا خالص مادہ جس میں دو یا زیادہ عناصر مقررہ تناسب سے کیمیائی طور پر بندھے ہوں۔", sdExplanation: "اهڙو خالص مادو، جنهن ۾ ٻه يا وڌيڪ عنصر مقرر تناسب سان ڪيميائي طور ڳنڍيل هجن." },
  evaporation: { subjects: ["chemistry"], ur: "تبخیر، بخارات بننا", sd: "ٻاڦ ٿيڻ", urExplanation: "مائع کی سطح سے اس کا گیس میں تبدیل ہونا؛ یہ نقطۂ ابال سے کم درجۂ حرارت پر بھی ہو سکتا ہے۔", sdExplanation: "مائع جي مٿاڇري تان ان جو گئس ۾ تبديل ٿيڻ؛ اهو عمل ٽهڪڻ واري گرميءَ کان گهٽ گرميءَ تي به ٿي سگهي ٿو." }
});

export function normalizeDictionaryWord(value) {
  return String(value ?? "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

export function lookupDictionaryWord(word, subject = "all") {
  const key = normalizeDictionaryWord(word);
  if (!key) return { status: "empty" };
  if (!Object.prototype.hasOwnProperty.call(DICTIONARY_ENTRIES, key)) {
    return { status: "not_found" };
  }
  const record = DICTIONARY_ENTRIES[key];

  if (record.ambiguous) {
    if (subject === "all") return { status: "needs_subject", subjects: record.subjects };
    const meaning = record.meanings?.[subject];
    return meaning ? { status: "found", entry: meaning, subject } : { status: "needs_subject", subjects: record.subjects };
  }

  if (subject !== "all" && !record.subjects.includes(subject)) {
    return { status: "subject_mismatch", subjects: record.subjects };
  }
  return { status: "found", entry: record, subject: record.subjects[0] };
}
