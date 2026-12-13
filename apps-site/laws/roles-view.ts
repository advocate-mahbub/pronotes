/**
 * A judgment's text by its parts (decisions.md 223), as Indian Kanoon marks a judgment: each paragraph coloured as
 * facts, issues, the two sides' arguments, the analysis of the law, the analysis of precedents, the court's
 * reasoning or the conclusion. Pressing a part shows only those paragraphs; "All" shows the whole judgment.
 */
import type { Words } from './refs-view';

export interface Para { r: string; t: string }
export const PARTS: { id: string; bn: string; en: string }[] = [
  { id: 'F', bn: 'ঘটনা', en: 'Facts' }, { id: 'I', bn: 'বিচার্য বিষয়', en: 'Issues' },
  { id: 'P', bn: 'বাদী/আপিলকারীর যুক্তি', en: 'Petitioner’s arguments' }, { id: 'R', bn: 'বিবাদী/প্রতিপক্ষের যুক্তি', en: 'Respondent’s arguments' },
  { id: 'L', bn: 'আইনের বিশ্লেষণ', en: 'Analysis of the law' }, { id: 'C', bn: 'নজিরের বিশ্লেষণ', en: 'Precedent analysis' },
  { id: 'J', bn: 'আদালতের যুক্তি', en: 'Court’s reasoning' }, { id: 'O', bn: 'সিদ্ধান্ত', en: 'Conclusion' }, { id: 'X', bn: 'অন্যান্য', en: 'Other' },
];

/** the parts as buttons (with how many paragraphs each) and the paragraphs, coloured; `only`: the parts shown */
export function rolesHtml(paras: Para[], w: Words, only: Set<string>): string {
  const { L, N, esc, en } = w;
  const n = (id: string) => paras.filter((p) => p.r === id).length;
  const chips = `<div class="lb-parts" role="group" data-testid="lb-parts"><button type="button" class="lb-part all" data-part="" aria-pressed="${!only.size}" data-testid="lb-part-all">${L('সব', 'All')}</button>${PARTS.filter((p) => n(p.id)).map((p) =>
    `<button type="button" class="lb-part p-${p.id}" data-part="${p.id}" aria-pressed="${only.has(p.id)}" data-testid="lb-part-${p.id}">${en ? p.en : p.bn} <span>${N(n(p.id))}</span></button>`).join('')}</div>`;
  const shown = paras.filter((p) => !only.size || only.has(p.r));
  return chips + `<div class="lb-judg" data-testid="lb-judg">${shown.map((p) => `<p class="lb-para p-${esc(p.r)}" data-testid="lb-para" title="${esc((PARTS.find((x) => x.id === p.r) ?? PARTS[8])[en ? 'en' : 'bn'])}">${esc(p.t)}</p>`).join('')}</div>`;
}
