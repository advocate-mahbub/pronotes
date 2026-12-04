/**
 * Insert → হেডার / ফুটার: the editing panel (decisions.md 175). It stays beside the page, so every change shows on the
 * paper at once. Two small editors (header, footer) with the same typing as the draft (Bornona, ANSI); fields, a
 * three-part line, a logo; a different first page, different even pages; lines; distances from the edge; and the
 * chamber's details the letterhead uses.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { Editor, JSONContent } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { editorExtensions, FIELD_LABEL, FOOTER_TEMPLATES, HEADER_TEMPLATES, HF_FOOTER_DIST, HF_HEADER_DIST, hfTemplate, TEMPLATE_LABEL, type HeaderFooter, type HfFieldKind, type HfTemplate } from '../editor';
import type { BornonaOptions } from '../editor/bornona-extension';
import type { PageSetup } from '../docx-export/page';
import { num, useT } from '../i18n';
import { loadMyCard, saveMyCard, type MyCard } from './SendBar';
import { Popover } from './ui';

type Part = 'header' | 'footer';
type Variant = 'all' | 'first' | 'even';
type Say = (m: string, v?: Record<string, string>) => void;
const KEY: Record<Variant, Record<Part, keyof HeaderFooter>> = {
  all: { header: 'header', footer: 'footer' },
  first: { header: 'firstHeader', footer: 'firstFooter' },
  even: { header: 'evenHeader', footer: 'evenFooter' },
};
export const EMPTY_HF: HeaderFooter = { header: null, footer: null, diffFirst: false, diffOddEven: false, headerDist: HF_HEADER_DIST, footerDist: HF_FOOTER_DIST, headerLine: false, footerLine: false };

// ---------- the on-screen keyboard types into the header/footer editor while it has the focus ----------
let activeEd: Editor | null = null;
const subs = new Set<() => void>();
const setActive = (e: Editor | null) => { if (activeEd !== e) { activeEd = e; subs.forEach((f) => f()); } };
/** The header/footer editor with the focus, if any (Workspace gives it to the on-screen keyboard). */
export function useHfEditor(): Editor | null {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => activeEd);
}

export function letterhead(): import('../editor').Letterhead {
  const c = loadMyCard();
  return { name: c.name, company: c.company, phone: c.phone, email: c.email, address: c.address ?? '', logo: c.logo ?? null };
}

/** A logo picture made small enough to keep (240 px wide at most). */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = Math.min(240, img.naturalWidth), h = Math.round((img.naturalHeight / img.naturalWidth) * w);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

function MiniEditor({ base, value, onChange, testid, label, onFocusEd }: { base: BornonaOptions; value: JSONContent | null | undefined; onChange: (j: JSONContent) => void; testid: string; label: string; onFocusEd: (e: Editor) => void }) {
  const exts = useMemo(() => editorExtensions(base), [base]);
  const cb = useRef(onChange);
  cb.current = onChange;
  const ed = useEditor({
    extensions: exts,
    content: value ?? { type: 'doc', content: [{ type: 'paragraph' }] },
    editorProps: { attributes: { class: 'hf-ed', 'data-testid': testid, 'aria-label': label, lang: 'bn' } },
    onUpdate: ({ editor }: { editor: Editor }) => cb.current(editor.getJSON()),
    onFocus: ({ editor }: { editor: Editor }) => { setActive(editor); onFocusEd(editor); },
  });
  useEffect(() => () => { if (activeEd === (ed as unknown as Editor)) setActive(null); }, [ed]);
  return <EditorContent editor={ed} />;
}

