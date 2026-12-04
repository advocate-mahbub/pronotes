/**
 * Plain text (.txt) and Markdown (.md) from the editor's JSON. Legal numbered paragraphs keep their
 * numbers ("১।" or "1."), lists keep their markers, tables become tab-separated rows (txt) or
 * Markdown tables (md).
 */
import type { JSONContent } from '@tiptap/core';
import { paraNumber, type DocLang } from '../docx-export/page';
import { isBijoyFont, nodeFont, toUnicode } from '../bijoy';
import { fixNukta } from '../bornona-engine';
import { listLabel } from '../editor/list-styles';

export interface TextOptions {
  lang: DocLang;
  legal: boolean;
}

/** Text of a node; text typed in Bijoy (ANSI typing) comes back as Unicode. */
const TOA_KINDS: [string, [string, string]][] = [['case', ['মামলা', 'Cases']], ['statute', ['আইন ও বিধি', 'Statutes']], ['other', ['অন্যান্য', 'Other authorities']]];
/** a table of authorities' entries, by kind */
export const toaGroups = (n: JSONContent): { title: [string, string]; items: { text: string; pages: string }[] }[] => {
  const all = tocLines(n) as unknown as { kind: string; text: string; pages: string }[];
  return TOA_KINDS.map(([k, title]) => ({ title, items: all.filter((e) => e.kind === k) })).filter((g) => g.items.length);
};
export const tocLines = (n: JSONContent): { level: number; text: string; page: string }[] => {
  try { const v = JSON.parse(String(n.attrs?.entries ?? '[]')); return Array.isArray(v) ? v : []; } catch { return []; }
};

/** footnotes met while writing (decisions.md 162): the number in the text, the notes at the end */
let NOTES: string[] | null = null;
let NOTE_MD = false;
let NOTE_LANG: DocLang = 'bn';
const noteMark = (n: number) => (NOTE_MD ? `[^${n}]` : '[' + (NOTE_LANG === 'en' ? String(n) : String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)])) + ']');
function footnote(n: JSONContent): string {
  if (!NOTES) return '';
  NOTES.push(String(n.attrs?.text ?? ''));
  return noteMark(NOTES.length);
}
const notesAtEnd = (sep: string) => (NOTES?.length ? sep + NOTES.map((t, i) => (NOTE_MD ? `[^${i + 1}]: ` : noteMark(i + 1) + ' ') + t).join(sep) : '');
/** Review → Track Changes (decisions.md 166): plain text has the text as it would be after accepting every change */
const struck = (n: JSONContent) => !!n.marks?.some((m) => m.type === 'deletion');
const textOf = (n: JSONContent): string => struck(n) ? '' : n.type === 'footnote' ? footnote(n) : n.type === 'xref' ? String(n.attrs?.label ?? '') : (n.text && isBijoyFont(nodeFont(n as never)) ? fixNukta(toUnicode(n.text)) : n.text ?? '');
const inline = (nodes: JSONContent[] = []) => nodes.map((n) => (n.type === 'hardBreak' ? '\n' : textOf(n))).join('');

