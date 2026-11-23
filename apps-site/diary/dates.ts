/**
 * The three dates at the head of a diary page (decisions.md 121): English, Bangla and Hijri.
 * Bangla: the Bangla Academy calendar as revised in 2019 (Bangladesh): 1 Boishakh is 14 April; Boishakh to Ashwin
 * have 31 days; Kartik to Magh and Chaitra 30; Falgun 29, or 30 when the English year is a leap year. So 21 February
 * is 8 Falgun, 26 March 12 Chaitra and 16 December 1 Poush, every year.
 * Hijri: the browser's Umm al-Qura calendar. Bangladesh fixes Hijri dates by moon sighting, so the day can differ
 * by one; the page says so.
 */
export const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
export const bnNum = (x: number | string) => String(x).replace(/\d/g, (d) => BN_DIGITS[+d]);
export const BN_MONTHS = ['বৈশাখ', 'জ্যৈষ্ঠ', 'আষাঢ়', 'শ্রাবণ', 'ভাদ্র', 'আশ্বিন', 'কার্তিক', 'অগ্রহায়ণ', 'পৌষ', 'মাঘ', 'ফাল্গুন', 'চৈত্র'].map((m) => m.replace(/য়/g, 'য়'));
const BN_MONTHS_EN = ['Boishakh', 'Joishtho', 'Asharh', 'Shrabon', 'Bhadro', 'Ashwin', 'Kartik', 'Agrahayan', 'Poush', 'Magh', 'Falgun', 'Chaitra'];
const EN_MONTHS_BN = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'].map((m) => m.replace(/য়/g, 'য়'));
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS_BN = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const HIJRI_BN = ['মহররম', 'সফর', 'রবিউল আউয়াল', 'রবিউস সানি', 'জমাদিউল আউয়াল', 'জমাদিউস সানি', 'রজব', 'শাবান', 'রমজান', 'শাওয়াল', 'জিলকদ', 'জিলহজ'];
const HIJRI_EN = ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab', "Sha'ban", 'Ramadan', 'Shawwal', "Dhu al-Qa'dah", 'Dhu al-Hijjah'];

/** a day as 'YYYY-MM-DD' (the diary's only date form: no time, no time zone) */
export type Day = string;
const pad = (n: number) => String(n).padStart(2, '0');
export const dayOf = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = (): Day => dayOf(new Date());
export const parts = (day: Day) => { const [y, m, d] = day.split('-').map(Number); return { y, m, d }; };
/** noon UTC of the day: no daylight-saving or time-zone edge can move it to another day */
const utc = (day: Day) => { const { y, m, d } = parts(day); return Date.UTC(y, m - 1, d, 12); };
export const addDays = (day: Day, n: number): Day => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: Day, b: Day) => Math.round((utc(b) - utc(a)) / 86_400_000);
export const weekday = (day: Day) => new Date(utc(day)).getUTCDay();
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function banglaDate(day: Day): { y: number; m: number; d: number } {
  const { y } = parts(day);
  const startYear = daysBetween(`${y}-04-14`, day) >= 0 ? y : y - 1;
  let left = daysBetween(`${startYear}-04-14`, day);
  // Falgun falls in the next English year: its length follows that year's February
  const len = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, leap(startYear + 1) ? 30 : 29, 30];
  let m = 0;
  while (left >= len[m]) { left -= len[m]; m++; }
  return { y: startYear - 593, m, d: left + 1 };
}
export function hijriDate(day: Day): { y: number; m: number; d: number } | null {
  try {
    const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
    const p = Object.fromEntries(f.formatToParts(new Date(utc(day))).map((x) => [x.type, x.value]));
    const y = parseInt(p.year, 10), m = parseInt(p.month, 10), d = parseInt(p.day, 10);
    return y && m && d ? { y, m: m - 1, d } : null;
  } catch { return null; }
}

export interface Heads { english: string; bangla: string; hijri: string | null; weekday: string }
export function heads(day: Day, en: boolean): Heads {
  const { y, m, d } = parts(day);
  const b = banglaDate(day), h = hijriDate(day), w = weekday(day);
  if (en) return {
    english: `${d} ${EN_MONTHS[m - 1]} ${y}`,
    bangla: `${b.d} ${BN_MONTHS_EN[b.m]} ${b.y}`,
    hijri: h && `${h.d} ${HIJRI_EN[h.m]} ${h.y} AH`,
    weekday: WEEKDAYS_EN[w],
  };
  return {
    english: `${bnNum(d)} ${EN_MONTHS_BN[m - 1]} ${bnNum(y)}`,
    bangla: `${bnNum(b.d)} ${BN_MONTHS[b.m]} ${bnNum(b.y)} বঙ্গাব্দ`,
    hijri: h && `${bnNum(h.d)} ${HIJRI_BN[h.m]} ${bnNum(h.y)} হিজরি`,
    weekday: WEEKDAYS_BN[w],
  };
}
/** a short date for the table: 23-11-2026 (Bangla digits in Bangla) */
export const short = (day: Day | undefined, en: boolean) => {
  if (!day) return '';
  const { y, m, d } = parts(day);
  const s = `${pad(d)}-${pad(m)}-${y}`;
  return en ? s : bnNum(s);
};
