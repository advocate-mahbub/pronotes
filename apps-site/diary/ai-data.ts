/**
 * What ProNotesAI is shown of the case diary (decisions.md 211): the owner asks in words ("কোন মামলা কত তারিখে",
 * "এই আইনজীবীর কটা মামলা, গত ১ মাসে"); the diary's cases, dates, orders and to-dos go to the Worker as one compact
 * table, the AI answers from it, naming cases by their tag (C3).
 * The owner chose to send the cases themselves (not only a query). Still, by default:
 *   - parties' and clients' names go as P3 / K3 and are put back on this device in the answer; a case whose names
 *     hold the question's words is marked ★, so "রহিম বনাম করিম" still finds it. The owner may turn names on.
 *   - phone numbers and the free notes never go.
 *   - only the dates near today (and every date of the cases the question names) go, kept under a size.
 * Pure: lists in, text out — tested without a browser.
 */
import type { Case, Hearing } from './model';
import { statusOf } from './model';
import type { Order, Todo } from './tasks';

export interface DiaryContext {
  text: string;
  /** C3 → the case's id, to open it from the answer */
  tags: Map<string, string>;
  /** P3 / K3 → the name, put back into the answer here */
  names: Map<string, string>;
}

const digits = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
const key = (s: string) => digits(s).toLowerCase();
const one = (s: string | undefined) => (s ?? '').replace(/[\s|]+/g, ' ').trim();
/** days between two yyyy-mm-dd */
const gap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

export function diaryContext(q: string, today: string, cases: Case[], hearings: Hearing[], orders: Order[] = [], todos: Todo[] = [],
  o: { names?: boolean; window?: number; max?: number } = {}): DiaryContext {
  const window = o.window ?? 120;
  const max = o.max ?? 90_000;
  const words = key(q).split(/[\s,;।?"'()]+/).filter((w) => [...w].length >= 3 && !/^\d+$/.test(w));
  const tags = new Map<string, string>();
  const names = new Map<string, string>();
  const tagOf = new Map<string, string>();
  const sorted = [...cases].sort((a, b) => a.created - b.created);
  sorted.forEach((c, i) => { tagOf.set(c.id, `C${i + 1}`); tags.set(`C${i + 1}`, c.id); });
  const named = new Set(sorted.filter((c) => words.some((w) => key(`${c.parties} ${c.client ?? ''}`).includes(w))).map((c) => c.id));

  const caseLines = sorted.map((c, i) => {
    const t = `C${i + 1}`;
    let parties = one(c.parties);
    let client = one(c.client);
    if (!o.names) {
      if (parties) { names.set(`P${i + 1}`, parties); parties = `P${i + 1}`; }
      if (client) { names.set(`K${i + 1}`, client); client = `K${i + 1}`; }
    }
    return [t + (named.has(c.id) ? ' ★' : ''), one(c.court), one(c.caseNo), one(c.kind), statusOf(c), one(c.side), one(c.counsel), parties, client, c.fileBy ?? '', one(c.file)].join(' | ');
  });

  const byCase = new Map<string, Hearing[]>();
  for (const h of hearings) if (tagOf.has(h.caseId)) (byCase.get(h.caseId) ?? byCase.set(h.caseId, []).get(h.caseId)!).push(h);
  // every date of the named cases; for the rest, the dates near today, nearest kept first when space runs out
  const hs = hearings.filter((h) => tagOf.has(h.caseId) && (named.has(h.caseId) || gap(h.date, today) <= window))
    .sort((a, b) => Number(named.has(b.caseId)) - Number(named.has(a.caseId)) || gap(a.date, today) - gap(b.date, today));
  const ordLines = orders.filter((r) => !r.ended && tagOf.has(r.caseId)).map((r) => [tagOf.get(r.caseId), r.kind, r.date, r.until ?? '', one(r.note)].join(' | '));
  const todoLines = todos.filter((t) => !t.done).map((t) => [t.caseId ? tagOf.get(t.caseId) ?? '' : '', t.due ?? '', one(t.text)].join(' | '));

  const head = [`TODAY: ${today}`,
    `CASES (tag | court | case no. | kind | status | our side | other side's advocate | parties | client | file by | file place)${o.names ? '' : ' — names are hidden as P#/K#; ★ = the names hold the question\'s words'}:`,
    ...caseLines,
    ordLines.length ? `ORDERS RUNNING (case | kind | passed | until | note):\n${ordLines.join('\n')}` : '',
    todoLines.length ? `TO-DO (case | due | text):\n${todoLines.join('\n')}` : '',
    `DATES (case | date | fixed for | what happened)${window ? ` — dates within ${window} days of today, and every date of ★ cases` : ''}:`].filter(Boolean).join('\n');
  let size = head.length;
  const kept: Hearing[] = [];
  for (const h of hs) {
    const line = `${tagOf.get(h.caseId)} | ${h.date} | ${one(h.purpose)} | ${one(h.result)}`;
    if (size + line.length + 1 > max) break;
    size += line.length + 1;
    kept.push(h);
  }
  kept.sort((a, b) => a.date.localeCompare(b.date));
  const dateLines = kept.map((h) => `${tagOf.get(h.caseId)} | ${h.date} | ${one(h.purpose)} | ${one(h.result)}`);
  return { text: `${head}\n${dateLines.join('\n')}`, tags, names };
}

/** the answer with the hidden names put back */
export function unmask(text: string, names: Map<string, string>): string {
  return text.replace(/\b([PK]\d+)\b/g, (m) => names.get(m) ?? m);
}
