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
  }}
});

export function normalizeDictionaryWord(value) {
  return String(value ?? "").trim().toLocaleLowerCase().replace(/\\s+/g, " ");
}

export function lookupDictionaryWord(word, subject = "all") {
  const key = normalizeDictionaryWord(word);
  if (!key) return { status: "empty" };
  const record = DICTIONARY_ENTRIES[key];
  if (!record) return { status: "not_found" };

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
