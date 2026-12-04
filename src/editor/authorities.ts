/**
 * References → অথরিটির তালিকা (decisions.md 164): a table of authorities, like Word's, for written arguments.
 * The draft is searched for Bangladesh (and neighbouring) law-report citations — 56 DLR (AD) 12, 1999 BLD 345,
 * 15 BLC (AD) 123, 7 ADC 89, 11 SCOB [2019] AD 1, PLD 1960 SC 1, AIR 1950 SC 124 … in English or Bangla letters and
 * digits — with the case name before them when there is one ("X vs Y"), and for statutes named with their year
 * ("Code of Civil Procedure, 1908", "দেওয়ানী কার্যবিধি, ১৯০৮") and the Constitution. Footnotes are searched too.
 * Whatever the search gets wrong can be left out (kept on the table); whatever it misses can be marked by hand
 * ("মার্ক সাইটেশন": an `authority` mark on the selection). The table lists them by kind, alphabetically, with
 * the pages they are on, and is brought up to date after every change and page layout.
 */
import { Mark, Node, mergeAttributes } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { pageOf } from './bookmarks';
import { paginationKey, type PageLayout } from './pagination';

export type AuthorityKind = 'case' | 'statute' | 'other';
export interface FoundAuthority { start: number; end: number; kind: AuthorityKind; key: string; text: string }
export interface AuthorityEntry { kind: AuthorityKind; key: string; text: string; pages: string }

// ---------- finding them in text ----------

const BN_DIGIT = '০১২৩৪৫৬৭৮৯';
const latin = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGIT.indexOf(d)));
const D = '[0-9০-৯]';
const REPORTS_EN = 'DLR|BLD|BLC|ADC|MLR|BLT|BCR|LNJ|CLR|ALR|LM|XP|BSCD|MLD|SCMR|SCC|ALJ|LEX|CLC';
const REPORTS_BN = 'ডিএলআর|বিএলডি|বিএলসি|এডিসি|এমএলআর|বিএলটি|বিসিআর|এলএনজে|সিএলআর|এসসিওবি';
const COURT = '(?:\\(\\s*(?:AD|HCD|HC|SC|এডি|এইচসিডি|আপিল বিভাগ|হাইকোর্ট বিভাগ)\\s*\\)\\s*)?';
/** the citation itself, in its usual shapes */
const CITATION = new RegExp([
  // (2004) 56 DLR (AD) 12 · 56 DLR 12 · ৫৬ ডিএলআর (এডি) ১২
  `(?:\\(${D}{4}\\)\\s*)?${D}{1,3}\\s*(?:${REPORTS_EN}|${REPORTS_BN})(?![A-Za-z\\u0980-\\u09FF])\\s*${COURT}${D}{1,5}`,
  // 1999 BLD (AD) 345 · 2010 BCR 12
  `${D}{4}\\s*(?:${REPORTS_EN}|${REPORTS_BN})(?![A-Za-z\\u0980-\\u09FF])\\s*${COURT}${D}{1,5}`,
  // 11 SCOB [2019] AD 1
  `${D}{1,3}\\s*(?:SCOB|এসসিওবি)\\s*\\[${D}{4}\\]\\s*(?:AD|HCD|এডি|এইচসিডি)\\s*${D}{1,5}`,
  // PLD 1960 SC 1 · AIR 1950 SC 124 · PLD 1965 Dacca 12
  `(?:PLD|AIR)\\s+${D}{4}\\s+(?:SC|[A-Z][a-z]+)\\s+${D}{1,5}`,
  // [1990] 1 WLR 12 · [1964] AC 40 · [2001] 2 All ER 1
  `\\[${D}{4}\\]\\s*(?:${D}{1,2}\\s+)?(?:AC|QB|KB|Ch|WLR|All ER)\\s+${D}{1,5}`,
].join('|'), 'g');

const CASE_SEP = /\s(?:vs?\.?|versus|বনাম)\s/i;
const LEAD_EN = /^(?:(?:also\s+)?(?:see|vide|in|cited in|reported in|in the case of|the case of|reliance (?:is )?placed (?:up)?on|as held in|relying on)\s+)+/i;
const LEAD_BN = /^(?:(?:দেখুন|উক্ত|এই|মামলায়|মোকদ্দমায়)\s+)+/;

