/**
 * The rest of the View tab (decisions.md 170): the Navigation pane (headings and a search through the draft) and
 * Focus / Read mode.
 */
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/core';
import { tocLevelOf } from '../editor';
import { useT } from '../i18n';
import { load, save } from './prefs';

type Btn = (label: React.ReactNode, title: string, on: boolean, run: () => void, id: string) => React.ReactNode;
type Group = (label: string, children: React.ReactNode, id?: string) => React.ReactNode;
export type FocusMode = '' | 'focus' | 'read';

/** The headings of the draft for the pane: Word's headings, the "শিরোনাম" style, and the big title. */
export function navHeadings(ed: Editor): { pos: number; level: number; text: string }[] {
  const out: { pos: number; level: number; text: string }[] = [];
  ed.state.doc.forEach((n, pos) => {
    const level = n.type.name === 'paragraph' && n.attrs.pstyle === 'title' ? 1 : tocLevelOf(n.type.name, n.attrs, 6);
    const text = n.textContent.trim();
    if (level && text) out.push({ pos, level, text });
  });
  return out;
}

/** Places a piece of text is found, with a little of the text around each. */
export function navFind(ed: Editor, q: string, max = 200): { from: number; to: number; before: string; hit: string; after: string }[] {
  const out: { from: number; to: number; before: string; hit: string; after: string }[] = [];
  const needle = q.trim().toLowerCase();
  if (!needle) return out;
  ed.state.doc.descendants((n, pos) => {
    if (out.length >= max || !n.isTextblock) return out.length < max;
    const text = n.textContent;
    const low = text.toLowerCase();
    let i = low.indexOf(needle);
    while (i >= 0 && out.length < max) {
      // text offset to document position (the text block's inline content, leaves count one)
      let off = 0, from = -1;
      n.forEach((c, cpos) => {
        if (from >= 0) return;
        const len = c.isText ? c.text!.length : c.textContent.length;
        if (i < off + len) from = pos + 1 + cpos + (c.isText ? i - off : 0);
        off += len;
      });
      if (from >= 0) out.push({ from, to: from + needle.length, before: text.slice(Math.max(0, i - 24), i), hit: text.slice(i, i + needle.length), after: text.slice(i + needle.length, i + needle.length + 24) });
      i = low.indexOf(needle, i + needle.length);
    }
    return false;
  });
  return out;
}

export function useViewState() {
  const [nav, setNav0] = useState<boolean>(() => load('device.navPane', false));
  const setNav = (v: boolean) => { setNav0(v); save('device.navPane', v); };
  const [focus, setFocus] = useState<FocusMode>('');
  return { nav, setNav, focus, setFocus };
}

export function ViewExtras({ btn, group, vs }: { btn: Btn; group: Group; vs: ReturnType<typeof useViewState> }) {
  const { t } = useT();
  return (
    <>
      {group(t('দেখান'), btn(<span className="dz-lbl">☰ {t('নেভিগেশন')}</span>, t('নেভিগেশন প্যান: শিরোনামগুলোর তালিকা, চাপলে সেখানে যায়; ওপরে খুঁজলে যেখানে যেখানে আছে'), vs.nav, () => vs.setNav(!vs.nav), 'nav-pane'), 'g-show')}
      {group(t('মনোযোগ'), (
        <>
          {btn(<span className="dz-lbl">⛶ {t('ফোকাস')}</span>, t('ফোকাস: শুধু পাতা আর লেখা, বাকি সব লুকানো (Esc চাপলে ফেরে)'), vs.focus === 'focus', () => vs.setFocus(vs.focus === 'focus' ? '' : 'focus'), 'focus-mode')}
          {btn(<span className="dz-lbl">📖 {t('রিড মোড')}</span>, t('রিড মোড: শুধু পড়া — লেখা বদলায় না, বাকি সব লুকানো (Esc চাপলে ফেরে)'), vs.focus === 'read', () => vs.setFocus(vs.focus === 'read' ? '' : 'read'), 'read-mode')}
        </>
      ), 'g-focus')}
    </>
  );
}

