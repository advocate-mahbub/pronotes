/**
 * Insert → Pictures and Link, and the Picture Format tab (decisions.md 157).
 */
import { useRef, useState, type ReactNode } from 'react';
import { getMarkRange, type Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { preparePicture, type PictureAlign } from '../editor';
import { useT } from '../i18n';
import { Popover } from './ui';

type Say = (m: string, v?: Record<string, string | number>) => void;

const keep = (e: React.PointerEvent) => e.preventDefault();

/** Insert → Pictures: from this device (on iPad: Photos, Camera or Files). */
export function PictureButton({ ed, textWidth, say }: { ed: Editor; textWidth: number; say: Say }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button type="button" className="tb wide" data-testid="picture-add" title={t('ছবি: এই ডিভাইস থেকে (iPad-এ Photos, Camera বা Files)')} aria-label={t('ছবি')}
        disabled={busy} onPointerDown={keep} onClick={() => input.current?.click()}>
        <span className="dz-lbl">🖼 {t('ছবি')}</span>
      </button>
      <input ref={input} type="file" accept="image/*" hidden data-testid="picture-input"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          try {
            const pic = await preparePicture(f);
            const width = Math.round(Math.min(textWidth, pic.natW));
            ed.chain().focus().insertPicture({ ...pic, width, alt: f.name.replace(/\.[^.]+$/, '') }).run();
          } catch {
            say('ছবিটা খোলা গেল না');
          } finally {
            setBusy(false);
          }
        }} />
    </>
  );
}

/** A web address as typed: https:// added when missing; only web and mail links. */
export function cleanHref(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  if (/^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(v)) return 'mailto:' + v;
  if (/^[a-z][\w+.-]*:/i.test(v)) return null; // javascript:, data: and the like
  return 'https://' + v.replace(/^\/+/, '');
}

/** Insert → Link (Ctrl/⌘+K): add, change or remove the link at the caret. */
export function LinkMenu({ ed, say }: { ed: Editor; say: Say }) {
  const { t } = useT();
  const cur = ed.getAttributes('link').href as string | undefined;
  return (
    <Popover label={<span className="dz-lbl">🔗 {t('লিংক')}</span>} title={t('লিংক (Ctrl/⌘+K)')} testid="link" className="tb wide" active={Boolean(cur)}>
      {(close) => <LinkForm ed={ed} say={say} close={close} />}
    </Popover>
  );
}

export function LinkForm({ ed, say, close }: { ed: Editor; say: Say; close: () => void }) {
  const { t } = useT();
  const cur = ed.getAttributes('link').href as string | undefined;
  // a caret inside a link edits the whole link (worked out here; nothing changes until ঠিক আছে)
  const [{ from, to }] = useState(() => {
    const sel = ed.state.selection;
    const r = cur && sel.empty ? getMarkRange(sel.$from, ed.schema.marks.link) : null;
    return r ?? { from: sel.from, to: sel.to };
  });
  const selected = ed.state.doc.textBetween(from, to, ' ');
  const [text, setText] = useState(selected);
  const [href, setHref] = useState(cur ?? '');
  const apply = () => {
    const h = cleanHref(href);
    if (!h) { say('ঠিক লিংক দিন, যেমন www.example.com'); return; }
    const shown = text.trim() || h.replace(/^mailto:/, '');
    const c = ed.chain().focus();
    if (from === to || shown !== selected) c.insertContentAt({ from, to }, { type: 'text', text: shown, marks: [{ type: 'link', attrs: { href: h } }] });
    else c.setTextSelection({ from, to }).setLink({ href: h });
    c.run();
    close();
  };
  return (
    <form className="menu link-form" data-testid="link-form" onSubmit={(e) => { e.preventDefault(); apply(); }}>
      <label>{t('যে লেখা দেখাবে')}<input className="sel" data-testid="link-text" value={text} onChange={(e) => setText(e.target.value)} /></label>
      <label>{t('ঠিকানা')}<input className="sel" data-testid="link-href" value={href} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        placeholder="www.example.com" onChange={(e) => setHref(e.target.value)} autoFocus /></label>
      <div className="link-row">
        <button type="submit" className="btn small primary" data-testid="link-ok">{t('ঠিক আছে')}</button>
        {cur && <button type="button" className="btn small" data-testid="link-open" onClick={() => window.open(cur, '_blank', 'noopener')}>{t('খুলুন')}</button>}
        {cur && <button type="button" className="btn small" data-testid="link-remove" onClick={() => { ed.chain().focus().extendMarkRange('link').unsetLink().run(); close(); }}>{t('লিংক তুলে দিন')}</button>}
      </div>
    </form>
  );
}