/** "X vs Y" just before a citation (in the same sentence), or "". */
function caseNameBefore(text: string, at: number): string {
  const back = text.slice(Math.max(0, at - 240), at);
  // the sentence the citation is in: after the last full stop that is not "v." / "vs." / "Ltd." and the like
  let from = 0;
  const stop = /[।;:\n]|(?<!\b(?:v|vs|Ltd|Co|No|Mr|Mrs|Md|Dr|St|Jr|Sr|Bros|Corp|Inc))\.\s/g;
  for (let m = stop.exec(back); m; m = stop.exec(back)) from = m.index + m[0].length;
  let s = back.slice(from).replace(/[\s,(]+$/, '');
  if (!CASE_SEP.test(s)) return '';
  s = s.replace(LEAD_EN, '').replace(LEAD_BN, '').trim();
  // a name, not a whole clause: a few words on each side of "vs"
  const [a, b] = s.split(CASE_SEP);
  const words = (x: string) => x.trim().split(/\s+/);
  if (!a || !b || words(a).length > 12 || words(b).length > 12) return '';
  return s;
}

/** Known statutes, so a name is cut where it begins (longest first). No years here: the year is read from the text. */
const KNOWN = [
  'রাষ্ট্রীয় অধিগ্রহণ ও প্রজাস্বত্ব আইন', 'মুসলিম পারিবারিক আইন অধ্যাদেশ', 'সম্পত্তি হস্তান্তর আইন', 'সুনির্দিষ্ট প্রতিকার আইন', 'বাড়ি ভাড়া নিয়ন্ত্রণ আইন',
  'অকৃষি প্রজাস্বত্ব আইন', 'দেওয়ানী কার্যবিধি', 'দেওয়ানি কার্যবিধি', 'ফৌজদারী কার্যবিধি', 'ফৌজদারি কার্যবিধি', 'রেজিস্ট্রেশন আইন', 'নিবন্ধন আইন', 'তামাদি আইন',
  'সাক্ষ্য আইন', 'চুক্তি আইন', 'বাটোয়ারা আইন', 'উত্তরাধিকার আইন', 'দণ্ডবিধি', 'প্রজাস্বত্ব আইন',
  'State Acquisition and Tenancy Act', 'Muslim Family Laws Ordinance', 'Code of Criminal Procedure', 'Code of Civil Procedure', 'Transfer of Property Act',
  'Premises Rent Control Act', 'Non-Agricultural Tenancy Act', 'Specific Relief Act', 'Registration Act', 'Limitation Act', 'Evidence Act', 'Contract Act',
  'Succession Act', 'Partition Act', 'Penal Code',
].sort((a, b) => b.length - a.length);

const STATUTE_EN = /((?:[A-Z][A-Za-z'’-]*|of|and|the|for|in|on|to)(?:\s+(?:[A-Z][A-Za-z'’-]*|of|and|the|for|in|on|to|\([A-Za-z]+\))){0,10}\s+(?:Act|Code|Ordinance|Order|Rules|Regulations?|Manual|Procedure))\s*,?\s*(?:\(\s*(?:[IVXLC]+|\d+)\s+of\s+)?((?:1[6-9]|20)\d{2})\)?/g;
const BN_WORD = '[\\u0980-\\u09E5\\u09F0-\\u09FF\\u200C\\u200D]+';
const STATUTE_BN = new RegExp(`((?:${BN_WORD}\\s+){0,8}?(?:${BN_WORD})?(?:আইন|কার্যবিধি|অধ্যাদেশ|বিধিমালা|প্রবিধানমালা|দণ্ডবিধি|ম্যানুয়াল))\\s*,?\\s*((?:[১২][০-৯]{3})|(?:1[6-9]|20)\\d{2})`, 'g');
const BN_STOP = new Set('এর ও এবং অনুযায়ী মোতাবেক অনুসারে ধারা ধারার বিধি বিধির নং নম্বর সংশোধিত উক্ত ঐ এই সালের সনের বলে মতে অধীন অধীনে দ্বারা হইতে থেকে সাথে সহ জন্য বিষয়ে মামলা মামলায় প্রয়োগ আলোকে বিধান বিধানমতে অনুচ্ছেদ যাহা যা হয় হইয়াছে করা করিয়া তবে কিন্তু বাদী বিবাদী আদালত'.split(' '));
const CONSTITUTION = /(?:গণপ্রজাতন্ত্রী বাংলাদেশের সংবিধান|বাংলাদেশের সংবিধান|Constitution of (?:the )?People[’']s Republic of Bangladesh)/g;

function statuteName(raw: string, bn: boolean): string {
  const s = raw.replace(/\s+/g, ' ').trim();
  for (const k of KNOWN) if (s.endsWith(k) || s.toLowerCase().endsWith(k.toLowerCase())) return s.slice(s.length - k.length);
  if (bn) {
    const w = s.split(' ');
    let i = w.length - 1;
    while (i > 0 && !BN_STOP.has(w[i - 1])) i--;
    return w.slice(Math.max(i, w.length - 5)).join(' ');
  }
  return s.replace(/^(?:(?:under|of|in|see|vide|by|the|and|to|for|on)\s+)+/i, '').replace(/^the\s+/i, '');
}

/** A citation's identity: digits in English, spaces and case evened out. */
export const authorityKey = (s: string) => latin(s).toUpperCase().replace(/\s+/g, ' ').replace(/\s*([()[\],])\s*/g, '$1').trim();

/** The authorities a piece of text cites. */
export function findAuthorities(text: string): FoundAuthority[] {
  const out: FoundAuthority[] = [];
  const taken = (a: number, b: number) => out.some((x) => a < x.end && b > x.start);
  for (const m of text.matchAll(CITATION)) {
    const cite = m[0].replace(/\s+/g, ' ').trim();
    const start = m.index!, end = start + m[0].length;
    if (taken(start, end)) continue;
    const name = caseNameBefore(text, start);
    out.push({ start, end, kind: 'case', key: authorityKey(cite), text: name ? `${name}, ${cite}` : cite });
  }
  for (const [re, bn] of [[STATUTE_EN, false], [STATUTE_BN, true]] as const) {
    for (const m of text.matchAll(re)) {
      const name = statuteName(m[1], bn);
      if (!name || (!bn && !/^[A-Z]/.test(name))) continue;
      const year = m[2];
      const start = m.index! + m[0].lastIndexOf(name.split(' ')[0], m[0].length - year.length), end = m.index! + m[0].length;
      if (taken(start, end)) continue;
      const shown = `${name}, ${year}`;
      out.push({ start, end, kind: 'statute', key: authorityKey(name + ',' + year), text: shown });
    }
  }
  for (const m of text.matchAll(CONSTITUTION)) {
    if (!taken(m.index!, m.index! + m[0].length)) out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'statute', key: authorityKey(m[0]), text: m[0] });
  }
  return out.sort((a, b) => a.start - b.start);
}

