/**
 * Bangla word list for suggestions (owner's decision 56): words.txt from
 * github.com/habibullahnaiem/bangla-spellcheck-dict, cleaned (affixes, multi-word entries,
 * superscripts and non-Bangla entries removed; য়/ড়/ঢ় precomposed), one word per line, sorted.
 * Shipped as public/dict/bn-words.txt and loaded after the app starts; the owner's own words
 * always rank above it.
 */
let WORDS: string[] = [];

export const DICTIONARY_URL = './dict/bn-words.txt';

export function setDictionary(text: string): number {
  WORDS = text.split('\n').filter(Boolean);
  // the file is sorted by code point; keep it so even if it was edited by hand
  for (let i = 1; i < WORDS.length; i++) if (WORDS[i - 1] > WORDS[i]) { WORDS.sort(); break; }
  return WORDS.length;
}

export const dictionarySize = () => WORDS.length;
/** the whole list (Review → বানান looks for close words in it) */
export const allDictionaryWords = (): readonly string[] => WORDS;
export const clearDictionary = () => { WORDS = []; };
export const inDictionary = (w: string) => {
  const i = lowerBound(w);
  return i < WORDS.length && WORDS[i] === w;
};

function lowerBound(key: string): number {
  let lo = 0;
  let hi = WORDS.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (WORDS[mid] < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Up to `limit` dictionary words that start with `prefix`, shortest first. */
export function dictionaryWords(prefix: string, limit = 24, scan = 20000): string[] {
  if (!prefix || !WORDS.length) return [];
  const out: string[] = [];
  for (let i = lowerBound(prefix), n = 0; i < WORDS.length && n < scan && WORDS[i].startsWith(prefix); i++, n++) {
    if (WORDS[i] !== prefix) out.push(WORDS[i]);
  }
  return out.sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).slice(0, limit);
}

// ---------- the owner's own word lists (decisions.md 103) ----------
/** Word lists the owner imported (a .txt file: words separated by lines, spaces or commas), by id. */
const LISTS = new Map<string, string[]>();
/** The lists that are on, in the order their words are offered; 'bn' is the shipped list above. */
let ORDER: string[] = ['bn'];
const keyOf = (w: string) => w.toLowerCase();
/** য়, ড়, ঢ় as one character each, as ProNotes writes them. */
const precompose = (w: string) => w.replace(/\u09af\u09bc/g, '\u09df').replace(/\u09a1\u09bc/g, '\u09dc').replace(/\u09a2\u09bc/g, '\u09dd');
const WORD = /^(?:[\u0980-\u09ff\u200c\u200d]{2,}|[A-Za-z][A-Za-z'-]+)$/;

/** The words of an imported file: Bangla or English words of two letters or more, each once, sorted for lookup. */
export function parseWordList(text: string): string[] {
  const seen = new Set<string>();
  for (const raw of text.split(/[\s,;।|]+/)) {
    const w = precompose(raw.trim().replace(/^["'“‘(]+|["'”’).]+$/g, ''));
    if (WORD.test(w)) seen.add(w);
  }
  return [...seen].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : keyOf(a) > keyOf(b) ? 1 : 0));
}
export function setWordList(id: string, text: string): number {
  const words = parseWordList(text);
  LISTS.set(id, words);
  return words.length;
}
export const removeWordList = (id: string) => { LISTS.delete(id); };
/** Which lists are on, first first. */
export const setListOrder = (ids: string[]) => { ORDER = [...ids]; };

function fromList(words: string[], prefix: string, limit: number, scan = 20000): string[] {
  const key = keyOf(prefix);
  let lo = 0, hi = words.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (keyOf(words[mid]) < key) lo = mid + 1; else hi = mid; }
  const out: string[] = [];
  for (let i = lo, n = 0; i < words.length && n < scan && keyOf(words[i]).startsWith(key); i++, n++) if (keyOf(words[i]) !== key) out.push(words[i]);
  return out.sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).slice(0, limit);
}

/** Words from every list that is on, each once, with the place of its list (0 = first). */
export function listWords(prefix: string, limit = 24): [string, number][] {
  if (!prefix) return [];
  const seen = new Set<string>();
  const out: [string, number][] = [];
  ORDER.forEach((id, place) => {
    const ws = id === 'bn' ? dictionaryWords(prefix, limit) : fromList(LISTS.get(id) ?? [], prefix, limit);
    for (const w of ws) if (!seen.has(w)) { seen.add(w); out.push([w, place]); }
  });
  return out;
}

/** Loads the list once (the service worker keeps it for offline use). The preview build carries it inline. */
let loading: Promise<number> | null = null;
export function loadDictionary(fetchImpl: typeof fetch = fetch): Promise<number> {
  if (loading) return loading;
  const inline = (globalThis as { __PN_DICT?: string }).__PN_DICT;
  loading = inline
    ? Promise.resolve(setDictionary(inline))
    : fetchImpl(DICTIONARY_URL).then((r) => (r.ok ? r.text() : '')).then(setDictionary).catch(() => 0);
  return loading;
}

/** Lets the list be loaded again after it was turned off. */
export const resetDictionaryLoad = () => { loading = null; };