export function HeaderFooterPanel({ main, pg, setPg, start, close, say }: { main: Editor; pg: PageSetup; setPg: (patch: Partial<PageSetup>) => void; start: Part; close: () => void; say: Say }) {
  const { t, lang } = useT();
  const base = useMemo(() => {
    const b = main.extensionManager.extensions.find((e) => e.name === 'bornona')?.options as BornonaOptions;
    return b;
  }, [main]);
  const [variant, setVariant] = useState<Variant>('all');
  const [focus, setFocus] = useState<Editor | null>(null);
  const [focusPart, setFocusPart] = useState<Part>(start);
  const [card, setCard] = useState<MyCard>(loadMyCard);
  const hf: HeaderFooter = { ...EMPTY_HF, ...(pg.hf ?? {}) };
  const hfRef = useRef(hf);
  hfRef.current = hf;
  const update = (patch: Partial<HeaderFooter>, extra: Partial<PageSetup> = {}) => { hfRef.current = { ...hfRef.current, ...patch }; setPg({ hf: hfRef.current, ...extra }); };
  // one change per pause in typing, so the page is not drawn again on every letter
  const timer = useRef<number>(undefined);
  const pendingPatch = useRef<Partial<HeaderFooter>>({});
  const flush = () => { clearTimeout(timer.current); if (Object.keys(pendingPatch.current).length) { const pp = pendingPatch.current; pendingPatch.current = {}; hfRef.current = { ...hfRef.current, ...pp }; setPg({ hf: hfRef.current }); } };
  const later = (patch: Partial<HeaderFooter>) => {
    Object.assign(pendingPatch.current, patch);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { update(pendingPatch.current); pendingPatch.current = {}; }, 350);
  };
  useEffect(() => () => { clearTimeout(timer.current); if (Object.keys(pendingPatch.current).length) setPg({ hf: { ...hfRef.current, ...pendingPatch.current } }); setActive(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [close]);
  const [gen, setGen] = useState(0); // a template or removal replaces an editor's content
  /** a page number in the header or footer: the separate page number goes, so it is not on the page twice */
  const noDouble = (): Partial<PageSetup> => {
    if (!pg.pageNumbers.show) return {};
    say('আলাদা পাতা নম্বর বন্ধ হলো — এখন হেডার/ফুটারেরটা দেখাবে');
    return { pageNumbers: { ...pg.pageNumbers, show: false } };
  };
  const apply = (part: Part, j: JSONContent | null) => {
    flush();
    update({ [KEY[variant][part]]: j } as Partial<HeaderFooter>, j && JSON.stringify(j).includes('"kind":"page"') ? noDouble() : {});
    setGen((g) => g + 1);
  };
  const field = (k: HfFieldKind) => { focus?.chain().focus().insertContent({ type: 'hfField', attrs: { kind: k } }).run(); if (k === 'page') { flush(); update({}, noDouble()); } };
  const toIn = (tw: number | undefined, d: number) => +(((tw ?? d) / 1440)).toFixed(2);
  const variants: Variant[] = ['all', ...(hf.diffFirst ? ['first' as const] : []), ...(hf.diffOddEven ? ['even' as const] : [])];
  const VLABEL: Record<Variant, string> = { all: hf.diffOddEven ? 'বিজোড় পাতা' : 'সব পাতা', first: 'প্রথম পাতা', even: 'জোড় পাতা' };
  const fmt = (cmd: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => { if (focus) cmd(focus.chain().focus()).run(); };
  const fileIn = useRef<HTMLInputElement>(null);

  return createPortal(
    <aside className="hf-panel glass" data-testid="hf-panel" aria-label={t('হেডার ও ফুটার')}>
      <header>
        <b>{t('হেডার ও ফুটার')}</b>
        <button type="button" className="btn small primary" data-testid="hf-close" onClick={close}>✓ {t('বন্ধ')}</button>
      </header>
      {variants.length > 1 && (
        <div className="hf-variants" role="tablist">
          {variants.map((v) => <button key={v} type="button" role="tab" aria-selected={v === variant} className={'chip' + (v === variant ? ' on' : '')} data-testid={'hf-variant-' + v} onClick={() => { flush(); setVariant(v); setGen((g) => g + 1); }}>{t(VLABEL[v])}</button>)}
        </div>
      )}
      <div className="hf-tools" role="toolbar" aria-label={t('ফরম্যাট')}>
        <button type="button" className="tb" title={t('বোল্ড')} aria-label={t('বোল্ড')} onPointerDown={(e) => e.preventDefault()} onClick={() => fmt((c) => c.toggleBold())}><b>B</b></button>
        <button type="button" className="tb" title={t('ইটালিক')} aria-label={t('ইটালিক')} onPointerDown={(e) => e.preventDefault()} onClick={() => fmt((c) => c.toggleItalic())}><i>I</i></button>
        <button type="button" className="tb" title={t('আন্ডারলাইন')} aria-label={t('আন্ডারলাইন')} onPointerDown={(e) => e.preventDefault()} onClick={() => fmt((c) => c.toggleUnderline())}><u>U</u></button>
        <select className="sel" aria-label={t('লেখার মাপ')} data-testid="hf-size" onChange={(e) => { const v = e.target.value; fmt((c) => (v ? c.setFontSize(v + 'pt') : c.unsetFontSize())); e.target.value = ''; }} defaultValue="">
          <option value="">{t('মাপ')}</option>
          {[8, 9, 10, 11, 12, 14, 16, 18, 20].map((s) => <option key={s} value={s}>{num(s, lang)}</option>)}
        </select>
        {(['left', 'center', 'right'] as const).map((a) => (
          <button key={a} type="button" className="tb" data-testid={'hf-align-' + a} title={t({ left: 'বাঁয়ে', center: 'মাঝে', right: 'ডানে' }[a])} aria-label={t({ left: 'বাঁয়ে', center: 'মাঝে', right: 'ডানে' }[a])} onPointerDown={(e) => e.preventDefault()} onClick={() => fmt((c) => c.setTextAlign(a))}>{{ left: '⇤', center: '↔', right: '⇥' }[a]}</button>
        ))}
        <button type="button" className="tb wide" data-testid="hf-tab" title={t('তিন ভাগ: ট্যাব দিলে লেখা বাঁয়ে · মাঝে · ডানে ভাগ হয়')} onPointerDown={(e) => e.preventDefault()} onClick={() => focus?.chain().focus().insertContent('\t').run()}>⇥ {t('ভাগ')}</button>
        <Popover label={<span className="dz-lbl">＃ {t('ফিল্ড')} ▾</span>} title={t('ফিল্ড: নিজে থেকে বসে — পাতা নম্বর, মোট পাতা, তারিখ, সময়, ড্রাফটের নাম, লেখক')} testid="hf-field" className="tb wide">
          {(c) => (
            <div className="menu" data-testid="hf-field-menu">
              {(Object.keys(FIELD_LABEL) as HfFieldKind[]).map((k) => <button key={k} type="button" data-testid={'hf-field-' + k} onPointerDown={(e) => e.preventDefault()} onClick={() => { field(k); c(); }}>{t(FIELD_LABEL[k])}</button>)}
            </div>
          )}
        </Popover>
        <button type="button" className="tb wide" data-testid="hf-picture" title={t('ছবি বা লোগো বসান')} onPointerDown={(e) => e.preventDefault()} onClick={() => fileIn.current?.click()}>🖼 {t('ছবি')}</button>
        <input ref={fileIn} type="file" accept="image/*" hidden data-testid="hf-picture-file" onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f || !focus) return;
          const src = await shrink(f);
          focus.chain().focus().insertContent({ type: 'image', attrs: { src, width: 72, align: 'center' } }).run();
        }} />
      </div>
      {(['header', 'footer'] as Part[]).map((part) => (
        <section key={part + variant + gen} className={'hf-part' + (focusPart === part ? ' on' : '')} data-testid={'hf-part-' + part}>
          <div className="hf-part-head">
            <b>{t(part === 'header' ? 'হেডার' : 'ফুটার')}{variant !== 'all' ? ` — ${t(VLABEL[variant])}` : ''}</b>
            <Popover label={<span className="dz-lbl">{t('নকশা')} ▾</span>} title={t('তৈরি করা নকশা')} testid={'hf-template-' + part} className="tb wide">
              {(c) => (
                <div className="menu">
                  {(part === 'header' ? HEADER_TEMPLATES : FOOTER_TEMPLATES).map((k: HfTemplate) => (
                    <button key={k} type="button" data-testid={`hf-t-${part}-${k}`} onClick={() => { apply(part, hfTemplate(k, { ...letterheadFrom(card) }, pg.lang)); c(); }}>{t(TEMPLATE_LABEL[k])}</button>
                  ))}
                </div>
              )}
            </Popover>
            <button type="button" className="tb" data-testid={'hf-remove-' + part} title={t('মুছে দিন')} aria-label={t('মুছে দিন')} onClick={() => apply(part, null)}>🗑</button>
          </div>
          <MiniEditor base={base} value={hf[KEY[variant][part]] as JSONContent | null} testid={'hf-ed-' + part} label={t(part === 'header' ? 'হেডার' : 'ফুটার')}
            onChange={(j) => later({ [KEY[variant][part]]: j } as Partial<HeaderFooter>)} onFocusEd={(e) => { setFocus(e); setFocusPart(part); }} />
        </section>
      ))}
      <details className="hf-options" open>
        <summary>{t('অপশন')}</summary>
        <label className="hf-check"><input type="checkbox" data-testid="hf-diff-first" checked={!!hf.diffFirst} onChange={(e) => update({ diffFirst: e.target.checked })} /> {t('প্রথম পাতা আলাদা')}</label>
        <label className="hf-check"><input type="checkbox" data-testid="hf-diff-even" checked={!!hf.diffOddEven} onChange={(e) => update({ diffOddEven: e.target.checked })} /> {t('জোড় আর বিজোড় পাতা আলাদা')}</label>
        <label className="hf-check"><input type="checkbox" data-testid="hf-line-header" checked={!!hf.headerLine} onChange={(e) => update({ headerLine: e.target.checked })} /> {t('হেডারের নিচে দাগ')}</label>
        <label className="hf-check"><input type="checkbox" data-testid="hf-line-footer" checked={!!hf.footerLine} onChange={(e) => update({ footerLine: e.target.checked })} /> {t('ফুটারের ওপরে দাগ')}</label>
        <div className="hf-dist">
          <label>{t('হেডার ওপর থেকে (ইঞ্চি)')}<input className="sel" type="number" step="0.05" min="0" max="2" data-testid="hf-header-dist" defaultValue={toIn(hf.headerDist, HF_HEADER_DIST)}
            onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 2) update({ headerDist: Math.round(v * 1440) }); }} /></label>
          <label>{t('ফুটার নিচ থেকে (ইঞ্চি)')}<input className="sel" type="number" step="0.05" min="0" max="2" data-testid="hf-footer-dist" defaultValue={toIn(hf.footerDist, HF_FOOTER_DIST)}
            onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 2) update({ footerDist: Math.round(v * 1440) }); }} /></label>
        </div>
        <small className="muted">{t('হেডার বা ফুটার মার্জিনের চেয়ে বড় হলে লেখার ওপর পড়তে পারে — তখন লেআউট থেকে মার্জিন বাড়ান।')}</small>
      </details>
      <details className="hf-options" data-testid="hf-chamber">
        <summary>{t('চেম্বারের তথ্য (লেটারহেডের জন্য)')}</summary>
        {(['company', 'name', 'address', 'phone', 'email'] as const).map((k) => (
          <label key={k} className="hf-field-row">{t({ company: 'চেম্বার / প্রতিষ্ঠান', name: 'নাম', address: 'ঠিকানা', phone: 'নম্বর', email: 'ইমেইল' }[k])}
            <input className="sel" data-testid={'hf-card-' + k} value={card[k] ?? ''} onChange={(e) => { const c = { ...card, [k]: e.target.value }; setCard(c); saveMyCard(c); }} /></label>
        ))}
        <div className="row">
          {card.logo && <img src={card.logo} alt={t('লোগো')} className="hf-logo" />}
          <label className="btn small">{t(card.logo ? 'লোগো বদলান' : 'লোগো দিন')}<input type="file" accept="image/*" hidden data-testid="hf-card-logo" onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            const c = { ...card, logo: await shrink(f) }; setCard(c); saveMyCard(c); say('লোগো রাখা হলো — "চেম্বারের লোগো ও ঠিকানা" নকশায় আসবে');
          }} /></label>
          {card.logo && <button type="button" className="btn small" onClick={() => { const c = { ...card, logo: null }; setCard(c); saveMyCard(c); }}>{t('লোগো সরান')}</button>}
        </div>
        <small className="muted">{t('এগুলো শুধু এই ডিভাইসে থাকে (সেটিংস → কন্টাক্টস → আমার কার্ড-এও দেখা যায়)।')}</small>
      </details>
    </aside>,
    document.body,
  );
}

const letterheadFrom = (c: MyCard) => ({ name: c.name, company: c.company, phone: c.phone, email: c.email, address: c.address ?? '', logo: c.logo ?? null });
