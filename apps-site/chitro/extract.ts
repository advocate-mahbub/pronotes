/**
 * ঘটনাচিত্র (decisions.md 237): a case's facts read from its papers by rules, on the owner's device — no AI, nothing
 * sent anywhere. Dates (English, Bangla and the Bangla calendar), the people with their father or husband and their
 * side, and the papers' references (case numbers, deeds, plots, khatians, mouzas, sections, sums). Every fact keeps
 * the very words it was read from, its paper and its page, so each can be checked against the paper itself.
 * Civil matters first: plaint, written statement, deeds, khatians, orders, notices, petitions, depositions.
 */

export type Kind = 'plaint' | 'ws' | 'deed' | 'khatian' | 'order' | 'notice' | 'petition' | 'deposition' | 'other';
export const KINDS: Record<Kind, { bn: string; en: string }> = {
  plaint: { bn: 'আরজি', en: 'Plaint' }, ws: { bn: 'লিখিত জবাব', en: 'Written statement' }, deed: { bn: 'দলিল', en: 'Deed' },
  khatian: { bn: 'খতিয়ান', en: 'Khatian' }, order: { bn: 'আদেশ/রায়', en: 'Order/judgment' }, notice: { bn: 'নোটিশ', en: 'Notice' },
  petition: { bn: 'দরখাস্ত', en: 'Petition' }, deposition: { bn: 'জবানবন্দি', en: 'Deposition' }, other: { bn: 'অন্যান্য', en: 'Other' },
};

/** Bangla digits as Latin ones, letter for letter: every index stays where it was */
export const latin = (s: string) => s.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
/** decomposed য় ড় ঢ় as one letter each (U+09DF, U+09DC, U+09DD) */
export const nukta = (s: string) => s.replace(/\u09af\u09bc/g, '\u09df').replace(/\u09a1\u09bc/g, '\u09dc').replace(/\u09a2\u09bc/g, '\u09dd');

/** which paper this is: by its name first, then by its first lines (a written statement names the plaint often, so it is asked first) */
export function kindOf(name: string, text: string): Kind {
  const n = nukta(name.toLowerCase());
  const h = nukta(text.slice(0, 900));
  const tests: [Kind, RegExp][] = [
    ['ws', /লিখিত\s*জবাব|জবাব|written\s*statement|\bw\.?\s?s\b/i],
    ['plaint', /আরজি|plaint|মোকদ্দমার\s*(?:বিবরণ|সংক্ষিপ্ত)|বাদী[\s\S]{0,400}বনাম|plaintiff[\s\S]{0,400}versus/i],
    ['deposition', /জবানবন্দি|জবানবন্দী|জেরা|deposition|\b[pd]\.?\s?w\.?\s?-?\s?\d/i],
    ['order', /আদেশ\s*নং|আদেশ|রায়|ডিক্রি|order\s*no|judgment|decree/i],
    ['petition', /দরখাস্ত|আবেদন|petition|application/i],
    ['notice', /আইনগত\s*নোটিশ|লিগ্যাল\s*নোটিশ|উকিল\s*নোটিশ|legal\s*notice|^\s*(?:নোটিশ|notice)\b/im],
    ['deed', /দলিল|কবলা|হেবা|দানপত্র|বায়নানামা|আমমোক্তার|বণ্টননামা|deed|power\s*of\s*attorney/i],
    ['khatian', /খতিয়ান|খতিয়ান|record\s*of\s*rights|পর্চা/i],
  ];
  for (const [k, re] of tests) if (re.test(n)) return k;
  for (const [k, re] of tests) if (re.test(h)) return k;
  return 'other';
}

export interface FoundDate { iso: string; prec: 'day' | 'month' | 'year'; approx: boolean; raw: string; at: number }

