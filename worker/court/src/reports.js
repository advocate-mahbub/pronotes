/**
 * Law-report citations (decisions.md 221), the same rules in the Worker and the law book (apps-site/laws/reports.ts):
 *   - the Bangla short names lawyers type (ডিএলআর, বিএলডি …) read as DLR, BLD …;
 *   - one judgment reported in several books: "45 DLR (AD) 123; 12 BLD (AD) 45 = 3 MLR 67" names three places,
 *     and the shelf counts it in each of them.
 */
export const BN_REPORTS = {
  'ডিএলআর': 'DLR', 'বিএলডি': 'BLD', 'বিএলসি': 'BLC', 'বিএলটি': 'BLT', 'এমএলআর': 'MLR', 'এডিসি': 'ADC', 'এএলআর': 'ALR',
  'এলএনজে': 'LNJ', 'সিএলআর': 'CLR', 'এলএম': 'LM', 'বিসিআর': 'BCR', 'বিএলআর': 'BLR', 'আইএলআর': 'ILR', 'এসসিওবি': 'SCOB', 'স্কব': 'SCOB',
};
const DIGITS = '০১২৩৪৫৬৭৮৯';
/** Bangla digits and the Bangla short names in Latin letters */
export function latinReports(s) {
  let t = String(s ?? '').replace(/[০-৯]/g, (d) => String(DIGITS.indexOf(d)));
  for (const [bn, la] of Object.entries(BN_REPORTS)) t = t.split(bn).join(la);
  return t;
}
/** words that look like a report's short name but are not one */
const NOT = new Set(['AD', 'HCD', 'HC', 'SC', 'VS', 'V', 'P', 'PP', 'PARA', 'VOL', 'NO', 'CR', 'CRL', 'CIV', 'CIVIL', 'THE', 'AND', 'OF', 'SEC', 'S', 'ART', 'CAL', 'BOM', 'MAD', 'ALL', 'LAH', 'PAT', 'DHAKA']);

/**
 * Every place a citation names: [{ src, vol, page }]. The parts are split at ";", "=", "|" and at a comma before a
 * new citation; in each part the report is its capital short name and the volume the number before it (or after it,
 * or after "Vol.").
 */
export function citesOf(cite) {
  const parts = latinReports(cite).split(/\s*[;=|]\s*|,\s*(?=\(?\d)/).map((p) => p.trim()).filter(Boolean);
  const out = [];
  for (const p of parts) {
    const src = (p.match(/\b[A-Z][A-Za-z]{1,5}\b/g) ?? []).map((x) => x.toUpperCase()).find((x) => !NOT.has(x) && /^[A-Z]+$/.test(x) && x.length >= 2);
    if (!src) continue;
    const vol = volOf(p, src);
    if (vol == null) continue;
    const page = /(\d{1,5})\s*$/.exec(p.replace(/[^\d\s]+$/, ''));
    const pg = page && +page[1] !== vol ? +page[1] : null;
    if (!out.some((x) => x.src === src && x.vol === vol)) out.push({ src, vol, page: pg });
  }
  return out;
}

/**
 * The volume a citation names in its series: "45 DLR (AD) 123" → 45, "(2019) 19 SCOB [AD] 1" → 19,
 * "DLR Vol. 45" → 45, "ILR 45 Cal 123" → 45; null when it names none.
 */
export function volOf(cite, src) {
  const c = latinReports(cite);
  const s = String(src ?? '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!s) return null;
  const before = new RegExp(`(?:^|[^\\d])(\\d{1,3})\\s*(?:\\(\\w+\\)\\s*)?${s}\\b`, 'i').exec(c);
  if (before) return +before[1];
  const vol = new RegExp(`${s}\\b[^\\d]{0,12}?(?:vol(?:ume)?\\.?|খণ্ড)\\s*(\\d{1,3})`, 'i').exec(c);
  if (vol) return +vol[1];
  const after = new RegExp(`${s}\\s*(\\d{1,3})(?!\\d)`, 'i').exec(c);
  return after ? +after[1] : null;
}
