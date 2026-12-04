/**
 * Comments (decisions.md 159): Insert → কমেন্ট adds one; the card beside the page shows the comments on the
 * text at the caret — reply, edit, done, delete; Review → কমেন্ট goes through them all.
 */
import { useEffect, useReducer, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { commentsAt, listComments, type CommentData } from '../editor';
import { formatDateTime, useT } from '../i18n';
import { load, save } from './prefs';
import { Popover } from './ui';

type Say = (m: string, v?: Record<string, string | number>) => void;
const keep = (e: React.PointerEvent) => e.preventDefault();

/** the name written on comments; asked once, kept with the app's settings */
export const commentAuthor = () => load<string>('commentAuthor', '');
const setCommentAuthor = (v: string) => save('commentAuthor', v.trim());

/** Insert → কমেন্ট: on the selection, or the word at the caret. */
export function NewComment({ ed, say }: { ed: Editor; say: Say }) {
  const { t } = useT();
  return (
    <Popover label={<span className="dz-lbl">💬 {t('কমেন্ট')}</span>} title={t('কমেন্ট: সিলেক্ট করা লেখায় (কিছু সিলেক্ট না থাকলে ক্যারেটের শব্দে) নোট')} testid="comment-add" className="tb wide">
      {(close) => <CommentForm onDone={close} onSave={(text, author) => {
        const ok = ed.chain().focus().addComment({ author, text, date: new Date().toISOString() }).run();
        if (!ok) say('কমেন্ট দিতে আগে লেখা সিলেক্ট করুন');
        return ok;
      }} />}
    </Popover>
  );
}

function CommentForm({ onSave, onDone, initial = '', ok = 'কমেন্ট দিন' }: { onSave: (text: string, author: string) => boolean; onDone: () => void; initial?: string; ok?: string }) {
  const { t } = useT();
  const [author, setAuthor] = useState(commentAuthor());
  const [text, setText] = useState(initial);
  return (
    <form className="menu link-form" data-testid="comment-form" onSubmit={(e) => {
      e.preventDefault();
      const v = text.trim();
      if (!v) return;
      if (author.trim()) setCommentAuthor(author);
      if (onSave(v, author.trim() || t('আমি'))) onDone();
    }}>
      {!commentAuthor() && <label>{t('আপনার নাম (একবারই চাইবে)')}<input className="sel" data-testid="comment-author" value={author} onChange={(e) => setAuthor(e.target.value)} /></label>}
      <label>{t('কমেন্ট')}<textarea className="sel cmt-text" data-testid="comment-text" rows={3} value={text} onChange={(e) => setText(e.target.value)} autoFocus /></label>
      <div className="link-row"><button type="submit" className="btn small primary" data-testid="comment-ok">{t(ok)}</button></div>
    </form>
  );
}

/** The card for the comments on the text at the caret. */
export function CommentCard({ ed, show }: { ed: Editor; show: boolean }) {
  const { t, lang } = useT();
  const [editing, setEditing] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  // follows the caret and every change
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { ed.on('transaction', tick); return () => { ed.off('transaction', tick); }; }, [ed]);
  if (!show) return null;
  const here = commentsAt(ed.state, ed.state.selection.from);
  if (!here.length) return null;
  const who = (s: string) => s || t('আমি');
  const when = (d: string) => (d ? formatDateTime(Date.parse(d), lang) : '');
  const run = (f: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => f(ed.chain()).run();
  return (
    <aside className="cmt-card" data-testid="comment-card" aria-label={t('কমেন্ট')} onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('input, textarea')) e.preventDefault(); }}>
      {here.map((c: CommentData) => (
        <section key={c.id} className={'cmt-one' + (c.resolved ? ' done' : '')} data-testid="comment-one">
          <header><b>{who(c.author)}</b><small>{when(c.date)}</small>{c.resolved && <span className="cmt-done">✓ {t('সমাধান')}</span>}</header>
          {editing === c.id ? (
            <CommentForm initial={c.text} ok="রাখুন" onDone={() => setEditing(null)} onSave={(text) => run((x) => x.updateComment(c.id, { text }))} />
          ) : <p data-testid="comment-body">{c.text}</p>}
          {c.replies.map((r, i) => (
            <div key={i} className="cmt-reply" data-testid="comment-reply"><b>{who(r.author)}</b> <small>{when(r.date)}</small><p>{r.text}</p></div>
          ))}
          {!c.resolved && (
            <form className="cmt-reply-form" onSubmit={(e) => {
              e.preventDefault();
              const v = reply.trim();
              if (!v) return;
              run((x) => x.updateComment(c.id, { replies: [...c.replies, { author: commentAuthor() || t('আমি'), date: new Date().toISOString(), text: v }] }));
              setReply('');
            }}>
              <input className="sel" data-testid="comment-reply-text" placeholder={t('উত্তর দিন…')} value={reply} onChange={(e) => setReply(e.target.value)} />
            </form>
          )}
          <div className="cmt-actions">
            <button type="button" className="tb" data-testid="comment-edit" title={t('এডিট')} aria-label={t('এডিট')} onPointerDown={keep} onClick={() => setEditing(c.id)}>✎</button>
            <button type="button" className="tb" data-testid="comment-resolve" title={c.resolved ? t('আবার খুলুন') : t('সমাধান হয়েছে')} aria-label={c.resolved ? t('আবার খুলুন') : t('সমাধান হয়েছে')}
              onPointerDown={keep} onClick={() => run((x) => x.updateComment(c.id, { resolved: !c.resolved }))}>{c.resolved ? '↺' : '✓'}</button>
            <button type="button" className="tb" data-testid="comment-delete" title={t('কমেন্ট মুছুন')} aria-label={t('কমেন্ট মুছুন')} onPointerDown={keep} onClick={() => run((x) => x.removeComment(c.id))}>🗑</button>
          </div>
        </section>
      ))}
    </aside>
  );
}