// ---------- in the draft ----------

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    authorities: {
      /** Word's Mark Citation: the selection is an authority of a kind, listed as `text` (the selection's text if empty). */
      markAuthority: (kind: AuthorityKind, text?: string) => ReturnType;
      /** Takes the hand-made marks off the selection. */
      unmarkAuthority: () => ReturnType;
      /** Puts a table of authorities before the block at the caret. */
      insertToa: () => ReturnType;
      removeToa: () => ReturnType;
      /** Leaves one found authority out of the table, or brings it back. */
      toggleAuthority: (key: string) => ReturnType;
    };
  }
}

const BN = '০১২৩৪৫৬৭৮৯';
const num = (n: number, lang?: 'bn' | 'en') => (lang === 'en' ? String(n) : String(n).replace(/\d/g, (d) => BN[Number(d)]));
const collator = typeof Intl !== 'undefined' ? new Intl.Collator(['bn', 'en'], { sensitivity: 'base', numeric: true }) : null;

/** Every authority in the draft (found, or marked by hand), each once, with where it first appears and its pages. */
export function draftAuthorities(state: EditorState, L: PageLayout): (AuthorityEntry & { pos: number; pageList: number[] })[] {
  const byKey = new Map<string, { kind: AuthorityKind; key: string; text: string; pos: number; pages: Set<number> }>();
  const add = (kind: AuthorityKind, key: string, text: string, pos: number) => {
    const page = L.on ? pageOf(state, pos) : 0;
    const e = byKey.get(key);
    if (!e) byKey.set(key, { kind, key, text, pos, pages: new Set(page ? [page] : []) });
    else {
      if (page) e.pages.add(page);
      if (text.length > e.text.length && kind === e.kind) e.text = text; // the fullest form: with the case name
    }
  };
  state.doc.descendants((n, pos) => {
    if (n.type.name === 'toa' || n.type.name === 'toc') return false;
    if (n.type.name === 'footnote') {
      for (const f of findAuthorities(String(n.attrs.text ?? ''))) add(f.kind, f.key, f.text, pos);
      return false;
    }
    if (n.isTextblock) {
      // the text with each footnote, picture or reference as one character, so offsets are positions
      const text = n.textBetween(0, n.content.size, undefined, '￼');
      for (const f of findAuthorities(text)) add(f.kind, f.key, f.text, pos + 1 + f.start);
      // marked by hand
      n.descendants((c, p) => {
        if (c.type.name === 'footnote') for (const f of findAuthorities(String(c.attrs.text ?? ''))) add(f.kind, f.key, f.text, pos + 1 + p);
        const m = c.marks.find((x) => x.type.name === 'authority');
        if (m) add(m.attrs.kind, 'M:' + authorityKey(m.attrs.text || c.text || ''), m.attrs.text || c.text || '', pos + 1 + p);
      });
      return false;
    }
    return true;
  });
  const order: AuthorityKind[] = ['case', 'statute', 'other'];
  return [...byKey.values()]
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (collator ? collator.compare(a.text, b.text) : a.text.localeCompare(b.text)))
    .map((e) => {
      const pageList = [...e.pages].sort((a, b) => a - b);
      return { kind: e.kind, key: e.key, text: e.text, pos: e.pos, pageList, pages: pageList.map((p) => num(p, L.lang)).join(', ') };
    });
}

