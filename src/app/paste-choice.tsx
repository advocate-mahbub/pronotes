/**
 * Paste options (decisions.md 178), as Word's: a paste goes in as ProNotes guesses (Bijoy text read as Unicode, an
 * ANSI draft's Bangla as Bijoy, everything else as it is), and a small "📋 ▾" beside it changes it to one of three:
 * as it is (English / the original), Bangla Unicode, or Bijoy (SutonnyMJ). In Settings the owner may have ProNotes
 * ask before every paste instead. Home → 📋 ▾ pastes in a chosen form straight away.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/core';
import type { EditorView } from '@tiptap/pm/view';
import { bijoyFromHtml, looksBijoy, PASTE_MSG_HTML, PASTE_MSG_TEXT, toUnicode } from '../bijoy';
import { insertPlainText, toBijoyIn, withoutAnsiGuard } from '../editor';
import { useT } from '../i18n';
import { load, save } from './prefs';

export type PasteFormat = 'keep' | 'unicode' | 'bijoy';
export type PasteMode = 'after' | 'ask';
export const PASTE_LABEL: Record<PasteFormat, string> = { keep: 'যেমন আছে (ইংরেজি / আসল)', unicode: 'বাংলা ইউনিকোড', bijoy: 'বিজয় (SutonnyMJ)' };
export const PASTE_HINT: Record<PasteFormat, string> = {
  keep: 'কপি করা লেখা হুবহু, ফরম্যাটসহ',
  unicode: 'বিজয়ে টাইপ করা লেখা ইউনিকোডে বদলে',
  bijoy: 'বাংলা বিজয়ে বদলে, SutonnyMJ ফন্টে',
};
export const loadPasteMode = (): PasteMode => (load<string>('pasteMode', 'after') === 'ask' ? 'ask' : 'after');
export const savePasteMode = (m: PasteMode) => save('pasteMode', m);

interface Cfg { autoBijoy: () => boolean; ansi: () => { on: boolean; bijoyFont: string; englishFont: string }; say?: (m: string) => void }
let cfg: Cfg | null = null;
/** Workspace says where the settings are. */
export function setPasteConfig(c: Cfg) { cfg = c; }

// ---------- what is showing: the chip after a paste, or the question before one ----------
interface Shown { kind: 'chip' | 'ask'; view: EditorView; text: string; html: string; from: number; to: number; fmt: PasteFormat | null; x: number; y: number }
let shown: Shown | null = null;
const subs = new Set<() => void>();
const set = (s: Shown | null) => { shown = s; subs.forEach((f) => f()); };
const useShown = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => shown);
let applying = false;

/** The Unicode of the clipboard: Bijoy (by font in its HTML, or by its letters) read as Unicode. */
function unicodeOf(text: string, html: string): string {
  return bijoyFromHtml(html) ?? (looksBijoy(text) ? toUnicode(text) : text);
}

/** What a paste becomes when nobody chooses. */
export function guessPaste(text: string, html: string): PasteFormat {
  const c = cfg;
  if (c?.ansi().on && /[ঀ-৿]/.test(unicodeOf(text, html))) return 'bijoy';
  if (c?.autoBijoy() && (bijoyFromHtml(html) !== null || looksBijoy(text))) return 'unicode';
  return 'keep';
}

const spot = (view: EditorView, pos: number) => {
  try { const r = view.coordsAtPos(Math.min(pos, view.state.doc.content.size)); return { x: r.left, y: r.bottom }; } catch { return { x: 40, y: 120 }; }
};

/** Put the clipboard in, in this form, at the selection (or over [from, to] when changing an earlier paste). */
export function pasteAs(view: EditorView, fmt: PasteFormat, text: string, html: string, replace?: { from: number; to: number }) {
  applying = true;
  try {
    if (replace) view.dispatch(view.state.tr.delete(replace.from, replace.to).setMeta('addToHistory', true));
    else if (!view.state.selection.empty) view.dispatch(view.state.tr.deleteSelection());
    const from = view.state.selection.from;
    if (fmt === 'keep') {
      // the editor's own paste (formatting kept), and an ANSI draft leaves it as it is
      withoutAnsiGuard(() => { bypass = true; try { if (html) view.pasteHTML(html); else view.pasteText(text); } finally { bypass = false; } });
    } else {
      const u = unicodeOf(text, html);
      // the letters' own font is chosen below, not taken over from the text before (a Bijoy font on Unicode, or back)
      const $at = view.state.selection.$from;
      const ts = view.state.schema.marks.textStyle;
      const keep = [...(view.state.storedMarks ?? $at.marks())].map((m: import('@tiptap/pm/model').Mark) => (m.type === ts && m.attrs.fontFamily ? ts.create({ ...m.attrs, fontFamily: null }) : m));
      view.dispatch(view.state.tr.setStoredMarks(keep));
      withoutAnsiGuard(() => insertPlainText(view, u));
      if (fmt === 'bijoy') {
        const a = cfg?.ansi() ?? { bijoyFont: 'SutonnyMJ', englishFont: 'Times New Roman' };
        const tr = view.state.tr;
        toBijoyIn(tr, view.state, { bijoyFont: a.bijoyFont, englishFont: a.englishFont }, { from, to: view.state.selection.from });
        if (tr.docChanged) view.dispatch(tr);
      }
    }
    const to = view.state.selection.from;
    const p = spot(view, to);
    set({ kind: 'chip', view, text, html, from, to, fmt, ...p });
  } finally { applying = false; }
}

