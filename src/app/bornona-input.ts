/**
 * Bornona typing in plain <input>/<textarea> boxes (draft title, find and replace, …), with the same
 * engine as the editor. The on-screen keyboard types into the box that has focus.
 */
import { resolveKey, resolveTypedChar, planType, fixNukta, isToggleKey } from '../bornona-engine';
import { rulesKeyFromEvent, rulesKeyForChar, typeRulesKeyBox, type BornonaConfig } from '../editor';

type Box = HTMLInputElement | HTMLTextAreaElement;
let active: Box | null = null;
/** The box the on-screen keyboard should type into (null = the editor). */
export const activeBornonaBox = (): Box | null => (active && document.activeElement === active ? active : null);

/**
 * One keyboard everywhere (owner's note 9): while the ProNotes keyboard is the chosen one, every Bangla box keeps the
 * device's own keyboard closed (inputmode="none"), the same rule as the page, so renaming a draft or searching never
 * opens a second keyboard. With the device keyboard chosen, the boxes get their own input mode back.
 */
let ownKeyboard = false;
const boxes = new Set<Box>();
function applyMode(el: Box) {
  if (el.dataset.pnInputmode === undefined) el.dataset.pnInputmode = el.getAttribute('inputmode') ?? '';
  const own = el.dataset.pnInputmode;
  if (ownKeyboard) el.setAttribute('inputmode', 'none');
  else if (own) el.setAttribute('inputmode', own);
  else el.removeAttribute('inputmode');
}
/** The ProNotes keyboard is (true) or is not (false) the keyboard in use now. */
export function setOwnKeyboard(on: boolean) {
  ownKeyboard = on;
  for (const b of boxes) applyMode(b);
}
export const ownKeyboardOn = () => ownKeyboard;

function setValue(el: Box, value: string, caret: number) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
  el.setSelectionRange(caret, caret);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/** The rules keyboard to type with in a box now, if any. */
const rulesOn = (cfg: BornonaConfig) => (cfg.rules && cfg.bangla && !cfg.suspended ? cfg.rules : null);

/** One key of a rules keyboard into the box (on-screen keyboard). Returns false if nothing was typed. */
export function typeKeyIntoBox(el: Box, key: { code: string; shift: boolean; alt: boolean }, cfg: BornonaConfig): boolean {
  const kb = rulesOn(cfg);
  return kb ? typeRulesKeyBox(el, kb, key, setValue) : false;
}

/** Type `out` into the box at its caret (vowel forming and reph like the editor). */
export function typeIntoBox(el: Box, out: string, cfg: BornonaConfig) {
  const s = el.selectionStart ?? el.value.length;
  const e = el.selectionEnd ?? s;
  const edit = planType(el.value.slice(0, s), s === e, out, cfg);
  const start = s === e ? s - edit.deleteBefore : s;
  setValue(el, el.value.slice(0, start) + edit.text + el.value.slice(e), start + edit.text.length);
}

export function backspaceBox(el: Box) {
  const s = el.selectionStart ?? 0;
  const e = el.selectionEnd ?? s;
  if (s !== e) return setValue(el, el.value.slice(0, s) + el.value.slice(e), s);
  if (s === 0) return;
  const cp = el.value.codePointAt(s - 1) ?? 0;
  const n = cp >= 0xdc00 && cp <= 0xdfff ? 2 : 1;
  setValue(el, el.value.slice(0, s - n) + el.value.slice(s), s - n);
}

/** Attach the engine to a box. Returns a clean-up function. */
export function attachBornona(el: Box, getConfig: () => BornonaConfig, onToggleLanguage: () => void): () => void {
  const key = (ev: KeyboardEvent) => {
    const cfg = getConfig();
    const kb = rulesOn(cfg);
    if (kb) {
      const ki = { code: ev.code, key: ev.key, shiftKey: ev.shiftKey, altKey: ev.altKey, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, altGraph: ev.getModifierState?.('AltGraph'), isComposing: ev.isComposing };
      if (isToggleKey(ki, cfg.toggleKey)) {
        ev.preventDefault();
        return onToggleLanguage();
      }
      const k = rulesKeyFromEvent(ki);
      if (k && k.code !== 'Space' && (typeRulesKeyBox(el, kb, k, setValue) || k.alt)) ev.preventDefault();
      return;
    }
    const a = resolveKey(
      { code: ev.code, key: ev.key, shiftKey: ev.shiftKey, altKey: ev.altKey, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, altGraph: ev.getModifierState?.('AltGraph'), isComposing: ev.isComposing },
      { bangla: cfg.bangla, map: cfg.map, suspended: cfg.suspended, toggleKey: cfg.toggleKey },
    );
    if (!a) return;
    ev.preventDefault();
    if (a.kind === 'toggle-language') return onToggleLanguage();
    if (a.kind === 'type') typeIntoBox(el, a.text, cfg);
  };
  const before = (ev: InputEvent) => {
    if (ev.inputType !== 'insertText' || !ev.data) return;
    const cfg = getConfig();
    const kb = rulesOn(cfg);
    if (kb) {
      const k = ev.data.length === 1 ? rulesKeyForChar(ev.data) : null;
      if (k && k.code !== 'Space' && typeRulesKeyBox(el, kb, k, setValue)) ev.preventDefault();
      return;
    }
    const r = resolveTypedChar(ev.data, { bangla: cfg.bangla, map: cfg.map, suspended: cfg.suspended });
    if (!r) return;
    ev.preventDefault();
    typeIntoBox(el, r, cfg);
  };
  const paste = (ev: ClipboardEvent) => {
    const t = ev.clipboardData?.getData('text/plain');
    if (!t || fixNukta(t) === t) return;
    ev.preventDefault();
    const s = el.selectionStart ?? el.value.length;
    const e = el.selectionEnd ?? s;
    const v = fixNukta(t);
    setValue(el, el.value.slice(0, s) + v + el.value.slice(e), s + v.length);
  };
  const focus = () => (active = el);
  const blur = () => {
    if (active === el) active = null;
  };
  const h = el as HTMLElement;
  h.addEventListener('keydown', key);
  h.addEventListener('beforeinput', before);
  h.addEventListener('paste', paste);
  h.addEventListener('focus', focus);
  h.addEventListener('blur', blur);
  boxes.add(el);
  applyMode(el);
  return () => {
    boxes.delete(el);
    h.removeEventListener('keydown', key);
    h.removeEventListener('beforeinput', before);
    h.removeEventListener('paste', paste);
    h.removeEventListener('focus', focus);
    h.removeEventListener('blur', blur);
    blur();
  };
}