const parse = <T,>(s: unknown, d: T): T => { try { const v = JSON.parse(String(s ?? '')); return v ?? d; } catch { return d; } };
export const KIND_TITLE: Record<AuthorityKind, [string, string]> = { case: ['মামলা', 'Cases'], statute: ['আইন ও বিধি', 'Statutes'], other: ['অন্যান্য', 'Other authorities'] };

export const Authority = Mark.create({
  name: 'authority',
  inclusive: false,
  excludes: '',
  addAttributes() {
    return {
      kind: { default: 'case', parseHTML: (el) => el.getAttribute('data-authority') || 'case', renderHTML: (a) => ({ 'data-authority': a.kind }) },
      text: { default: '', parseHTML: (el) => el.getAttribute('data-authority-text') || '', renderHTML: (a) => (a.text ? { 'data-authority-text': a.text } : {}) },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-authority]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'auth-mark' }), 0];
  },
  addCommands() {
    return {
      markAuthority: (kind, text = '') => ({ state, tr, dispatch }) => {
        const { from, to } = state.selection;
        if (from === to) return false;
        const shown = (text || state.doc.textBetween(from, to, ' ')).trim();
        if (dispatch) dispatch(tr.addMark(from, to, state.schema.marks.authority.create({ kind, text: shown })));
        return true;
      },
      unmarkAuthority: () => ({ state, tr, dispatch }) => {
        const { from, to } = state.selection;
        if (dispatch) dispatch(tr.removeMark(from, to, state.schema.marks.authority));
        return true;
      },
    };
  },
});

const toaKey = new PluginKey('toa');

