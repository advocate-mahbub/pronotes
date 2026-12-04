/**
 * The References tab (decisions.md 162–): footnotes now; the table of contents and the table of authorities
 * come in the next steps. A footnote's text is written in a card beside the page (Bangla with the chosen
 * keyboard), opened when a footnote is added or its number is tapped.
 */
import { useEffect, useReducer, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { footnoteAt, listFootnotes, noteNumber } from '../editor';
import { num, useT } from '../i18n';
import { BnTextarea, type BnProps } from './BnInput';
import { Popover } from './ui';

type Btn = (label: React.ReactNode, title: string, on: boolean, run: () => void, id: string) => React.ReactNode;
type Group = (label: string, children: React.ReactNode, id?: string) => React.ReactNode;

/** asks the footnote card to open and take the typing */
export const openFootnoteCard = (ed: Editor) => (ed.view.dom as HTMLElement).dispatchEvent(new CustomEvent('pn-footnote'));

export function referencesTab({ ed, btn, group, t, lang }: { ed: Editor; btn: Btn; group: Group; t: (s: string, v?: Record<string, string | number>) => string; lang: 'bn' | 'en' }) {
  const all = listFootnotes(ed.state.doc);
  let hasToc = false;
  ed.state.doc.forEach((n) => { if (n.type.name === 'toc') hasToc = true; });
  const go = (dir: 1 | -1) => {
    if (!all.length) return;
    const at = ed.state.selection.from;
    const next = dir > 0 ? all.find((f) => f.pos > at) ?? all[0] : [...all].reverse().find((f) => f.pos < at - 1) ?? all[all.length - 1];
    ed.chain().focus().setNodeSelection(next.pos).scrollIntoView().run();
  };
  return (
    <>
      {group(t('ফুটনোট'), (
        <>
          {btn(<span className="dz-lbl">ab¹ {t('ফুটনোট ইনসার্ট')}</span>, t('ফুটনোট ইনসার্ট (Ctrl+Alt+F): ক্যারেটে নম্বর, নোট পাতার নিচে'), false, () => { ed.chain().focus().insertFootnote('').run(); openFootnoteCard(ed); }, 'fn-insert')}
          {btn('◀', t('আগের ফুটনোট'), false, () => go(-1), 'fn-prev')}
          <span className="pic-size" data-testid="fn-count">{t('{n}টা', { n: num(all.length, lang) })}</span>
          {btn('▶', t('পরের ফুটনোট'), false, () => go(1), 'fn-next')}
        </>
      ), 'g-footnotes')}
      {group(t('সূচিপত্র'), (
        <>
          <Popover label={<span className="dz-lbl">☰ {t('সূচিপত্র')} ▾</span>} title={t('সূচিপত্র: শিরোনামগুলো, পাতা নম্বরসহ; সব সময় হালনাগাদ, চাপলে সেই শিরোনামে যায়')} testid="toc-menu" className="tb wide">
            {(close) => (
              <div className="menu" data-testid="toc-menu-list">
                {([[3, true, 'তিন স্তর, পাতা নম্বরসহ'], [2, true, 'দুই স্তর, পাতা নম্বরসহ'], [1, true, 'শুধু প্রধান শিরোনাম, পাতা নম্বরসহ'], [3, false, 'তিন স্তর, পাতা নম্বর ছাড়া']] as const).map(([levels, pages, label]) => (
                  <button key={label} type="button" data-testid={`toc-insert-${levels}${pages ? '' : '-nopage'}`}
                    onClick={() => { ed.chain().focus().removeToc().insertToc({ levels, pages }).run(); close(); }}>{t(label)}</button>
                ))}
                {hasToc && <button type="button" className="danger" data-testid="toc-remove" onClick={() => { ed.chain().focus().removeToc().run(); close(); }}>{t('সূচিপত্র মুছুন')}</button>}
              </div>
            )}
          </Popover>
          <Popover label={<span className="dz-lbl">{t('অ্যাড টেক্সট')} ▾</span>} title={t('অ্যাড টেক্সট: এই প্যারাগ্রাফ সূচিপত্রে কোন স্তরে থাকবে')} testid="toc-level" className="tb wide">
            {(close) => (
              <div className="menu" data-testid="toc-level-list">
                {([[1, 'স্তর ১'], [2, 'স্তর ২'], [3, 'স্তর ৩'], [0, 'সূচিপত্রে নয়'], [null, 'স্টাইল অনুযায়ী']] as const).map(([lv, label]) => (
                  <button key={label} type="button" data-testid={'toc-level-' + (lv ?? 'auto')} onClick={() => { ed.chain().focus().setTocLevel(lv).run(); close(); }}>{t(label)}</button>
                ))}
              </div>
            )}
          </Popover>
        </>
      ), 'g-toc')}
    </>
  );
}

/** The card for the footnote the selection is on: its text, and a way to take it out. */
export function FootnoteCard({ ed, bn, lang }: { ed: Editor; bn: BnProps; lang?: 'bn' | 'en' }) {
  const { t } = useT();
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const [draft, setDraft] = useState<{ pos: number; text: string } | null>(null);
  const timer = useRef<number>(undefined);
  useEffect(() => { ed.on('transaction', tick); return () => { ed.off('transaction', tick); }; }, [ed]);
  useEffect(() => {
    const open = () => requestAnimationFrame(() => (document.querySelector('[data-testid="fn-text"]') as HTMLTextAreaElement | null)?.focus());
    const dom = ed.view.dom as HTMLElement;
    dom.addEventListener('pn-footnote', open);
    return () => dom.removeEventListener('pn-footnote', open);
  }, [ed]);
  const f = footnoteAt(ed.state);
  // what is being typed stays while the card is open on the same footnote
  const text = draft && f && draft.pos === f.pos ? draft.text : f?.text ?? '';
  if (!f) return null;
  const save = (v: string) => {
    setDraft({ pos: f.pos, text: v });
    clearTimeout(timer.current);
    // the note's text goes into the draft a moment after typing stops (one step for Undo, one new page layout)
    timer.current = window.setTimeout(() => { ed.commands.updateFootnote(f.pos, v); }, 350);
  };
  const flush = () => { clearTimeout(timer.current); if (draft && draft.pos === f.pos && draft.text !== f.text) ed.commands.updateFootnote(f.pos, draft.text); };
  return (
    <aside className="cmt-card fn-card" data-testid="fn-card" aria-label={t('ফুটনোট')}>
      <header><b>{t('ফুটনোট')} {noteNumber(f.n, lang)}</b></header>
      <BnTextarea {...bn} className="sel fn-text" data-testid="fn-text" rows={3} value={text} placeholder={t('ফুটনোটের লেখা…')}
        onChange={(e) => save(e.target.value)} onBlur={flush} />
      <div className="cmt-actions">
        <button type="button" className="btn small" data-testid="fn-done" onPointerDown={(e) => e.preventDefault()} onClick={() => { flush(); setDraft(null); ed.chain().focus().setTextSelection(f.pos + 1).run(); }}>{t('ঠিক আছে')}</button>
        <button type="button" className="tb" data-testid="fn-delete" title={t('ফুটনোট মুছুন')} aria-label={t('ফুটনোট মুছুন')} onPointerDown={(e) => e.preventDefault()}
          onClick={() => { clearTimeout(timer.current); setDraft(null); ed.chain().focus().removeFootnote(f.pos).run(); }}>🗑</button>
      </div>
    </aside>
  );
}
