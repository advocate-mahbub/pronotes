/**
 * File → Open a Markdown file (.md) as a formatted draft (decisions.md 174): # headings, **bold**, *italic*,
 * ~~strike~~, `code` (Courier), [links](…), - and 1. lists (nested by indent), > quotes (indented), | tables |,
 * --- rules (* * *) and blank lines between paragraphs. A plain .txt file is one paragraph per line, as before.
 */
import type { JSONContent } from '@tiptap/core';

type M = NonNullable<JSONContent['marks']>;

/** **bold**, *italic*, ~~strike~~, `code`, [text](url) inside a line. */
export function mdInline(s: string, marks: M = []): JSONContent[] {
  const out: JSONContent[] = [];
  const re = /(\*\*|__)(.+?)\1|(\*|_)(?!\s)(.+?)\3(?![A-Za-z0-9])|~~(.+?)~~|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\\([\\`*_{}[\]()#+\-.!|~])/g;
  let at = 0;
  const text = (t: string, m: M) => { if (t) out.push({ type: 'text', text: t, ...(m.length ? { marks: m } : {}) }); };
  for (const m of s.matchAll(re)) {
    text(s.slice(at, m.index), marks);
    if (m[2] !== undefined) out.push(...mdInline(m[2], [...marks, { type: 'bold' }]));
    else if (m[4] !== undefined) out.push(...mdInline(m[4], [...marks, { type: 'italic' }]));
    else if (m[5] !== undefined) out.push(...mdInline(m[5], [...marks, { type: 'strike' }]));
    else if (m[6] !== undefined) text(m[6], [...marks, { type: 'textStyle', attrs: { fontFamily: 'Courier New' } }]);
    else if (m[7] !== undefined) out.push(...mdInline(m[7], [...marks, { type: 'link', attrs: { href: m[8] } }]));
    else if (m[9] !== undefined) text(m[9], marks);
    at = m.index! + m[0].length;
  }
  text(s.slice(at), marks);
  return out;
}

const para = (s: string): JSONContent => { const c = mdInline(s.trim()); return { type: 'paragraph', ...(c.length ? { content: c } : {}) }; };
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function importMarkdown(src: string, name = ''): { content: JSONContent; title: string; notes: string[] } {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out: JSONContent[] = [];
  let i = 0;
  let buf: string[] = [];
  const flush = () => { if (buf.length) out.push(para(buf.join(' '))); buf = []; };
  while (i < lines.length) {
    const l = lines[i];
    let m: RegExpExecArray | null;
    if (!l.trim()) { flush(); i++; continue; }
    if ((m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l))) {
      flush();
      const c = mdInline(m[2]);
      out.push({ type: 'heading', attrs: { level: Math.min(m[1].length, 3) }, ...(c.length ? { content: c } : {}) });
      i++; continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); out.push({ type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ type: 'text', text: '* * *' }] }); i++; continue; }
    if (/^```/.test(l)) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      i++;
      for (const c of code) out.push({ type: 'paragraph', ...(c ? { content: [{ type: 'text', text: c, marks: [{ type: 'textStyle', attrs: { fontFamily: 'Courier New' } }] }] } : {}) });
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? '')) {
      flush();
      const rows: string[][] = [cells(l)];
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push({ type: 'table', content: rows.map((r, ri) => ({ type: 'tableRow', content: r.map((c) => ({ type: ri ? 'tableCell' : 'tableHeader', content: [para(c)] })) })) });
      continue;
    }
    if (/^\s*>/.test(l)) {
      flush();
      const q: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push({ ...para(q.join(' ')), attrs: { indL: 720 } }); // a quote: indented
      continue;
    }
    if (LIST.test(l)) {
      flush();
      // nested lists by indent
      const root: JSONContent[] = [];
      const stack: { indent: number; list: JSONContent }[] = [];
      while (i < lines.length && (m = LIST.exec(lines[i]))) {
        const indent = m[1].replace(/\t/g, '    ').length;
        const type = /\d/.test(m[2]) ? 'orderedList' : 'bulletList';
        const item: JSONContent = { type: 'listItem', content: [para(m[3])] };
        while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
        const top = stack[stack.length - 1];
        if (top && top.indent === indent && top.list.type === type) top.list.content!.push(item);
        else if (top && top.indent < indent) {
          const sub: JSONContent = { type, content: [item] };
          const last = top.list.content![top.list.content!.length - 1];
          last.content!.push(sub);
          stack.push({ indent, list: sub });
        } else {
          if (top && top.indent === indent) stack.pop();
          const list: JSONContent = { type, content: [item] };
          if (stack.length) { const pc = stack[stack.length - 1].list.content!; pc[pc.length - 1].content!.push(list); } else root.push(list);
          stack.push({ indent, list });
        }
        i++;
      }
      out.push(...root);
      continue;
    }
    buf.push(l);
    i++;
  }
  flush();
  return { content: { type: 'doc', content: out.length ? out : [{ type: 'paragraph' }] }, title: name.replace(/\.[^.]+$/, ''), notes: [] };
}