/** The editor's own paste goes through ProNotes' paste rules only once */
let bypass = false;

/** A paste in the editor (⌘V, the keyboard's Paste, Home → 📋): handled here. Returns false to let the editor do it. */
export function onEditorPaste(view: EditorView, text: string, html: string): boolean {
  if (bypass || (!text && !html)) return false;
  if (loadPasteMode() === 'ask') {
    const p = spot(view, view.state.selection.from);
    set({ kind: 'ask', view, text, html, from: view.state.selection.from, to: view.state.selection.to, fmt: null, ...p });
    return true;
  }
  const g = guessPaste(text, html);
  pasteAs(view, g, text, html);
  if (g === 'unicode') cfg?.say?.(bijoyFromHtml(html) !== null ? PASTE_MSG_HTML : PASTE_MSG_TEXT);
  return true;
}

/** Home → 📋 ▾ → a form: read the clipboard and paste it so. */
export async function pasteClipboardAs(ed: Editor, fmt: PasteFormat): Promise<'ok' | 'empty' | 'blocked'> {
  const cb = navigator.clipboard;
  if (!cb) return 'blocked';
  let text = '', html = '';
  try {
    if (fmt === 'keep' && typeof cb.read === 'function') {
      for (const item of await cb.read()) {
        if (!html && item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
        if (!text && item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
      }
    } else text = await cb.readText();
  } catch { return 'blocked'; }
  if (!text && !html) return 'empty';
  ed.commands.focus();
  pasteAs(ed.view, fmt, text, html);
  return 'ok';
}

/** The chip after a paste and the question before one (Workspace draws it). */
export function PasteChoice({ ed }: { ed: Editor }) {
  const { t } = useT();
  const s = useShown();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // the chip goes once the owner types on, or the paste is undone
    const tx = ({ transaction }: { transaction: { docChanged: boolean } }) => { if (transaction.docChanged && !applying && shown?.kind === 'chip') { set(null); setOpen(false); } };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && shown) { if (shown.kind === 'ask') shown.view.focus(); set(null); setOpen(false); } };
    ed.on('transaction', tx);
    window.addEventListener('keydown', key);
    return () => { ed.off('transaction', tx); window.removeEventListener('keydown', key); };
  }, [ed]);
  useEffect(() => { if (!s) setOpen(false); }, [s]);
  if (!s || s.view !== ed.view) return null;
  const FORMATS: PasteFormat[] = ['keep', 'unicode', 'bijoy'];
  const choose = (f: PasteFormat) => {
    if (s.kind === 'ask') {
      // over the selection the paste was meant for
      s.view.focus();
      pasteAs(s.view, f, s.text, s.html, s.to > s.from ? { from: s.from, to: s.to } : undefined);
    } else if (f !== s.fmt) pasteAs(s.view, f, s.text, s.html, { from: s.from, to: s.to });
    setOpen(false);
  };
  const left = Math.max(8, Math.min(s.x, window.innerWidth - 300));
  const top = Math.min(s.y + 6, window.innerHeight - (s.kind === 'ask' || open ? 200 : 50));
  const list = (
    <div className="menu paste-opts" role="menu" data-testid="paste-opts">
      {s.kind === 'ask' && <b className="toa-kind">{t('কোনভাবে পেস্ট করবেন?')}</b>}
      {FORMATS.map((f) => (
        <button key={f} type="button" role="menuitemradio" aria-checked={s.fmt === f} className={s.fmt === f ? 'on' : ''} data-testid={'paste-as-' + f}
          onPointerDown={(e) => e.preventDefault()} onClick={() => choose(f)}>
          {s.fmt === f ? '✓ ' : ''}{t(PASTE_LABEL[f])}<small>{t(PASTE_HINT[f])}</small>
        </button>
      ))}
      {s.kind === 'ask' && <button type="button" data-testid="paste-cancel" onPointerDown={(e) => e.preventDefault()} onClick={() => { set(null); s.view.focus(); }}>{t('পেস্ট করবেন না')}</button>}
    </div>
  );
  return createPortal(
    <div className="paste-choice" style={{ left, top }} data-testid="paste-choice">
      {s.kind === 'chip' && (
        <button type="button" className="paste-chip glass" data-testid="paste-chip" aria-expanded={open} title={t('পেস্ট অপশন: যেমন আছে, বাংলা ইউনিকোড, বা বিজয়')}
          onPointerDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)}>📋 ▾</button>
      )}
      {(s.kind === 'ask' || open) && list}
    </div>,
    document.body,
  );
}

/** Settings → which paste options: the chip after a paste (Word's way), or a question before every paste. */
export function PasteModeSetting() {
  const { t } = useT();
  const [m, setM] = useState<PasteMode>(loadPasteMode);
  return (
    <label className="srow"><span>{t('পেস্ট অপশন')}</span>
      <select data-testid="paste-mode" value={m} onChange={(e) => { const v = e.target.value as PasteMode; setM(v); savePasteMode(v); }}>
        <option value="after">{t('পেস্টের পরে 📋 ▾ বাটন (Word-এর মতো)')}</option>
        <option value="ask">{t('প্রতিবার পেস্টের আগে জিজ্ঞেস করো')}</option>
      </select>
    </label>
  );
}
