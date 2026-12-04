/**
 * Insert → Links → বুকমার্ক and ক্রস-রেফারেন্স (decisions.md 159).
 */
import { useState } from 'react';
import type { Editor } from '@tiptap/core';
import { listBookmarks, type XrefKind } from '../editor';
import { useT } from '../i18n';
import { Popover } from './ui';

type Say = (m: string, v?: Record<string, string | number>) => void;

/** a name for the selection: its first few words */
const suggest = (ed: Editor) => {
  const { from, to } = ed.state.selection;
  const text = from === to ? '' : ed.state.doc.textBetween(from, to, ' ');
  return text.trim().split(/\s+/).slice(0, 3).join(' ').slice(0, 30);
};

export function BookmarkMenu({ ed, say }: { ed: Editor; say: Say }) {
  const { t } = useT();
  return (
    <Popover label={<span className="dz-lbl">🔖 {t('বুকমার্ক')}</span>} title={t('বুকমার্ক: সিলেক্ট করা লেখার একটা নাম, পরে সেখানে যেতে বা রেফার করতে')} testid="bookmark" className="tb wide">
      {(close) => <BookmarkForm ed={ed} say={say} close={close} />}
    </Popover>
  );
}

function BookmarkForm({ ed, say, close }: { ed: Editor; say: Say; close: () => void }) {
  const { t } = useT();
  const [name, setName] = useState(() => suggest(ed));
  const all = listBookmarks(ed.state.doc);
  const [, bump] = useState(0);
  return (
    <div className="menu link-form" data-testid="bookmark-form">
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        if (ed.chain().focus().addBookmark(name).run()) { say('বুকমার্ক রাখা হলো: {n}', { n: name.trim() }); close(); }
        else say('বুকমার্ক দিতে আগে লেখা সিলেক্ট করুন');
      }}>
        <label>{t('নাম')}<input className="sel" data-testid="bookmark-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
        <div className="link-row"><button type="submit" className="btn small primary" data-testid="bookmark-ok">{t('যোগ করুন')}</button></div>
      </form>
      {all.length > 0 && (
        <ul className="bkm-list" data-testid="bookmark-list">
          {all.map((b) => (
            <li key={b.name}>
              <button type="button" className="bkm-go" data-testid="bookmark-go" title={b.text} onClick={() => { ed.chain().focus().goToBookmark(b.name).run(); close(); }}>
                <b>{b.name}</b> <small>{b.text.slice(0, 40)}</small>
              </button>
              <button type="button" className="tb" data-testid="bookmark-delete" title={t('বুকমার্ক মুছুন')} aria-label={t('বুকমার্ক মুছুন')} onClick={() => { ed.commands.removeBookmark(b.name); bump((n) => n + 1); }}>🗑</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const KINDS: [XrefKind, string][] = [['text', 'বুকমার্কের লেখা'], ['page', 'পাতা নম্বর'], ['para', 'অনুচ্ছেদ নম্বর']];

export function XrefMenu({ ed, say }: { ed: Editor; say: Say }) {
  const { t } = useT();
  return (
    <Popover label={<span className="dz-lbl">↪ {t('ক্রস-রেফারেন্স')}</span>} title={t('ক্রস-রেফারেন্স: বুকমার্কের লেখা, পাতা বা অনুচ্ছেদ নম্বর, সব সময় হালনাগাদ (ডাবল-ক্লিকে সেখানে যায়)')} testid="xref" className="tb wide">
      {(close) => <XrefForm ed={ed} say={say} close={close} />}
    </Popover>
  );
}

function XrefForm({ ed, say, close }: { ed: Editor; say: Say; close: () => void }) {
  const { t } = useT();
  const all = listBookmarks(ed.state.doc);
  const [target, setTarget] = useState(all[0]?.name ?? '');
  const [kind, setKind] = useState<XrefKind>('para');
  if (!all.length) return <div className="menu link-form" data-testid="xref-form"><p>{t('আগে ইনসার্ট → বুকমার্ক দিয়ে কোনো লেখার নাম দিন')}</p></div>;
  return (
    <form className="menu link-form" data-testid="xref-form" onSubmit={(e) => {
      e.preventDefault();
      if (ed.chain().focus().insertXref(target, kind).run()) close();
      else say('বুকমার্কটা পাওয়া গেল না');
    }}>
      <label>{t('বুকমার্ক')}
        <select className="sel" data-testid="xref-target" value={target} onChange={(e) => setTarget(e.target.value)}>
          {all.map((b) => <option key={b.name} value={b.name}>{b.name} — {b.text.slice(0, 30)}</option>)}
        </select>
      </label>
      <label>{t('দেখাবে')}
        <select className="sel" data-testid="xref-kind" value={kind} onChange={(e) => setKind(e.target.value as XrefKind)}>
          {KINDS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
        </select>
      </label>
      <div className="link-row"><button type="submit" className="btn small primary" data-testid="xref-ok">{t('ইনসার্ট')}</button></div>
    </form>
  );
}