const EN_M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const EN_MONTH = '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\.?';
const BN_MONTHS = ['জানুয়ার[িী]', 'ফেব্রুয়ার[িী]', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগ[সষ]্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const BN_MONTH = `(${BN_MONTHS.join('|')})`;
const BS_MONTHS = ['বৈশাখ', 'জ্যৈষ্ঠ|জৈষ্ঠ', 'আষাঢ়', 'শ্রাবণ', 'ভাদ্র', 'আশ্বিন', 'কার্তিক', 'অগ্রহায়ণ', 'পৌষ', 'মাঘ', 'ফাল্গুন', 'চৈত্র'];
const BS_MONTH = `(${BS_MONTHS.join('|')})`;
const ORD = '(?:st|nd|rd|th|ই|শে|লা|রা|ঠা|ে)?';
const pad = (n: number) => String(n).padStart(2, '0');
const valid = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1700 && y <= 2100 && new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d;
const year2 = (y: string) => (y.length === 2 ? (+y > 40 ? 1900 + +y : 2000 + +y) : +y);
const monthOf = (word: string, list: string[]) => list.findIndex((m) => new RegExp(`^(?:${m})`, 'i').test(word)) + 1;

/**
 * a Bangla-calendar date as a Gregorian one, by the calendar Bangladesh keeps (1 Boishakh = 14 April; the first six
 * months 31 days, then 30, Falgun 29 or 30). Older papers used a calendar a day or so off, so it is marked approximate.
 */
export function fromBangla(bsYear: number, month: number, day: number): string {
  const y = bsYear + 593;
  const leap = (g: number) => (g % 4 === 0 && g % 100 !== 0) || g % 400 === 0;
  const len = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, leap(y + 1) ? 30 : 29, 30];
  let days = day - 1;
  for (let i = 0; i < month - 1; i++) days += len[i];
  const d = new Date(Date.UTC(y, 3, 14) + days * 864e5);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** every date in a text, in order; where two readings overlap, the longer one */
export function datesIn(text0: string): FoundDate[] {
  const base = nukta(text0);
  const text = latin(base);
  const out: FoundDate[] = [];
  const add = (m: RegExpExecArray, f: Omit<FoundDate, 'raw' | 'at'> | null) => { if (f) out.push({ ...f, raw: base.slice(m.index, m.index + m[0].length), at: m.index }); };
  const each = (re: RegExp, f: (m: RegExpExecArray) => Omit<FoundDate, 'raw' | 'at'> | null) => { for (const m of text.matchAll(re)) add(m as RegExpExecArray, f(m as RegExpExecArray)); };
  // 12.03.2019, 12/3/19, 12-03-2019
  each(/(?<![\d./-])(\d{1,2})\s?([./-])\s?(\d{1,2})\s?\2\s?(\d{4}|\d{2})(?![\d/])/g, (m) => {
    const y = year2(m[4]);
    return valid(y, +m[3], +m[1]) ? { iso: `${y}-${pad(+m[3])}-${pad(+m[1])}`, prec: 'day', approx: false } : null;
  });
  // 2019-03-12
  each(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g, (m) => (valid(+m[1], +m[2], +m[3]) ? { iso: `${m[1]}-${m[2]}-${m[3]}`, prec: 'day', approx: false } : null));
  // 12th (day of) March, 2019 · ১২ই মার্চ ২০১৯ ইং
  each(new RegExp(`(?<!\\d)(\\d{1,2})${ORD}\\s*(?:day\\s+of\\s+)?(?:${EN_MONTH}|${BN_MONTH})[,\\s]*(\\d{4})(?!\\d)`, 'gi'), (m) => {
    const mo = m[2] ? EN_M.indexOf(m[2].slice(0, 3).toLowerCase()) + 1 : monthOf(m[3], BN_MONTHS);
    return valid(+m[4], mo, +m[1]) ? { iso: `${m[4]}-${pad(mo)}-${pad(+m[1])}`, prec: 'day', approx: false } : null;
  });
  // March 12, 2019
  each(new RegExp(`${EN_MONTH}\\s+(\\d{1,2})${ORD},?\\s*(\\d{4})(?!\\d)`, 'gi'), (m) => {
    const mo = EN_M.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    return valid(+m[3], mo, +m[2]) ? { iso: `${m[3]}-${pad(mo)}-${pad(+m[2])}`, prec: 'day', approx: false } : null;
  });
  // ১২ই বৈশাখ ১৪২৬ বাংলা — a year 1300–1460 is the Bangla calendar's
  each(new RegExp(`(?<!\\d)(\\d{1,2})${ORD}\\s*${BS_MONTH}[,\\s]*(1[34]\\d\\d)(?!\\d)`, 'g'), (m) => {
    const mo = monthOf(m[2], BS_MONTHS);
    return +m[1] <= 31 && mo ? { iso: fromBangla(+m[3], mo, +m[1]), prec: 'day', approx: true } : null;
  });
  // March 2019 · মার্চ, ২০১৯
  each(new RegExp(`(?<![\\d\\w])(?:${EN_MONTH}|${BN_MONTH})[,\\s]+(\\d{4})(?!\\d)`, 'gi'), (m) => {
    const mo = m[1] ? EN_M.indexOf(m[1].slice(0, 3).toLowerCase()) + 1 : monthOf(m[2], BN_MONTHS);
    return mo && +m[3] >= 1700 && +m[3] <= 2100 ? { iso: `${m[3]}-${pad(mo)}`, prec: 'month', approx: false } : null;
  });
  // ২০১৯ সালে / ১৯৯৫ ইং সনে / in 2019
  each(/(?<![\d/])(\d{4})\s*(?:ইং\s*|ইংরেজি\s*)?(?:সালে|সালের|সনে|সনের|সাল|সন)|\b(?:in|of the year)\s+(\d{4})(?![\d/])/g, (m) => {
    const y = +(m[1] ?? m[2]);
    if (y >= 1300 && y < 1460) return null;
    return y >= 1700 && y <= 2100 ? { iso: String(y), prec: 'year', approx: false } : null;
  });
  out.sort((a, b) => a.at - b.at || b.raw.length - a.raw.length);
  const kept: FoundDate[] = [];
  for (const d of out) { const p = kept[kept.length - 1]; if (p && d.at < p.at + p.raw.length) continue; kept.push(d); }
  return kept;
}

/** a page's text in sentences: joined across line breaks, cut at । ? ! and at a full stop that is not an abbreviation */
export function sentencesOf(page: string): { text: string; at: number }[] {
  const t = page.replace(/\r/g, '');
  const out: { text: string; at: number }[] = [];
  const cut = /[।?!]+|(?<!\b(?:No|Nos|Md|Mst|Mr|Mrs|Ms|Dr|Vs|vs|Sec|Secs|Art|Ord|O|R|r|S|s|Rs|Tk|Ltd|Co|Govt|Dist|Hon'?ble|etc|i\.e|e\.g|P\.S|U|Ex|Exts?|Para|Cl|Vol|p|pp|J|JJ|CJ|[A-Z]))\.(?=\s)|\n\s*\n/g;
  let from = 0;
  const push = (to: number) => {
    const raw = t.slice(from, to);
    const lead = raw.length - raw.trimStart().length;
    const s = raw.trim().replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ');
    if (s.length > 2) out.push({ text: s, at: from + lead });
  };
  for (const m of t.matchAll(cut)) { const end = m.index! + (m[0].includes('\n') ? 0 : m[0].length); push(end); from = m.index! + m[0].length; }
  push(t.length);
  return out;
}

export interface Event { date: string; prec: FoundDate['prec']; approx: boolean; raw: string; text: string; page: number; at: number }
/** the events of a paper: each sentence with a date, once for each date it names (the sentence is the event's words) */
export function eventsOf(pages: string[]): Event[] {
  const out: Event[] = [];
  pages.forEach((p, i) => {
    for (const s of sentencesOf(p)) {
      const seen = new Set<string>();
      for (const d of datesIn(s.text)) {
        if (seen.has(d.iso)) continue;
        seen.add(d.iso);
        out.push({ date: d.iso, prec: d.prec, approx: d.approx, raw: d.raw, text: s.text.length > 600 ? s.text.slice(0, 597) + '…' : s.text, page: i + 1, at: s.at });
      }
    }
  });
  return out;
}

export type Side = 'plaintiff' | 'defendant' | '';
export interface Person { name: string; rel: string; of: string; addr: string; side: Side; quote: string; page: number }
const TITLE = '(?:মোঃ|মোহাম্মদ|মোছাঃ|মোসাম্মৎ|মোসাঃ|মোছাম্মৎ|শ্রী|শ্রীমতি|শ্রীমতী|বেগম|সৈয়দ|Md\\.?|Mst\\.?|Mrs\\.?|Mr\\.?|Sri|Smt\\.?)';
const WORD = '[\\u0980-\\u09FFA-Za-z][\\u0980-\\u09FFA-Za-z.]*';
const STOP = new Set(['যে', 'এই', 'এবং', 'ও', 'তিনি', 'আমি', 'বাদী', 'বিবাদী', 'প্রতিবাদী', 'নং', 'জনাব', 'উক্ত', 'নাম', 'পক্ষে', 'হইতে', 'থেকে', 'হতে', 'the', 'and', 'that', 'of', 'by', 'from', 'namely', 'plaintiff', 'defendant', 'name']);
const REL = '(পিতা|পিং|স্বামী|জং|মাতা|S\\/O|D\\/O|W\\/O|son of|daughter of|wife of)';
const ROLE_RE = /(বিবাদী|প্রতিবাদী|বাদী|defendants?|plaintiffs?|opposite\s+part(?:y|ies)|petitioners?)/i;
const sideOf = (w: string): Side => (/বিবাদী|প্রতিবাদী|defendant|opposite/i.test(w) ? 'defendant' : /বাদী|plaintiff|petitioner/i.test(w) ? 'plaintiff' : '');
const tidyName = (s: string) => {
  const words = s.trim().replace(/[,;:।]+$/, '').split(/\s+/);
  const t = words.findIndex((w) => new RegExp(`^${TITLE}$`, 'i').test(w));
  let keep = t >= 0 ? words.slice(t) : words.slice(-3);
  while (keep.length > 1 && STOP.has(keep[0].toLowerCase())) keep = keep.slice(1);
  return keep.join(' ').replace(/^[-–:ঃ]+/, '');
};

/** the people a paper names with a father, husband or mother; their side from the words after them, or, in the cause
 *  title of a plaint or written statement, from which side of "বনাম / Vs." they stand */
export function peopleOf(pages: string[], kind: Kind): Person[] {
  const out: Person[] = [];
  const re = new RegExp(`((?:${TITLE}\\s*)?${WORD}(?:\\s+${WORD}){0,4})\\s*,?\\s*${REL}\\s*[-:ঃ.]?\\s*((?:মৃত|মরহুম|মরহুমা|late)\\s*)?((?:${TITLE}\\s*)?${WORD}(?:\\s+${WORD}){0,3})`, 'gi');
  pages.forEach((p0, i) => {
    const p = nukta(p0);
    const versus = kind === 'plaint' || kind === 'ws' ? p.slice(0, Math.max(4000, p.length / 4)).search(/বনাম|\bVs\.?\b|\bversus\b|বিরুদ্ধে/i) : -1;
    const ms = [...p.matchAll(re)];
    ms.forEach((m, k) => {
      const name = tidyName(m[1]);
      if (!name || name.length < 3) return;
      const end = m.index! + m[0].length;
      const next = k + 1 < ms.length ? ms[k + 1].index! : p.length;
      const win = p.slice(end, Math.min(next, end + 320));
      const role = ROLE_RE.exec(win);
      let side = role ? sideOf(role[1]) : '';
      if (!side && i === 0 && versus > 0 && m.index! < Math.max(4000, p.length / 4) + 200) side = m.index! < versus ? 'plaintiff' : 'defendant';
      const addr = /(?:সাং|সাকিন|গ্রাম|ঠিকানা|address|vill(?:age)?)\s*[-:ঃ.]?\s*([^\n]{2,90}?)(?=(?:\s*[,;।]?\s*(?:থানা|উপজেলা|জেলা|P\.?S|District)\b)|[;\n।]|$)/i.exec(win.slice(0, role ? role.index : 320));
      const of = tidyName((m[3] ? m[3].trim() + ' ' : '') + m[4]);
      out.push({ name, rel: m[2], of, addr: addr ? addr[1].trim().replace(/[,\s]+$/, '') : '', side, quote: p.slice(m.index!, end).replace(/\s+/g, ' ').trim(), page: i + 1 });
    });
  });
  // one person once per paper: the first time, with a side if any time had one
  const byName = new Map<string, Person>();
  for (const x of out) {
    const k = x.name.replace(/[.\s]/g, '');
    const was = byName.get(k);
    if (!was) byName.set(k, x);
    else if (!was.side && x.side) was.side = x.side;
  }
  return [...byName.values()];
}

export type KeyKind = 'case' | 'deed' | 'dag' | 'khatian' | 'mouza' | 'law' | 'money';
export const KEY_KINDS: Record<KeyKind, { bn: string; en: string }> = {
  case: { bn: 'মামলা নম্বর', en: 'Case numbers' }, deed: { bn: 'দলিল', en: 'Deeds' }, dag: { bn: 'দাগ', en: 'Plots (dag)' },
  khatian: { bn: 'খতিয়ান', en: 'Khatians' }, mouza: { bn: 'মৌজা', en: 'Mouzas' }, law: { bn: 'আইন ও ধারা', en: 'Laws and sections' }, money: { bn: 'টাকা', en: 'Sums' },
};
export interface Key { kind: KeyKind; value: string; quote: string; page: number }
const NUM = '[\\d০-৯]';
const KEY_RES: [KeyKind, RegExp, (m: RegExpExecArray) => string][] = [
  ['case', new RegExp(`((?:দেওয়ানী|দেওয়ানি|দেঃ|অন্য প্রকার|অন্যপ্রকার|স্বত্ব|বণ্টন|বাটোয়ারা|মিস|মিছ|অপর|Title|Partition|Civil|Other\\s*Class|Misc\\.?)\\s*(?:মোকদ্দমা|মামলা|Suit|Case|Appeal|Revision|আপিল|রিভিশন))\\s*(?:নং|নম্বর|No\\.?)\\s*[:ঃ.-]?\\s*(${NUM}+)\\s*(?:\\/|of|সালের|সনের|-)\\s*(${NUM}{2,4})`, 'gi'), (m) => `${m[1].replace(/\s+/g, ' ')} ${latin(m[2])}/${latin(m[3])}`],
  ['deed', new RegExp(`(?:(?:দলিল|কবলা|deed)\\s*(?:নং|নম্বর|No\\.?)\\s*[:ঃ.-]?\\s*(${NUM}+(?:\\s*\\/\\s*${NUM}+)?))|(?:(${NUM}+(?:\\s*\\/\\s*${NUM}+)?)\\s*(?:নং|নম্বর)\\s*(?:সাফ\\s*)?(?:কবলা|হেবা|দান|বণ্টননামা|বায়নানামা|খোষ)?\\s*(?:দলিল|কবলা))`, 'gi'), (m) => latin(m[1] ?? m[2]).replace(/\s+/g, '')],
  ['dag', new RegExp(`(?:দাগ|Dag|Plot)\\s*(?:নং|নম্বর|No\\.?|Nos\\.?)\\s*[:ঃ.-]?\\s*(${NUM}+(?:\\s*(?:,|ও|and|\\/)\\s*${NUM}+){0,8})`, 'gi'), (m) => latin(m[1]).replace(/\s*(?:,|ও|and)\s*/g, ', ').replace(/\s*\/\s*/g, '/')],
  ['khatian', new RegExp(`(?:((?:সি\\.?\\s?এস|এস\\.?\\s?এ|আর\\.?\\s?এস|বি\\.?\\s?এস|সিটি\\s?জরিপ|ঢাকা\\s?সিটি|C\\.?\\s?S|S\\.?\\s?A|R\\.?\\s?S|B\\.?\\s?S)\\.?)\\s*)?(?:খতিয়ান|খতিয়ান|khatian)\\s*(?:নং|নম্বর|No\\.?)\\s*[:ঃ.-]?\\s*(${NUM}+)`, 'gi'), (m) => `${m[1] ? m[1].replace(/[.\s]/g, '').toUpperCase().replace('সিএস', 'CS').replace('এসএ', 'SA').replace('আরএস', 'RS').replace('বিএস', 'BS') + ' ' : ''}${latin(m[2])}`],
  ['mouza', /(?:মৌজা|mouza|mauza)\s*[:ঃ.-]?\s*([ঀ-৿A-Za-z]{2,}(?:\s+[ঀ-৿A-Za-z]{2,})?)/gi, (m) => m[1].replace(/\s+(?:জে\.?এল|J\.?L).*$/i, '')],
  ['law', new RegExp(`(?:(?:আদেশ|Order|O\\.)\\s*(${NUM}+|[IVXL]+)\\s*,?\\s*(?:বিধি|Rule|r\\.)\\s*(${NUM}+))|(?:(?:ধারা|section|sec\\.|u\\/s\\.?)\\s*(${NUM}+[A-Za-z]?(?:\\s*\\(${NUM}+\\))?))|(?:(${NUM}+[A-Za-z]?(?:\\s*\\(${NUM}+\\))?)\\s*(?:নং\\s*)?ধারা)`, 'gi'), (m) => (m[1] ? `Order ${latin(m[1])} Rule ${latin(m[2])}` : `section ${latin(m[3] ?? m[4]).replace(/\s+/g, '')}`)],
  ['money', new RegExp(`(?:(?:টাকা|Tk\\.?|৳)\\s*(${NUM}{1,3}(?:,${NUM}{2,3})+|${NUM}{3,})(?:\\/-)?)|(?:(${NUM}{1,3}(?:,${NUM}{2,3})+|${NUM}{3,})\\s*(?:\\/-)?\\s*(?:টাকা|taka))`, 'gi'), (m) => `${latin(m[1] ?? m[2])} টাকা`],
];
/** the references a paper names, each once a page */
export function keysOf(pages: string[]): Key[] {
  const out: Key[] = [];
  pages.forEach((p0, i) => {
    const p = nukta(p0);
    const seen = new Set<string>();
    for (const [kind, re, value] of KEY_RES) {
      for (const m of p.matchAll(re)) {
        const v = value(m as RegExpExecArray).trim();
        if (!v || seen.has(kind + v)) continue;
        seen.add(kind + v);
        const s = Math.max(0, p.lastIndexOf('\n', m.index!) + 1, m.index! - 80);
        const e = Math.min(p.length, m.index! + m[0].length + 80);
        out.push({ kind, value: v, quote: p.slice(s, e).replace(/\s+/g, ' ').trim(), page: i + 1 });
      }
    }
  });
  return out;
}