/** The pane and the Focus layer: drawn whatever tab is showing. */
export function ViewLayers({ ed, vs }: { ed: Editor; vs: ReturnType<typeof useViewState> }) {
  return (
    <>
      {vs.nav && <NavPane ed={ed} close={() => vs.setNav(false)} />}
      <FocusLayer ed={ed} mode={vs.focus} exit={() => vs.setFocus('')} />
    </>
  );
}

function NavPane({ ed, close }: { ed: Editor; close: () => void }) {
  const { t } = useT();
  const [tick, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { ed.on('update', bump); return () => { ed.off('update', bump); }; }, [ed]);
  const [q, setQ] = useState('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const heads = useMemo(() => navHeadings(ed), [ed, tick]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const found = useMemo(() => navFind(ed, q), [ed, q, tick]);
  const go = (from: number, to = from) => ed.chain().focus().setTextSelection({ from, to }).scrollIntoView().run();
  return createPortal(
    <aside className="nav-pane glass" data-testid="nav-pane-panel" aria-label={t('নেভিগেশন')}>
      <header>
        <b>{t('নেভিগেশন')}</b>
        <button type="button" className="tb" aria-label={t('বন্ধ')} title={t('বন্ধ')} onClick={close}>✕</button>
      </header>
      <input className="sel" type="search" data-testid="nav-search" placeholder={t('ড্রাফটে খুঁজুন')} value={q} onChange={(e) => setQ(e.target.value)} />
      {q.trim() ? (
        <div className="nav-list">
          <small className="muted" data-testid="nav-count">{t('{n}টা পাওয়া গেছে', { n: found.length })}</small>
          {found.map((f, i) => (
            <button key={i} type="button" className="nav-hit" data-testid="nav-hit" onPointerDown={(e) => e.preventDefault()} onClick={() => go(f.from, f.to)}>
              …{f.before}<mark>{f.hit}</mark>{f.after}…
            </button>
          ))}
        </div>
      ) : (
        <div className="nav-list">
          {heads.length ? heads.map((h) => (
            <button key={h.pos} type="button" className={'nav-head l' + h.level} data-testid="nav-heading" onPointerDown={(e) => e.preventDefault()} onClick={() => go(h.pos + 1)}>{h.text}</button>
          )) : <p className="muted">{t('কোনো শিরোনাম নেই — হোমের স্টাইল থেকে "শিরোনাম" দিলে এখানে আসবে')}</p>}
        </div>
      )}
    </aside>,
    document.body,
  );
}

function FocusLayer({ ed, mode, exit }: { ed: Editor; mode: FocusMode; exit: () => void }) {
  const { t } = useT();
  const exitRef = useRef(exit);
  exitRef.current = exit;
  useEffect(() => {
    const exit = () => exitRef.current();
    const b = document.body;
    b.classList.toggle('focus-mode', !!mode);
    b.classList.toggle('read-mode', mode === 'read');
    // Workspace keeps the editor read-only while this class is on (with Restrict Editing)
    if (!ed.isDestroyed) ed.view.dispatch(ed.state.tr.setMeta('readMode', mode === 'read'));
    if (mode && document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => undefined);
    if (!mode && document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    if (!mode) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') exit(); };
    // leaving full screen with the device's own gesture leaves Focus too
    const fs = () => { if (!document.fullscreenElement) exit(); };
    window.addEventListener('keydown', key);
    document.addEventListener('fullscreenchange', fs);
    return () => { window.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', fs); };
  }, [mode, ed]);
  useEffect(() => () => { document.body.classList.remove('focus-mode', 'read-mode'); }, []);
  if (!mode) return null;
  return createPortal(
    <button type="button" className="focus-exit glass" data-testid="focus-exit" onClick={exit}>✕ {t(mode === 'read' ? 'রিড মোড শেষ' : 'ফোকাস শেষ')}</button>,
    document.body,
  );
}