export const Toa = Node.create<{ getLayout: () => PageLayout }>({
  name: 'toa',
  group: 'block',
  atom: true,
  selectable: true,
  addOptions() {
    return { getLayout: () => ({ on: false }) as PageLayout };
  },
  addAttributes() {
    return {
      lang: { default: 'bn', parseHTML: (el) => el.getAttribute('data-lang') || 'bn', renderHTML: (a) => ({ 'data-lang': a.lang }) },
      // the keys of found authorities the owner left out
      exclude: { default: '[]', parseHTML: (el) => el.getAttribute('data-exclude') || '[]', renderHTML: (a) => ({ 'data-exclude': a.exclude }) },
      // what it showed last, so files and copies have it without the page
      entries: { default: '[]', parseHTML: (el) => el.getAttribute('data-entries') || '[]', renderHTML: (a) => ({ 'data-entries': a.entries }) },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-toa-block]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const en = node.attrs.lang === 'en';
    const entries = parse<AuthorityEntry[]>(node.attrs.entries, []);
    const kids: unknown[] = [['div', { class: 'toc-title' }, en ? 'Table of Authorities' : 'অথরিটির তালিকা']];
    let i = 0;
    for (const kind of ['case', 'statute', 'other'] as AuthorityKind[]) {
      const some = entries.filter((e) => e.kind === kind);
      if (!some.length) continue;
      kids.push(['div', { class: 'toa-kind' }, KIND_TITLE[kind][en ? 1 : 0]]);
      for (const e of some) kids.push(['div', { class: 'toc-line', 'data-level': '1', 'data-key': e.key, 'data-i': String(i++) }, ['span', { class: 'toc-text' }, e.text], ['span', { class: 'toc-dots' }], ['span', { class: 'toc-page' }, e.pages]]);
    }
    if (!entries.length) kids.push(['div', { class: 'toc-empty' }, en ? 'No authorities found yet' : 'এখনো কোনো মামলা বা আইনের উল্লেখ পাওয়া যায়নি']);
    return ['div', mergeAttributes(HTMLAttributes, { 'data-toa-block': '', class: 'toc toa', contenteditable: 'false' }), ...(kids as [])];
  },
  renderText() {
    return '';
  },
  addCommands() {
    return {
      insertToa: () => ({ state, tr, dispatch }) => {
        const L = this.options.getLayout();
        const node = state.schema.nodes.toa.create({ lang: L.lang ?? 'bn', entries: JSON.stringify(draftAuthorities(state, L).map(({ kind, key, text, pages }) => ({ kind, key, text, pages }))) });
        const $f = state.selection.$from;
        if (dispatch) dispatch(tr.insert($f.depth >= 1 ? $f.before(1) : 0, node).scrollIntoView());
        return true;
      },
      removeToa: () => ({ state, tr, dispatch }) => {
        const at: [number, number][] = [];
        state.doc.forEach((n, pos) => { if (n.type.name === 'toa') at.push([pos, pos + n.nodeSize]); });
        if (!at.length) return false;
        for (const [a, b] of at.reverse()) tr.delete(a, b);
        if (dispatch) dispatch(tr);
        return true;
      },
      toggleAuthority: (key) => ({ state, tr, dispatch }) => {
        let done = false;
        state.doc.forEach((n, pos) => {
          if (n.type.name !== 'toa') return;
          const ex = new Set(parse<string[]>(n.attrs.exclude, []));
          if (ex.has(key)) ex.delete(key); else ex.add(key);
          tr.setNodeMarkup(pos, undefined, { ...n.attrs, exclude: JSON.stringify([...ex]) });
          done = true;
        });
        if (done && dispatch) dispatch(tr);
        return done;
      },
    };
  },
  addProseMirrorPlugins() {
    const opts = this.options;
    return [
      new Plugin({
        key: toaKey,
        appendTransaction: (trs, _old, state) => {
          // only when the text or the page layout changed: the search reads the whole draft
          if (!trs.some((t) => t.docChanged || t.getMeta(paginationKey))) return null;
          let has = false;
          state.doc.forEach((n) => { if (n.type.name === 'toa') has = true; });
          if (!has) return null;
          const L = opts.getLayout();
          const all = draftAuthorities(state, L);
          const fix: [number, PMNode, string][] = [];
          state.doc.forEach((n, pos) => {
            if (n.type.name !== 'toa') return;
            const ex = new Set(parse<string[]>(n.attrs.exclude, []));
            const entries = JSON.stringify(all.filter((e) => !ex.has(e.key)).map(({ kind, key, text, pages }) => ({ kind, key, text, pages })));
            if (entries !== n.attrs.entries || (L.lang && L.lang !== n.attrs.lang)) fix.push([pos, n, entries]);
          });
          if (!fix.length) return null;
          const tr = state.tr;
          for (const [pos, n, entries] of fix) tr.setNodeMarkup(pos, undefined, { ...n.attrs, entries, lang: L.lang ?? n.attrs.lang });
          return tr.setMeta('addToHistory', false);
        },
        props: {
          // a tap on a line goes to where that authority is first cited
          handleClickOn: (view, _pos, node, _np, e) => {
            if (node.type.name !== 'toa') return false;
            const key = (e.target as HTMLElement).closest('.toc-line')?.getAttribute('data-key');
            const hit = key ? draftAuthorities(view.state, opts.getLayout()).find((x) => x.key === key) : null;
            if (!hit) return false;
            view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(Math.min(hit.pos, view.state.doc.content.size)))).scrollIntoView());
            view.focus();
            return true;
          },
        },
      }),
    ];
  },
});