/** Picture Format: size, position, alt text, change, delete. */
export function pictureTab({ ed, textWidth, say, group, t }: { ed: Editor; textWidth: number; say: Say; group: (l: string, c: ReactNode, id?: string) => ReactNode; t: (s: string, v?: Record<string, string | number>) => string }) {
  const sel = ed.state.selection;
  const node = sel instanceof NodeSelection && sel.node.type.name === 'image' ? sel.node : null;
  if (!node) return null;
  const a = node.attrs as { width: number | null; align: PictureAlign; alt: string | null; natW: number | null; natH: number | null };
  const width = a.width ?? Math.min(textWidth, a.natW ?? textWidth);
  const set = (attrs: Record<string, unknown>) => ed.chain().focus().updateAttributes('image', attrs).setNodeSelection(sel.from).run();
  const tb = (label: ReactNode, title: string, on: boolean, run: () => void, id: string) => (
    <button type="button" className={'tb' + (on ? ' on' : '')} title={title} aria-label={title} aria-pressed={on} data-testid={id} onPointerDown={keep} onClick={run}>{label}</button>
  );
  const cm = (px: number) => (px / 96 * 2.54).toFixed(1);
  return (
    <>
      {group(t('সাইজ'), (
        <>
          {[25, 50, 75, 100].map((pc) => tb(pc + '%', t('লেখার চওড়ার {n}%', { n: pc }), Math.abs(width - (textWidth * pc) / 100) < 1, () => set({ width: Math.round((textWidth * pc) / 100) }), 'pic-w' + pc))}
          {tb('−', t('ছোট'), false, () => set({ width: Math.max(24, Math.round(width * 0.9)) }), 'pic-smaller')}
          <span className="pic-size" data-testid="pic-size" title={t('চওড়া')}>{cm(width)} {t('সেমি')}</span>
          {tb('+', t('বড়'), false, () => set({ width: Math.min(textWidth, Math.round(width * 1.1)) }), 'pic-bigger')}
        </>
      ), 'g-pic-size')}
      {group(t('পজিশন'), (
        <>
          {tb('⇤', t('লেফট'), a.align === 'left', () => set({ align: 'left' }), 'pic-left')}
          {tb('↔', t('সেন্টার'), a.align === 'center', () => set({ align: 'center' }), 'pic-center')}
          {tb('⇥', t('রাইট'), a.align === 'right', () => set({ align: 'right' }), 'pic-right')}
        </>
      ), 'g-pic-pos')}
      {group(t('অল্ট টেক্সট'), (
        <Popover label={<span className="dz-lbl">{t('অল্ট টেক্সট')} ▾</span>} title={t('অল্ট টেক্সট: ছবিটা কীসের, স্ক্রিন রিডার আর Word-এর জন্য')} testid="pic-alt" className="tb wide">
          {(close) => (
            <form className="menu link-form" onSubmit={(e) => { e.preventDefault(); set({ alt: String(new FormData(e.currentTarget).get('alt') ?? '').trim() || null }); close(); }}>
              <input name="alt" className="sel" data-testid="pic-alt-text" defaultValue={a.alt ?? ''} autoFocus />
              <button type="submit" className="btn small primary" data-testid="pic-alt-ok">{t('ঠিক আছে')}</button>
            </form>
          )}
        </Popover>
      ), 'g-pic-alt')}
      {group(t('ছবি'), (
        <>
          <ChangePicture ed={ed} at={sel.from} textWidth={textWidth} say={say} />
          {tb('🗑', t('ছবি ডিলিট'), false, () => ed.chain().focus().deleteSelection().run(), 'pic-delete')}
        </>
      ), 'g-pic')}
    </>
  );
}

function ChangePicture({ ed, at, textWidth, say }: { ed: Editor; at: number; textWidth: number; say: Say }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="tb wide" data-testid="pic-change" title={t('অন্য ছবি দিয়ে বদলান (সাইজ ও পজিশন থাকে)')} onPointerDown={keep} onClick={() => input.current?.click()}>
        <span className="dz-lbl">{t('বদলান')}</span>
      </button>
      <input ref={input} type="file" accept="image/*" hidden data-testid="pic-change-input"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const pic = await preparePicture(f);
            const old = ed.state.doc.nodeAt(at);
            const w = Math.min(textWidth, (old?.attrs.width as number | null) ?? pic.natW);
            ed.chain().focus().setNodeSelection(at).updateAttributes('image', { src: pic.src, natW: pic.natW, natH: pic.natH, width: Math.round(w) }).run();
          } catch {
            say('ছবিটা খোলা গেল না');
          }
        }} />
    </>
  );
}
