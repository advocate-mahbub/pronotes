/**
 * The References tab (decisions.md 162–): footnotes now; the table of contents and the table of authorities
 * come in the next steps. A footnote's text is written in a card beside the page (Bangla with the chosen
 * keyboard), opened when a footnote is added or its number is tapped.
 */
import { useEffect, useReducer, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { draftAuthorities, footnoteAt, KIND_TITLE, listFootnotes, noteNumber, type AuthorityKind, type PageLayout } from '../editor';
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
      {group(t('অথরিটির তালিকা'), (
        <>
          <Popover label={<span className="dz-lbl">⚖ {t('অথরিটির তালিকা')} ▾</span>} title={t('অথরিটির তালিকা: লেখায় উল্লেখ করা মামলা আর আইন, পাতা নম্বরসহ')} testid="toa-menu" className="tb wide">
            {(close) => <ToaMenu ed={ed} close={close} t={t} />}
          </Popover>
          <Popover label={<span className="dz-lbl">{t('মার্ক সাইটেশন')} ▾</span>} title={t('মার্ক সাইটেশন: সিলেক্ট করা লেখা তালিকায় যোগ (যেটা নিজে খুঁজে পায়নি)')} testid="toa-mark" className="tb wide">
            {(close) => <MarkCitation ed={ed} close={close} t={t} />}
          </Popover>
        </>
      ), 'g-toa')}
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

type T = (s: string, v?: Record<string, string | number>) => string;
const layoutOf = (ed: Editor): PageLayout => {
  const x = ed.extensionManager.extensions.find((e) => e.name === 'toa');
  return (x?.options as { getLayout?: () => PageLayout } | undefined)?.getLayout?.() ?? ({ on: false } as PageLayout);
};

/** The table of authorities: put it in or take it out, and see what was found — leave out what the search got wrong. */
function ToaMenu({ ed, close, t }: { ed: Editor; close: () => void; t: T }) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  let toa: { exclude: string } | null = null;
  ed.state.doc.forEach((n) => { if (n.type.name === 'toa') toa = n.attrs as { exclude: string }; });
  const ex = new Set<string>(toa ? (JSON.parse((toa as { exclude: string }).exclude || '[]') as string[]) : []);
  const all = draftAuthorities(ed.state, layoutOf(ed));
  return (
    <div className="menu toa-menu" data-testid="toa-menu-list">
      <button type="button" data-testid="toa-insert" onClick={() => { ed.chain().focus().removeToa().insertToa().run(); close(); }}>{t(toa ? 'তালিকা নতুন করে বসান (ক্যারেটের আগে)' : 'তালিকা ইনসার্ট (ক্যারেটের আগে)')}</button>
      {toa && <button type="button" className="danger" data-testid="toa-remove" onClick={() => { ed.chain().focus().removeToa().run(); close(); }}>{t('তালিকা মুছুন')}</button>}
      <div className="toa-found" data-testid="toa-found">
        {!all.length && <p className="muted">{t('এখনো কোনো মামলা বা আইনের উল্লেখ পাওয়া যায়নি')}</p>}
        {(['case', 'statute', 'other'] as AuthorityKind[]).map((k) => {
          const some = all.filter((e) => e.kind === k);
          if (!some.length) return null;
          return (
            <div key={k}>
              <b className="toa-kind">{t(KIND_TITLE[k][0])}</b>
              {some.map((e) => (
                <div className="toa-row" key={e.key} data-testid="toa-row">
                  <label title={toa ? t('তালিকায় রাখুন / বাদ দিন') : t('আগে তালিকা ইনসার্ট করুন')}>
                    <input type="checkbox" data-testid="toa-keep" disabled={!toa} checked={!ex.has(e.key)} onChange={() => { ed.commands.toggleAuthority(e.key); bump(); }} />
                    <span>{e.text}</span>
                  </label>
                  <button type="button" className="tb" data-testid="toa-go" title={t('সেখানে যান')} aria-label={t('সেখানে যান')}
                    onClick={() => { ed.chain().focus().setTextSelection(Math.min(e.pos, ed.state.doc.content.size)).scrollIntoView().run(); close(); }}>→</button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Word's Mark Citation: the selection as an authority of a kind, listed under a text of the owner's choice. */
function MarkCitation({ ed, close, t }: { ed: Editor; close: () => void; t: T }) {
  const { from, to } = ed.state.selection;
  const [text, setText] = useState(() => ed.state.doc.textBetween(from, to, ' ').trim());
  const [kind, setKind] = useState<AuthorityKind>('case');
  return (
    <form className="menu link-form" data-testid="toa-mark-form" onSubmit={(e) => { e.preventDefault(); if (ed.chain().focus().markAuthority(kind, text).run()) close(); }}>
      {from === to && <p className="muted">{t('আগে লেখাটা সিলেক্ট করুন')}</p>}
      <label>{t('ধরন')}
        <select className="sel" data-testid="toa-mark-kind" value={kind} onChange={(e) => setKind(e.target.value as AuthorityKind)}>
          {(['case', 'statute', 'other'] as AuthorityKind[]).map((k) => <option key={k} value={k}>{t(KIND_TITLE[k][0])}</option>)}
        </select>
      </label>
      <label>{t('তালিকায় যেভাবে দেখাবে')}<input className="sel" data-testid="toa-mark-text" value={text} onChange={(e) => setText(e.target.value)} /></label>
      <div className="link-row">
        <button type="submit" className="btn small primary" data-testid="toa-mark-ok" disabled={from === to}>{t('মার্ক করুন')}</button>
        <button type="button" className="btn small" data-testid="toa-unmark" onClick={() => { ed.chain().focus().unmarkAuthority().run(); close(); }}>{t('চিহ্ন তুলুন')}</button>
      </div>
    </form>
  );
}
