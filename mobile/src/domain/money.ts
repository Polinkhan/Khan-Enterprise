// Money is stored as integer poisha (1 taka = 100 poisha). Never use floats for stored amounts.

export type Lang = 'bn' | 'en';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaDigits(s: string): string {
  return s.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

export function fromBanglaDigits(s: string): string {
  return s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

/** Parse user-typed taka ("1,250.5", "১২৫০") into poisha. Returns null if invalid. */
export function parseTaka(input: string): number | null {
  const clean = fromBanglaDigits(input).replace(/[,\s৳]/g, '');
  if (!/^-?\d+(\.\d{0,2})?$/.test(clean)) return null;
  const neg = clean.startsWith('-');
  const [whole, frac = ''] = clean.replace('-', '').split('.');
  const poisha = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return neg ? -poisha : poisha;
}

/** South-Asian grouping: 12,34,567 */
export function groupLakh(intPart: string): string {
  if (intPart.length <= 3) return intPart;
  const last3 = intPart.slice(-3);
  const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

/** Format poisha as "৳ ১২,৩৪৫.০০" (bn) or "Tk 12,345.00" (en). Hermes Intl for bn-BD is unreliable, so this is hand-rolled. */
export function formatTaka(poisha: number, lang: Lang = 'bn', withSymbol = true): string {
  const neg = poisha < 0;
  const abs = Math.abs(Math.round(poisha));
  const whole = groupLakh(String(Math.floor(abs / 100)));
  const frac = String(abs % 100).padStart(2, '0');
  let s = `${neg ? '-' : ''}${whole}.${frac}`;
  if (lang === 'bn') s = toBanglaDigits(s);
  if (!withSymbol) return s;
  return lang === 'bn' ? `৳ ${s}` : `Tk ${s}`;
}

const BN_0_99 = [
  'শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়',
  'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'উনিশ',
  'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আটাশ', 'ঊনত্রিশ',
  'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'ঊনচল্লিশ',
  'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'ঊনপঞ্চাশ',
  'পঞ্চাশ', 'একান্ন', 'বাহান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'ঊনষাট',
  'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'ঊনসত্তর',
  'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'ঊনআশি',
  'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'ঊননব্বই',
  'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই',
];

const EN_ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function en0_99(n: number): string {
  if (n < 20) return EN_ONES[n];
  return EN_TENS[Math.floor(n / 10)] + (n % 10 ? '-' + EN_ONES[n % 10] : '');
}

/** Split into crore / lakh / thousand / hundred / rest (Indian system). Crore part may itself be large. */
function split(n: number) {
  return {
    crore: Math.floor(n / 10_000_000),
    lakh: Math.floor((n % 10_000_000) / 100_000),
    thousand: Math.floor((n % 100_000) / 1000),
    hundred: Math.floor((n % 1000) / 100),
    rest: n % 100,
  };
}

function wordsBn(n: number): string {
  if (n === 0) return BN_0_99[0];
  const p = split(n);
  const out: string[] = [];
  if (p.crore) out.push(wordsBn(p.crore), 'কোটি');
  if (p.lakh) out.push(BN_0_99[p.lakh], 'লক্ষ');
  if (p.thousand) out.push(BN_0_99[p.thousand], 'হাজার');
  if (p.hundred) out.push(BN_0_99[p.hundred], 'শত');
  if (p.rest) out.push(BN_0_99[p.rest]);
  return out.join(' ');
}

function wordsEn(n: number): string {
  if (n === 0) return 'zero';
  const p = split(n);
  const out: string[] = [];
  if (p.crore) out.push(wordsEn(p.crore), 'crore');
  if (p.lakh) out.push(en0_99(p.lakh), 'lakh');
  if (p.thousand) out.push(en0_99(p.thousand), 'thousand');
  if (p.hundred) out.push(en0_99(p.hundred), 'hundred');
  if (p.rest) out.push(en0_99(p.rest));
  return out.join(' ');
}

/** "এক হাজার দুই শত পঞ্চাশ টাকা পঞ্চাশ পয়সা মাত্র" / "Taka one thousand two hundred fifty and fifty poisha only" */
export function amountInWords(poisha: number, lang: Lang = 'bn'): string {
  const abs = Math.abs(Math.round(poisha));
  const taka = Math.floor(abs / 100);
  const ps = abs % 100;
  if (lang === 'bn') {
    return `${wordsBn(taka)} টাকা${ps ? ' ' + BN_0_99[ps] + ' পয়সা' : ''} মাত্র`;
  }
  const s = `Taka ${wordsEn(taka)}${ps ? ' and ' + en0_99(ps) + ' poisha' : ''} only`;
  return s;
}