/** Markdown for the inline content with bold/italic/strike/sup/sub. */
function inlineMd(nodes: JSONContent[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === 'hardBreak') return '  \n';
      if (n.type === 'footnote') return textOf(n);
      let s = textOf(n).replace(/([\\`*_[\]#|<>~])/g, '\\$1');
      if (!s.trim()) return s;
      const marks = new Set((n.marks || []).map((m) => m.type));
      if (marks.has('superscript')) s = `<sup>${s}</sup>`;
      if (marks.has('subscript')) s = `<sub>${s}</sub>`;
      if (marks.has('strike')) s = `~~${s}~~`;
      if (marks.has('italic')) s = `*${s}*`;
      if (marks.has('bold')) s = `**${s}**`;
      if (marks.has('underline')) s = `<u>${s}</u>`;
      if (marks.has('highlight')) s = `<mark>${s}</mark>`;
      return s;
    })
    .join('');
}

function walk(nodes: JSONContent[], o: TextOptions, md: boolean, out: string[], counter: { n: number }, depth = 0) {
  for (const n of nodes) {
    switch (n.type) {
      case 'paragraph': {
        const text = md ? inlineMd(n.content) : inline(n.content);
        let prefix = '';
        if (o.legal && n.attrs?.pstyle === 'numbered') prefix = paraNumber(++counter.n, o.lang) + (md ? ' ' : '\t');
        let line = prefix + text;
        if (md && o.legal && (n.attrs?.pstyle === 'title' || n.attrs?.pstyle === 'heading')) line = (n.attrs.pstyle === 'title' ? '# ' : '## ') + line;
        else if (md && (n.attrs?.textAlign === 'center' || n.attrs?.pstyle === 'right' || n.attrs?.textAlign === 'right') && text) line = `<p align="${n.attrs?.textAlign === 'center' ? 'center' : 'right'}">${line}</p>`;
        out.push(line);
        break;
      }
      case 'heading': {
        const level = Number(n.attrs?.level ?? 1);
        out.push(md ? '#'.repeat(level) + ' ' + inlineMd(n.content) : inline(n.content));
        break;
      }
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        (n.content || []).forEach((li, i) => {
          const ind = '  '.repeat(depth);
          const mark =
            n.type === 'bulletList' ? (md ? '-' : '•') : n.type === 'taskList' ? (md ? (li.attrs?.checked ? '- [x]' : '- [ ]') : li.attrs?.checked ? '☑' : '☐') : listLabel(n.attrs?.listStyle, Number(n.attrs?.start ?? 1) + i);
          const [first, ...rest] = li.content || [];
          out.push(ind + mark + ' ' + (md ? inlineMd(first?.content) : inline(first?.content)));
          const sub: string[] = [];
          walk(rest, o, md, sub, counter, depth + 1);
          out.push(...sub);
        });
        if (md) out.push('');
        break;
      case 'table': {
        const rows = (n.content || []).map((r) => (r.content || []).map((c) => (c.content || []).map((p) => (md ? inlineMd(p.content) : inline(p.content))).join(md ? '<br>' : ' ')));
        if (md) {
          const cols = Math.max(1, ...rows.map((r) => r.length));
          const fmt = (r: string[]) => '| ' + Array.from({ length: cols }, (_, i) => (r[i] ?? '').replace(/\|/g, '\\|')).join(' | ') + ' |';
          out.push('', fmt(rows[0] ?? []), '|' + ' --- |'.repeat(cols), ...rows.slice(1).map(fmt), '');
        } else out.push(...rows.map((r) => r.join('\t')));
        break;
      }
      case 'pageBreak':
        out.push(md ? '\n---\n' : '\f');
        break;
      case 'toa': {
        // References → অথরিটির তালিকা (decisions.md 164): by kind, as it was last shown
        const en = n.attrs?.lang === 'en';
        out.push((md ? '**' : '') + (en ? 'Table of Authorities' : 'অথরিটির তালিকা') + (md ? '**' : ''));
        for (const g of toaGroups(n)) {
          out.push((md ? '*' : '') + (en ? g.title[1] : g.title[0]) + (md ? '*' : ''));
          for (const e of g.items) out.push((md ? '- ' : '  ') + e.text + (e.pages ? (md ? ' — ' : '\t') + e.pages : ''));
        }
        break;
      }
      case 'toc': {
        // References → সূচিপত্র (decisions.md 163): the contents as it was last shown
        const entries = tocLines(n);
        out.push((md ? '**' : '') + (n.attrs?.lang === 'en' ? 'Contents' : 'সূচিপত্র') + (md ? '**' : ''));
        for (const e of entries) out.push((md ? '  '.repeat(e.level - 1) + '- ' : '  '.repeat(e.level - 1)) + e.text + (e.page ? (md ? ' — ' : '\t') + e.page : ''));
        break;
      }
    }
  }
}

/** Plain text, Windows line endings (Notepad on older Windows shows \n-only files on one line). */
export function toPlainText(doc: JSONContent, o: TextOptions): string {
  const out: string[] = [];
  NOTES = []; NOTE_MD = false; NOTE_LANG = o.lang;
  try {
    walk(doc.content || [], o, false, out, { n: 0 });
    return out.join('\r\n') + notesAtEnd('\r\n');
  } finally { NOTES = null; }
}

export function toMarkdown(doc: JSONContent, title: string, o: TextOptions): string {
  const out: string[] = [];
  NOTES = []; NOTE_MD = true; NOTE_LANG = o.lang;
  try {
    walk(doc.content || [], o, true, out, { n: 0 });
    // paragraphs need a blank line between them in Markdown
    return ('# ' + title + '\n\n' + out.join('\n\n') + notesAtEnd('\n\n')).replace(/\n{3,}/g, '\n\n').trim() + '\n';
  } finally { NOTES = null; }
}
