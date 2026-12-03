/**
 * Home → Clipboard (decisions.md 153): Cut, Copy, Paste and Paste text only from the ribbon.
 * Copy goes through the editor's own copy event, so Bijoy (ANSI) output and the paste key's history
 * work as with ⌘C. Paste reads the clipboard (iPad Safari first shows its own “Paste” bubble) and hands
 * it to the editor as a paste event, so the same paste rules (Bijoy text turned to Unicode, nukta
 * fixes) run as with ⌘V. Nothing is written into the document outside an editor transaction.
 */
import type { Editor } from '@tiptap/core';

/** ⌘C through the browser, so the editor's copy handler fills the clipboard. */
export function copySelection(ed: Editor): boolean {
  if (ed.state.selection.empty) return false;
  ed.commands.focus();
  try { return document.execCommand('copy'); } catch { return false; }
}

/** Copy, then delete the selection in one editor transaction. */
export function cutSelection(ed: Editor): boolean {
  if (!copySelection(ed)) return false;
  return ed.chain().focus().deleteSelection().run();
}

function asPaste(ed: Editor, text: string, html: string): void {
  let ev: ClipboardEvent | null = null;
  try {
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    if (html) dt.setData('text/html', html);
    ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
  } catch { ev = null; }
  if (ev?.clipboardData) {
    ed.view.dom.dispatchEvent(ev);
    return;
  }
  // a browser without DataTransfer(): the editor's paste path without the event
  if (html) ed.view.pasteHTML(html);
  else ed.view.pasteText(text);
}

/** Paste what is on the clipboard; plain = the text only, without its formatting. */
export async function pasteClipboard(ed: Editor, plain: boolean): Promise<'ok' | 'empty' | 'blocked'> {
  const cb = navigator.clipboard;
  if (!cb) return 'blocked';
  let text = '', html = '';
  try {
    if (!plain && typeof cb.read === 'function') {
      for (const item of await cb.read()) {
        if (!html && item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
        if (!text && item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
      }
    } else text = await cb.readText();
  } catch {
    return 'blocked';
  }
  if (!text && !html) return 'empty';
  ed.commands.focus();
  asPaste(ed, text, plain ? '' : html);
  return 'ok';
}
