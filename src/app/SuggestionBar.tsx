import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { suggest, contextOf, type WordBank } from '../suggest';
import { textBeforeCaret } from '../editor';
import { useT } from '../i18n';
import { clipHistory, forgetClips, onClips } from './clip-history';

/**
 * Chips with word suggestions for the text before the caret. With `tools` (the on-screen keyboard is up),
 * ↶ ↷ sit at its left end, like the iPad's own shortcut bar (decisions.md 76).
 */
export function SuggestionBar({ editor, bank, version, tools = false }: { editor: Editor; bank: WordBank; version: number; tools?: boolean }) {
  const { t } = useT();
  const [words, setWords] = useState<string[]>([]);
  const [can, setCan] = useState({ undo: false, redo: false });
  useEffect(() => {
    const update = () => {
      setWords(editor.state.selection.empty ? suggest(bank, textBeforeCaret(editor.view)) : []);
      setCan({ undo: editor.can().undo(), redo: editor.can().redo() });
    };
    update();
    editor.on('selectionUpdate', update);
    editor.on('update', update);
    return () => {
      editor.off('selectionUpdate', update);
      editor.off('update', update);
    };
  }, [editor, bank, version]);

  const pick = (w: string) => {
    const { view } = editor;
    const from = view.state.selection.from;
    const prefix = contextOf(textBeforeCaret(view)).prefix;
    view.dispatch(view.state.tr.insertText(w + ' ', from - prefix.length, from).scrollIntoView());
  };

  // Empty: no strip of space is kept for nothing (CSS hides it), except while the on-screen keyboard is
  // up — there a row that came and went made the whole keyboard jump while typing.
  const toolEls = tools && (
    <span className="sug-tools">
      <button type="button" className="tool" tabIndex={-1} data-testid="kb-undo" disabled={!can.undo} aria-label={t('আগের অবস্থায় ফিরুন (Undo)')} title={t('আগের অবস্থায় ফিরুন (Undo)')}
        onPointerDown={(e) => { e.preventDefault(); editor.commands.undo(); }}>{UNDO_ICON}</button>
      <button type="button" className="tool" tabIndex={-1} data-testid="kb-redo" disabled={!can.redo} aria-label={t('আবার করুন (Redo)')} title={t('আবার করুন (Redo)')}
        onPointerDown={(e) => { e.preventDefault(); editor.commands.redo(); }}>{REDO_ICON}</button>
      <PasteKey editor={editor} />
    </span>
  );
  if (words.length === 0) return <div className="sug empty" data-testid="sug-empty" aria-hidden={!tools}>{toolEls}</div>;

  return (
    <div className="sug" aria-label={t('শব্দের পরামর্শ')} data-testid="suggestions">
      {toolEls}
      {words.map((w) => (
          <button key={w} type="button" className="chip" tabIndex={-1} onPointerDown={(e) => { e.preventDefault(); pick(w); }}>
            {w}
          </button>
        ))}
    </div>
  );
}

/** ↶ ↷ as small line icons in round buttons (decisions.md 97): the text arrows drew tall and narrow. */
const UNDO_ICON = (
  <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7.5 5 4 8.5 7.5 12" /><path d="M4.5 8.5h7a4.5 4.5 0 0 1 0 9H9" />
  </svg>
);
const REDO_ICON = (
  <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12.5 5 16 8.5 12.5 12" /><path d="M15.5 8.5h-7a4.5 4.5 0 0 0 0 9H11" />
  </svg>
);

/**
 * One paste key (decisions.md 101). A tap pastes what is on the clipboard (the iPhone may first ask with its own
 * "Paste" bubble); where the clipboard cannot be read, the newest copy made in ProNotes. Held down: the list of
 * the last copies made here (up to 20), newest first — scroll, tap one to put it in.
 */
function PasteKey({ editor }: { editor: Editor }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; bottom: number }>({ left: 8, bottom: 80 });
  const btn = useRef<HTMLButtonElement>(null);
  const [list, setList] = useState<string[]>(clipHistory);
  const timer = useRef(0);
  const held = useRef(false);
  useEffect(() => onClips(() => setList(clipHistory())), []);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.clip-list, [data-testid="kb-paste"]')) setOpen(false); };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [open]);
  const put = (text: string) => {
    // as a paste, so the usual paste rules (Bijoy text turned to Unicode and the rest) apply
    editor.view.pasteText(text);
    editor.commands.focus();
  };
  const pasteNow = async () => {
    let text = '';
    try { text = (await navigator.clipboard?.readText?.()) ?? ''; } catch { text = ''; }
    if (!text) text = clipHistory()[0] ?? '';
    if (text) put(text);
  };
  return (
    <span className="paste-key">
      <button ref={btn} type="button" className="tool" tabIndex={-1} data-testid="kb-paste" aria-label={t('পেস্ট (ধরে রাখলে আগের কপিগুলো)')} title={t('পেস্ট (ধরে রাখলে আগের কপিগুলো)')}
        onPointerDown={(e) => { e.preventDefault(); held.current = false; window.clearTimeout(timer.current); timer.current = window.setTimeout(() => { held.current = true; setList(clipHistory()); const r = btn.current?.getBoundingClientRect(); if (r) setAt({ left: Math.max(6, Math.min(r.left, window.innerWidth - 330)), bottom: window.innerHeight - r.top + 6 }); setOpen(true); }, 450); }}
        onPointerUp={() => { window.clearTimeout(timer.current); if (!held.current) void pasteNow(); }}
        onPointerCancel={() => window.clearTimeout(timer.current)}
        onContextMenu={(e) => e.preventDefault()}>{PASTE_ICON}</button>
      {open && (
        <div className="clip-list" role="menu" data-testid="clip-list" style={{ left: at.left, bottom: at.bottom }} onPointerDown={(e) => e.preventDefault()}>
          {list.length === 0 && <p className="muted">{t('এখনো কিছু কপি করা হয়নি')}</p>}
          {list.map((c, i) => (
            <button key={i} type="button" role="menuitem" tabIndex={-1} data-testid={'clip-' + i} title={c} onClick={() => { put(c); setOpen(false); }}>{c}</button>
          ))}
          {list.length > 0 && <button type="button" className="clip-clear" tabIndex={-1} data-testid="clip-clear" onClick={() => { forgetClips(); setOpen(false); }}>{t('তালিকা মুছুন')}</button>}
        </div>
      )}
    </span>
  );
}
const PASTE_ICON = (
  <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="4" width="12" height="13.5" rx="2" /><path d="M7.5 4V3a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1" /><path d="M7.5 9.5h5M7.5 12.5h5" />
  </svg>
);
