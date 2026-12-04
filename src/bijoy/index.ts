/**
 * Unicode ⇄ Bijoy (SutonnyMJ ANSI). The core converter is the tested v8 library,
 * vendored unchanged in ./vendor. This file adds the v8 helpers for mixed
 * Bangla/English text (bijoyRuns, bijoyFromHtml).
 */
import { toBijoy as libToBijoy, toUnicode as libToUnicode } from './vendor/bijoy-lib.js';

/**
 * Is this plain text Bijoy (typed in SutonnyMJ and copied without its font)? Decided by words, not single signs:
 * English with a few "·", "…", "→" or "é" (a command, a web page, a name) is not Bijoy (the owner's report: pasted
 * English turned into Bangla letters). A Bijoy word has a sign joined to its letters (‡K, †gvt, c¶, ˆea) or Bijoy's
 * shapes (Av…, wb…, …v…); there must be at least two such signs and a good share of such words, and few everyday
 * English words.
 */
const SIGN = '‡†ˆ‰©¨ª«¯š›¤®ÖË¶';
const STRONG = new RegExp(`[A-Za-z\`][${SIGN}]|[${SIGN}][A-Za-z\`]`);
const SHAPE = /^[^A-Za-z]*(Av|w[A-Za-z`])|[A-Za-z]v[A-Za-z`]|[A-Za-z]v[,.|]?$/;
const ENGLISH = /^(the|and|of|to|in|is|for|with|on|an?|be|this|that|from|by|it|as|or|are|was|were|will|not|you|your|we|our|git|npm|https?:|www\.)$/i;
export function looksBijoy(s: string): boolean {
  if (!s || /[ঀ-৿]/.test(s)) return false;
  const words = s.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
  if (!words.length) return false;
  let strong = 0, shape = 0, eng = 0;
  for (const w of words) {
    if (STRONG.test(w)) strong++;
    else if (SHAPE.test(w)) shape++;
    if (ENGLISH.test(w.replace(/^[^A-Za-z]+|[^A-Za-z:.]+$/g, ''))) eng++;
  }
  const n = words.length;
  if (eng / n >= 0.12) return false;
  if (strong >= 2 && (strong + shape) / n >= 0.3) return true;
  return n <= 3 && strong >= 1;
}

/** A Bangla letter, sign or kar: text after it continues the same word. */
const BN_IN_WORD = /[\u0981-\u0983\u0985-\u09B9\u09BC-\u09D7\u09DC-\u09DF\u09E6-\u09EF\u200C\u200D]$/;

/**
 * Unicode → Bijoy, with the SutonnyMJ glyph fixes the owner checked (decision 42):
 * স্ত "¯Í" (not "¯—"), ন্ত "šÍ", স্তু "¯‘", রু "iæ" (not "i“"), দ্রু "`ªæ", quotes “ ” ‘ ’ → Ò Ó Ô Õ
 * (straight " and ' too, opening or closing by position).
 * `prev` is the text just before (another formatting run of the same paragraph): when it ends
 * inside a word, a leading ে-কার stays the in-word form ‡ instead of the word-start form †.
 */
export function toBijoy(u: string, prev = ''): string {
  // quotes travel as private placeholders: the library's own output uses ‘ ’ “ ” as letter parts (স্তু ¯‘, স্থ ¯’)
  const q = u
    .replace(/(^|[\s([{—–-])"/g, '$1“').replace(/"/g, '”')
    .replace(/(^|[\s([{—–-])'/g, '$1‘').replace(/'/g, '’')
    .replace(/“/g, '\uE020').replace(/”/g, '\uE021').replace(/‘/g, '\uE022').replace(/’/g, '\uE023');
  const cont = BN_IN_WORD.test(prev) && !/^\s/.test(q);
  let b: string;
  if (cont) {
    // encode as if a consonant came before, then take it off again
    const w = libToBijoy('ক' + q);
    b = w.startsWith('K') ? w.slice(1) : libToBijoy(q);
  } else b = libToBijoy(q);
  return b
    // “ and ‘ in the library's output are always parts of letters (রু i“, স্তু, ন্তু …) — real quotes
    // travel as placeholders — so an ে-কার after them is inside the word: ‡, not the word-start †
    .replace(/([“‘])†/g, '$1‡')
    .replace(/([\uE020\uE022])‡/g, '$1†')
    .replace(/([¯š])—y/g, '$1‘')
    .replace(/([¯š])—/g, '$1Í')
    .replace(/i“/g, 'iæ')
    .replace(/ª“/g, 'ªæ')
    .replace(/[«Ö]/g, '«')
    .replace(RAPHALA, raphala)
    .replace(/\uE020/g, 'Ò').replace(/\uE021/g, 'Ó').replace(/\uE022/g, 'Ô').replace(/\uE023/g, 'Õ');
}

/**
 * র-ফলা has three shapes in SutonnyMJ, chosen by the letter it hangs from, as in the approved
 * Bijoy Classic layout (reference/approved-layouts/m17n/bn-bijoyClassic.mim):
 *   Ö — প্র cÖ, গ্র MÖ, শ্র kÖ, ষ্প্র ®úÖ
 *   « — ফ্র d«, হ্র n«, ছ্র Q«, and the conjuncts ক্ত্র ³«, ঙ্ক্র ¼«, ন্ধ্র Ü«, ল্ফ্র î«, স্ফ্র ù«, চ্ছ্র ”Q«
 *   ª — every other letter: দ্র `ª, ব্র eª, খ্র Lª, ট্র Uª, স্প্র ¯úª …
 * The library writes « after every letter; this puts the right one.
 */
const RAPHALA = /(®ú|[\s\S])«/g;
const RAPHALA_WIDE = new Set(['c', 'M', 'k', '®ú']);
const RAPHALA_HOOK = new Set(['d', 'n', 'Q', '³', '¼', 'Ü', 'î', 'ù']);
const raphala = (_m: string, before: string) =>
  before + (RAPHALA_WIDE.has(before) ? 'Ö' : RAPHALA_HOOK.has(before) ? '«' : 'ª');

/** Bijoy → Unicode. Ò Ó Ô Õ come back as curly quotes (the library made them straight). */
export function toUnicode(b: string): string {
  return libToUnicode(b.replace(/Ò/g, '\uE010').replace(/Ó/g, '\uE011').replace(/Ô/g, '\uE012').replace(/Õ/g, '\uE013'))
    .replace(/\uE010/g, '“').replace(/\uE011/g, '”').replace(/\uE012/g, '‘').replace(/\uE013/g, '’');
}

export interface Run {
  /** true = English run (kept as is, English font); false = Bangla run converted to Bijoy. */
  en: boolean;
  text: string;
}

const EN_RUN = /[A-Za-z][A-Za-z0-9@#$%&*_+=/\\.:'"()[\]{}<>?!,;-]*(?:[ \t]+[A-Za-z0-9(][A-Za-z0-9@#$%&*_+=/\\.:'"()[\]{}<>?!,;-]*)*/g;

/** Split Unicode text into English runs and Bangla runs (Bangla converted to Bijoy). v8 `bijoyRuns`. */
export function bijoyRuns(src: string, prev = ''): Run[] {
  const out: Run[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  EN_RUN.lastIndex = 0;
  while ((m = EN_RUN.exec(src))) {
    const s = m.index;
    const txt = m[0];
    if (s > last) out.push({ en: false, text: toBijoy(src.slice(last, s), last === 0 ? prev : '') });
    out.push({ en: true, text: txt });
    last = s + txt.length;
  }
  if (last < src.length) out.push({ en: false, text: toBijoy(src.slice(last), last === 0 ? prev : '') });
  return out.filter((r) => r.text);
}

const escH = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Clipboard HTML for Word: Bangla runs in the Bijoy font, English runs in an English font. */
export function runsToClipboardHtml(runs: Run[], bijoyFont: string, englishFont: string): string {
  return (
    '<meta charset="utf-8"><div>' +
    runs
      .map((r) => '<span style="font-family:' + (r.en ? "'" + englishFont + "'" : "'" + bijoyFont + "'") + '">' + escH(r.text).replace(/\n/g, '<br>') + '</span>')
      .join('') +
    '</div>'
  );
}

/**
 * Read clipboard HTML (e.g. copied from Word) and convert only the runs set in a
 * Bijoy/ANSI font. Returns null when no Bijoy-font run is found. v8 `bijoyFromHtml`.
 */
export function bijoyFromHtml(html: string | null | undefined, parser: DOMParser = new DOMParser()): string | null {
  if (!html || !/mj|bijoy|sulekha/i.test(html)) return null;
  const doc = parser.parseFromString(html, 'text/html');
  const rules: [string, string][] = [];
  doc.querySelectorAll('style').forEach((s) => {
    const re = /([^{}]+)\{([^}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s.textContent || ''))) {
      const f = /(?:^|[;\s{])font-family:\s*([^;]+)/i.exec(m[2]);
      if (f) rules.push([m[1].trim(), f[1]]);
    }
  });
  const isBj = (f: string) => /(sutonny|sulekha|bijoy|\w+)\s*mj\b|sutonnymj|bijoy/i.test(f) && !/omj/i.test(f);
  const fontOf = (el: Element | null): string => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const sa = e.getAttribute('style') || '';
      const m = /(?:^|;)\s*font-family:\s*([^;]+)/i.exec(sa);
      if (m) return m[1];
      if (e.tagName === 'FONT' && e.getAttribute('face')) return e.getAttribute('face')!;
      for (const [sel, f] of rules) {
        try {
          if (e.matches(sel)) return f;
        } catch {
          /* selector the DOM cannot match, e.g. Word's @page rules */
        }
      }
    }
    return '';
  };
  const BLOCK = /^(P|DIV|LI|H[1-6]|TR|TABLE|UL|OL|BLOCKQUOTE)$/;
  let out = '';
  let found = false;
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      const s = (n.nodeValue || '').replace(/[\r\n]+/g, ' ').replace(/ /g, ' ');
      if (!s) return;
      if (isBj(fontOf(n.parentElement))) {
        found = true;
        out += toUnicode(s);
      } else out += s;
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    if (el.tagName === 'BR') {
      out += '\n';
      return;
    }
    if (el.tagName === 'STYLE' || el.tagName === 'SCRIPT' || el.tagName === 'HEAD') return;
    el.childNodes.forEach(walk);
    if (BLOCK.test(el.tagName) && !/\n$/.test(out)) out += '\n';
  };
  walk(doc.body);
  return found ? out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^\s+|\s+$/g, '') : null;
}

export const PASTE_MSG_HTML = 'বাংলা অংশ ইউনিকোডে বদলে বসানো হলো, ইংরেজি অংশ যেমন ছিল';
export const PASTE_MSG_TEXT = 'বিজয় লেখা চেনা গেছে, ইউনিকোডে বসানো হলো';

/**
 * v8 paste rule: Word HTML with Bijoy-font runs → convert only those runs; plain text that
 * looks like Bijoy → convert all of it; otherwise null (paste normally).
 */
export function convertBijoyPaste(text: string, html: string, parser?: DOMParser): { text: string; message: string } | null {
  if (!text) return null;
  const u = html ? bijoyFromHtml(html, parser) : null;
  if (u !== null) return { text: u, message: PASTE_MSG_HTML };
  if (looksBijoy(text)) return { text: toUnicode(text), message: PASTE_MSG_TEXT };
  return null;
}

/** A font that holds Bijoy (ANSI) text: SutonnyMJ, SulekhaT, … (not the Unicode SutonnyOMJ). */
/** Families the app knows are Bijoy (ANSI) encoded: the user's own ANSI fonts and the chosen Bijoy font. */
const ANSI_FAMILIES = new Set<string>();
export function setAnsiFamilies(names: Iterable<string>): void {
  ANSI_FAMILIES.clear();
  for (const n of names) if (n) ANSI_FAMILIES.add(n.toLowerCase());
}

/**
 * Is text in this font Bijoy (ANSI) encoded? By name (…MJ, Sulekha…, …Bijoy…; not SutonnyOMJ, which is
 * Unicode) or because the user added it as an ANSI font. Any font in a stack counts ("SutonnyMJ", serif).
 */
export function isBijoyFont(f: unknown, bijoyFont?: string): boolean {
  const n = String(f ?? '').replace(/["']/g, '').split(',')[0].trim();
  if (!n) return false;
  if (n === bijoyFont || ANSI_FAMILIES.has(n.toLowerCase())) return true;
  return /mj\b|mj$|^sulekha|bijoy/i.test(n) && !/omj\b|omj$/i.test(n);
}

/** Font of a Tiptap JSON text node (textStyle mark), if any. */
export function nodeFont(n: { marks?: { type: string; attrs?: Record<string, unknown> }[] }): string | undefined {
  const f = n.marks?.find((m) => m.type === 'textStyle')?.attrs?.fontFamily;
  return f ? String(f).replace(/["']/g, '').split(',')[0].trim() : undefined;
}