/** Review → কমেন্ট: go to the previous / next one, show or hide them, delete them all. */
export function ReviewComments({ ed, shown, setShown, say, btn }: { ed: Editor; shown: boolean; setShown: (v: boolean) => void; say: Say; btn: (label: React.ReactNode, title: string, on: boolean, run: () => void, id: string) => React.ReactNode }) {
  const { t } = useT();
  const all = listComments(ed.state.doc);
  const go = (dir: 1 | -1) => {
    if (!all.length) { say('কোনো কমেন্ট নেই'); return; }
    const at = ed.state.selection.from;
    const next = dir > 0 ? all.find((c) => c.from > at) ?? all[0] : [...all].reverse().find((c) => c.to < at) ?? all[all.length - 1];
    if (!shown) setShown(true);
    ed.chain().focus().setTextSelection(next.from + 1).scrollIntoView().run();
  };
  return (
    <>
      {btn('◀', t('আগের কমেন্ট'), false, () => go(-1), 'comment-prev')}
      <span className="pic-size" data-testid="comment-count">{t('{n}টা', { n: all.length })}</span>
      {btn('▶', t('পরের কমেন্ট'), false, () => go(1), 'comment-next')}
      {btn('💬', shown ? t('কমেন্ট লুকান') : t('কমেন্ট দেখান'), shown, () => setShown(!shown), 'comment-show')}
      <Popover label="🗑 ▾" title={t('সব কমেন্ট মুছুন')} testid="comment-clear" disabled={!all.length}>
        {(close) => (
          <div className="menu">
            <button type="button" data-testid="comment-clear-ok" onClick={() => { const c = ed.chain(); all.forEach((x) => c.removeComment(x.id)); c.run(); close(); say('সব কমেন্ট মুছে গেল'); }}>{t('{n}টা কমেন্টই মুছুন (লেখা থাকবে)', { n: all.length })}</button>
          </div>
        )}
      </Popover>
    </>
  );
}
