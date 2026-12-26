/**
 * Word-like ribbon, in Word's order (decisions.md 151): Home, Insert, Layout, Review, Mailings, View, and the Table
 * tabs while the caret is in a table. Each job has one place: page numbers are in Insert (Header & footer), paper and
 * margins in Layout, the document's language with the proofing tools in Review, sending in Mailings. A note has Home,
 * Insert, Review and Mailings, and opens on Mailings so its send buttons are at hand.
 * Every tab is made of named groups (docs/ribbon-plan.md). On a narrow ribbon (iPad portrait) the
 * less-used Home tools move into "⋯"; find/replace always sit there (their main place is Tools).
 */
import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import type { Mark } from '@tiptap/pm/model';
import { PARAGRAPH_STYLES, FONT_SIZES, stepFontSize, marksShown, MULTILEVEL, PARA_BORDERS, SHADES, listLabel, type ParagraphStyle, type ParaBorder } from '../editor';
import type { DocKind } from '../storage';
import { useT } from '../i18n';
import { Popover } from './ui';
import { copySelection, cutSelection, pasteClipboard } from './clipboard-actions';
import { LinkMenu, PictureButton, pictureTab } from './InsertTools';
import { NewComment, ReviewComments } from './Comments';
import { BookmarkMenu, XrefMenu } from './Bookmarks';
import { referencesTab } from './References';
import { DrawTab, initDrawPrefs } from './DrawTab';
import { ReviewTools, type ReviewExtras } from './ReviewTools';
import { ViewExtras, ViewLayers, useViewState } from './ViewTools';
import { MailTools, useMergeState, type MailExtras } from './MailTools';
import { HelpTab, type HelpItem } from './HelpTools';
import { PASTE_HINT, PASTE_LABEL, pasteClipboardAs, type PasteFormat } from './paste-choice';
import { EMPTY_HF, HeaderFooterPanel, letterhead } from './HeaderFooterPanel';
import { FOOTER_TEMPLATES, HEADER_TEMPLATES, hfTemplate, TEMPLATE_LABEL } from '../editor/header-footer';
import { setDraw } from '../editor/drawing';
import { NumberField } from './NumberField';
import { LIST_STYLES } from '../editor/list-styles';
import { TableInsertMenu, TableDesignTools, TableLayoutTools } from './TableRibbon';
import { FontPicker, type FontLists } from './FontPicker';
import { isBijoyFont } from '../bijoy';
import { load, save } from './prefs';
import { THEMES, WATERMARKS, PAGE_COLORS, PAGE_BORDERS, designOf, cleanWatermark, type PageBorderStyle } from '../docx-export/design';
import { MARGIN_PRESETS, PAPERS, envelopePage, isEnvelope, paperChoices, normalizePage, pageSize, type PageSetup, type PaperId, type TextDir } from '../docx-export/page';

const TEXT_DIRS: { id: TextDir; label: string; note: string }[] = [
  { id: 'lr', label: 'স্বাভাবিক', note: 'কাগজ যেভাবে দেখছেন সেভাবেই প্রিন্ট' },
  { id: 'tb', label: 'উপর থেকে নিচে', note: 'কাগজ খাড়া ঢোকে, লেখা ডানে ঘোরানো' },
  { id: 'bt', label: 'নিচ থেকে উপরে', note: 'কাগজ খাড়া ঢোকে, লেখা বামে ঘোরানো' },
];
import { GRID_CM, type GridPrefs, type ViewPrefs } from './prefs-types';

export type RibbonTab = 'home' | 'insert' | 'draw' | 'design' | 'layout' | 'references' | 'review' | 'mailings' | 'view' | 'help' | 'tdesign' | 'table' | 'picture';

interface Props {
  editor: Editor;
  kind: DocKind;
  /** Font families offered (document default first). */
  fonts: string[];
  fontLists: FontLists;
  ansiTyping: boolean;
  ansiFont: string;
  enFont: string;
  onToggleAnsi?: () => void;
  /** Document default font and size (pt), shown when the text has no own font/size. */
  defaultFont: string;
  defaultSize: number;
  /** true while typing Bangla (for the date format). */
  bangla: boolean;
  start: ReactNode; // ☰
  end: ReactNode; // keyboard
  /** Opens the File tab (backstage), decisions.md 152. */
  onFile?: () => void;
  onFind: (replace: boolean) => void;
  onConverter: () => void;
  converterOpen: boolean;
  onAi: () => void;
  aiOpen: boolean;
  /** Short notice (toast). */
  say: (msg: string, vars?: Record<string, string | number>) => void;
  onWordCount: () => void;
  onFontPanel: () => void;
  onParagraphPanel: () => void;
  /** Legal drafts: page setup and view. */
  page: PageSetup;
  onPage: (p: PageSetup) => void;
  onPageSheet: () => void;
  view: ViewPrefs;
  setView: (v: ViewPrefs) => void;
  pages: number;
  /** current zoom in percent (for the zoom box) */
  zoomPct: number;
  /** Opens the law dictionary (Review tab); left out, the button is not shown. */
  onLawDictionary?: () => void;
  /** The Mailings tab's send buttons (decisions.md 150, 151). */
  mailings?: ReactNode;
  /** Comments shown on the page (Review → কমেন্ট, decisions.md 159). */
  comments?: { shown: boolean; setShown: (v: boolean) => void };
  /** Review: Track Changes, Compare, spelling, Read Aloud, Translate, Restrict Editing (decisions.md 166–169) */
  rx?: ReviewExtras;
  /** Mailings: envelope and mail merge (decisions.md 171) */
  mx?: MailExtras;
  /** Home → Dictate: the page's 🎙, shown here while Home is open (decisions.md 153). */
  dictate?: ReactNode;
  /** Told whether Home's Dictate is on screen, so the floating 🎙 steps aside. */
  onDictateSpot?: (shown: boolean) => void;
}

/** At or below this width (px) the less-used Home tools go into "⋯" (iPad portrait is 768–834). */
export const NARROW_RIBBON = 1080;

const COLORS = ['#000000', '#444444', '#c62828', '#d84315', '#f9a825', '#2e7d32', '#1565c0', '#6a1b9a'];
const HIGHLIGHTS = ['#fff59d', '#c5e1a5', '#b3e5fc', '#f8bbd0', '#ffcc80', '#e0e0e0'];
const SYMBOLS = ['৳', '/-', 'ঃ', '‍্য', '—', '–', '§', '¶', '…', '©', '®', '½', '¼', '¾', '✓', '×'];
const LINE_SPACINGS = [1, 1.15, 1.5, 2, 2.5, 3];
const BN = '০১২৩৪৫৬৭৮৯';
const bnD = (s: string) => s.replace(/\d/g, (d) => BN[Number(d)]);

/** Copies character and paragraph formatting, then pastes it on the next selection. */
interface Painter {
  marks: readonly Mark[];
  para: Record<string, unknown>;
}

/** The strike-through key shows a letter of the menu's own language. */
const STRIKE_ICON = { bn: 'ক', en: 'abc' } as const;

export function Ribbon(p: Props) {
  const { t, lang } = useT();
  const ed = p.editor;
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    ed.on('transaction', rerender);
    return () => {
      ed.off('transaction', rerender);
    };
  }, [ed]);

  const inTable = ed.isActive('table');
  // Ctrl/⌘+K: Insert → Link opens (decisions.md 157)
  useEffect(() => {
    const dom = ed.view.dom as HTMLElement;
    const open = () => {
      setCollapsed(false);
      setTab('insert');
      // once the Insert tab is on screen, its Link button opens the form
      let tries = 0;
      const tryOpen = () => {
        const b = document.querySelector('[data-testid="link"]') as HTMLButtonElement | null;
        if (b) b.click();
        else if (tries++ < 10) requestAnimationFrame(tryOpen);
      };
      requestAnimationFrame(tryOpen);
    };
    dom.addEventListener('pn-link', open);
    return () => dom.removeEventListener('pn-link', open);
  }, [ed]);
  // Picture Format, a tab of its own while a picture is selected, as in Word (decisions.md 157)
  const onPicture = ed.isActive('image');
  // a note opens on Mailings, so its send buttons are in front (decisions.md 151)
  const [tab, setTab] = useState<RibbonTab>(() => (p.kind === 'note' && p.mailings ? 'mailings' : 'home'));
  // the tab row's hidden ends shown as a fade (decisions.md 241): on an iPhone half the tabs are past the edge, and on
  // an iPad the last one was cut at ⌨ with nothing to say the row goes on
  const tabRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabRow.current;
    if (!row) return;
    const mark = () => {
      const max = row.scrollWidth - row.clientWidth;
      row.classList.toggle('more-l', row.scrollLeft > 4);
      row.classList.toggle('more-r', row.scrollLeft < max - 4);
    };
    mark();
    row.addEventListener('scroll', mark, { passive: true });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(mark) : null;
    ro?.observe(row);
    void document.fonts?.ready.then(mark);
    return () => { row.removeEventListener('scroll', mark); ro?.disconnect(); };
  }, []);
  const vs = useViewState();
  // Insert → হেডার / ফুটার (decisions.md 175): the editing panel; a double tap on the paper's header or footer opens it
  const [hfOpen, setHfOpen] = useState<'header' | 'footer' | null>(null);
  useEffect(() => {
    let last = { at: 0, part: '' };
    const open = (part: string) => { if (part === 'head' || part === 'foot') setHfOpen(part === 'head' ? 'header' : 'footer'); };
    const dbl = (e: MouseEvent) => { const el = (e.target as HTMLElement).closest?.('.pg-hf') as HTMLElement | null; if (el) open(el.dataset.hf ?? ''); };
    const up = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      const el = (e.target as HTMLElement).closest?.('.pg-hf') as HTMLElement | null;
      if (!el) return;
      const now = Date.now();
      if (now - last.at < 400 && last.part === el.dataset.hf) open(el.dataset.hf ?? '');
      last = { at: now, part: el.dataset.hf ?? '' };
    };
    document.addEventListener('dblclick', dbl);
    document.addEventListener('pointerup', up);
    return () => { document.removeEventListener('dblclick', dbl); document.removeEventListener('pointerup', up); };
  }, []);
  const mm = useMergeState();
  // Draw tab (decisions.md 165): the tool is put down when the tab is left; the grid is this device's choice
  const [drawGrid, setDrawGrid0] = useState<boolean>(() => load('device.drawGrid', false));
  const setDrawGrid = (v: boolean) => { setDrawGrid0(v); save('device.drawGrid', v); };
  useEffect(() => { initDrawPrefs(); }, []);
  useEffect(() => { if (tab !== 'draw') setDraw({ tool: null }); }, [tab]);
  useEffect(() => { document.body.classList.toggle('draw-grid', drawGrid); }, [drawGrid]);
  const [collapsed, setCollapsed] = useState(() => load('ribbonCollapsed', false));
  useEffect(() => save('ribbonCollapsed', collapsed), [collapsed]);
  const dictateShown = Boolean(p.dictate) && !collapsed && tab === 'home';
  const onSpot = p.onDictateSpot;
  useEffect(() => { onSpot?.(dictateShown); }, [dictateShown, onSpot]);
  useEffect(() => () => onSpot?.(false), [onSpot]);
  useEffect(() => {
    if ((!inTable && (tab === 'table' || tab === 'tdesign')) || (!onPicture && tab === 'picture') || (p.kind !== 'legal' && (tab === 'layout' || tab === 'view'))) setTab('home');
  }, [inTable, onPicture, tab, p.kind]);

  // ----- current values -----
  const ts = ed.getAttributes('textStyle');
  const curSize = parseFloat(String(ts.fontSize || '')) || p.defaultSize;
  const para = ed.state.selection.$from.parent;
  const align = (para.attrs.textAlign as string | null) || '';
  const lineVal = para.attrs.lineRule === 'auto' ? (para.attrs.lineVal as number) : null;
  const legal = p.kind === 'legal';

  const chain = () => ed.chain().focus();
  const btn = (label: ReactNode, title: string, active: boolean, run: () => void, testid?: string, cls = '') => (
    <button type="button" className={'tb' + (active ? ' on' : '') + (cls ? ' ' + cls : '')} title={title} aria-label={title} aria-pressed={active}
      data-testid={testid} onPointerDown={(e) => e.preventDefault()} onClick={run}>
      {label}
    </button>
  );

  /** A named group of tools (label already translated); the name shows under the group on a wide ribbon. */
  const group = (label: string, children: ReactNode, testid?: string) => (
    <div className="rgroup" role="group" aria-label={label} data-testid={testid}>
      <div className="rgroup-items">{children}</div>
      <span className="rgroup-label" aria-hidden="true">{label}</span>
    </div>
  );

  // ----- ribbon width: wide shows every Home tool, narrow moves the less-used ones into "⋯" -----
  // (the row copies stay in the page and are only hidden, so the editor keeps focus logic and tests stable)
  const navRef = useRef<HTMLElement>(null);
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth - 24 <= NARROW_RIBBON);
  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width <= NARROW_RIBBON));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ----- format painter -----
  const painter = useRef<Painter | null>(null);
  const [painting, setPainting] = useState(false);
  const startPainter = () => {
    const { $from } = ed.state.selection;
    painter.current = { marks: ed.state.storedMarks ?? $from.marks(), para: { ...$from.parent.attrs } };
    setPainting(true);
    const dom = ed.view.dom as HTMLElement;
    const apply = () => {
      setTimeout(() => {
        const pt = painter.current;
        const { from, to, empty } = ed.state.selection;
        if (!pt || empty) return;
        const tr = ed.state.tr;
        tr.removeMark(from, to);
        pt.marks.forEach((m) => tr.addMark(from, to, m));
        const { textAlign, pstyle, ...rest } = pt.para;
        ed.state.doc.nodesBetween(from, to, (node, pos) => {
          if (node.type.name === 'paragraph' || node.type.name === 'heading') {
            const keep = node.type.name === 'heading' ? { level: node.attrs.level } : {};
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...rest, ...keep, textAlign, ...(node.type.name === 'paragraph' && pstyle ? { pstyle } : {}) });
            return false;
          }
          return true;
        });
        ed.view.dispatch(tr);
        painter.current = null;
        setPainting(false);
        dom.removeEventListener('pointerup', apply);
        dom.removeEventListener('keyup', apply);
      }, 0);
    };
    dom.addEventListener('pointerup', apply);
    dom.addEventListener('keyup', apply);
  };

  const changeCase = (mode: 'upper' | 'lower' | 'title') => {
    const { from, to } = ed.state.selection;
    const tr = ed.state.tr;
    ed.state.doc.nodesBetween(from, to, (node, pos) => {
      if (!node.isText) return true;
      const s = Math.max(from, pos);
      const e = Math.min(to, pos + node.nodeSize);
      const txt = node.text!.slice(s - pos, e - pos);
      const out = mode === 'upper' ? txt.toUpperCase() : mode === 'lower' ? txt.toLowerCase() : txt.toLowerCase().replace(/(^|\s)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
      if (out !== txt) tr.replaceWith(s, e, ed.schema.text(out, node.marks));
      return false;
    });
    ed.view.dispatch(tr);
  };

  // Bijoy (ANSI) text keeps its font: without it the letters would show as Latin gibberish
  const clearFormatting = () => {
    const { state } = ed;
    const { from, to } = state.selection;
    const ts = state.schema.marks.textStyle;
    const keep: { from: number; to: number; font: string }[] = [];
    state.doc.nodesBetween(from, to, (n, pos) => {
      const f = n.isText ? n.marks.find((m) => m.type === ts)?.attrs.fontFamily : null;
      if (f && isBijoyFont(f, p.ansiFont)) keep.push({ from: Math.max(from, pos), to: Math.min(to, pos + n.nodeSize), font: String(f) });
    });
    chain()
      .unsetAllMarks()
      .unsetTextAlign()
      .setParagraphFormat({ indL: null, indR: null, first: null, spBefore: null, spAfter: null, lineRule: null, lineVal: null, keepNext: false, keepLines: false, breakBefore: false, border: null, shade: null })
      .command(({ tr }) => {
        for (const k of keep) tr.addMark(k.from, k.to, ts.create({ fontFamily: k.font }));
        return true;
      })
      .run();
  };

  const setSize = (n: number) => {
    if (!n || n < 1 || n > 400) return;
    chain().setFontSize(n + 'pt').run();
  };

  const today = () => {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const s = `${dd}/${mm}/${d.getFullYear()}`;
    return p.bangla ? bnD(s) : s;
  };
  const todayLong = () => {
    try {
      return new Intl.DateTimeFormat(p.bangla ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
    } catch {
      return today();
    }
  };

  // ----- style menu -----
  const styleValue = (() => {
    if (ed.isActive('heading', { level: 1 })) return 'h1';
    if (ed.isActive('heading', { level: 2 })) return 'h2';
    if (ed.isActive('heading', { level: 3 })) return 'h3';
    return legal ? String(para.attrs.pstyle || 'normal') : 'p';
  })();
  /** Turn a heading back into a paragraph (keeps a paragraph's own attributes untouched). */
  const toParagraph = () => (ed.isActive('heading') ? chain().setParagraph() : chain());
  const setStyle = (v: string) => {
    if (/^h[123]$/.test(v)) return chain().setHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run();
    if (!legal) return toParagraph().run();
    return toParagraph().setParagraphStyle(v as ParagraphStyle).run();
  };

  // ----- Home: colour and highlight (front), less-used tools (front when wide, else in "⋯") -----
  const colorTools = (
    <>
      <Popover label={<span className="ab-color" style={{ borderColor: (ts.color as string) || 'currentColor' }}>A</span>} title={t('ফন্ট কালার')} testid="color">
        {(close) => (
          <div className="swatches">
            {COLORS.map((c) => (
              <button key={c} type="button" className="sw" style={{ background: c }} aria-label={c} onClick={() => { chain().setColor(c).run(); close(); }} />
            ))}
            <button type="button" className="btn small" onClick={() => { chain().unsetColor().run(); close(); }}>{t('স্বয়ংক্রিয়')}</button>
          </div>
        )}
      </Popover>
      <Popover label={<span className="ab-hl">H</span>} title={t('Highlight-এর রং')} testid="highlight" active={ed.isActive('highlight')}>
        {(close) => (
          <div className="swatches">
            {HIGHLIGHTS.map((c) => (
              <button key={c} type="button" className="sw" style={{ background: c }} aria-label={c} onClick={() => { chain().setHighlight({ color: c }).run(); close(); }} />
            ))}
            <button type="button" className="btn small" onClick={() => { chain().unsetHighlight().run(); close(); }}>{t('রং নেই')}</button>
          </div>
        )}
      </Popover>
    </>
  );
  const moreFont = (
    <>
      {btn(<s>{STRIKE_ICON[lang]}</s>, t('স্ট্রাইকথ্রু'), ed.isActive('strike'), () => chain().toggleStrike().run(), 'strike')}
      {btn(<>x<sup>2</sup></>, t('সুপারস্ক্রিপ্ট'), ed.isActive('superscript'), () => chain().toggleSuperscript().run(), 'sup')}
      {btn(<>x<sub>2</sub></>, t('সাবস্ক্রিপ্ট'), ed.isActive('subscript'), () => chain().toggleSubscript().run(), 'sub')}
      <Popover label="Aa" title={t('বড়-ছোট হাতের অক্ষর (ইংরেজি)')} testid="case">
        {(close) => (
          <div className="menu">
            <button type="button" onClick={() => { changeCase('upper'); close(); }}>UPPERCASE</button>
            <button type="button" onClick={() => { changeCase('lower'); close(); }}>lowercase</button>
            <button type="button" onClick={() => { changeCase('title'); close(); }}>Title Case</button>
          </div>
        )}
      </Popover>
      {btn('⌫A', t('ক্লিয়ার ফরম্যাটিং'), false, clearFormatting, 'clear-format')}
      {btn(t('ফন্ট…'), t('ফন্টের বিস্তারিত (Scale, Spacing, Position…)'), false, p.onFontPanel, 'font-panel')}
    </>
  );
  const morePara = (
    <>
      {btn('↥', t('প্যারাগ্রাফের আগে স্পেস (১২ pt) যোগ/বাদ'), para.attrs.spBefore != null, () => chain().setParagraphFormat({ spBefore: para.attrs.spBefore != null ? null : 12 }).run(), 'sp-before')}
      {btn('↧', t('প্যারাগ্রাফের পরে স্পেস (১২ pt) যোগ/বাদ'), para.attrs.spAfter != null, () => chain().setParagraphFormat({ spAfter: para.attrs.spAfter != null ? null : 12 }).run(), 'sp-after')}
      {btn('¶', t('ফরম্যাট চিহ্ন দেখান/লুকান'), marksShown(ed.state), () => chain().toggleFormattingMarks().run(), 'marks')}
      {btn(t('প্যারাগ্রাফ…'), t('প্যারাগ্রাফের বিস্তারিত (Indent, লাইন স্পেসিং…)'), false, p.onParagraphPanel, 'para-panel')}
    </>
  );
  const moreEdit = (
    <>
      {btn('▣', t('সিলেক্ট অল'), false, () => chain().selectAll().run(), 'select-all')}
    </>
  );
  // ----- Home → Clipboard (decisions.md 153): Word's first group -----
  const hasSel = !ed.state.selection.empty;
  const paste = (plain: boolean) => {
    void pasteClipboard(ed, plain).then((r) => {
      if (r === 'empty') p.say('ক্লিপবোর্ডে কিছু নেই');
      else if (r === 'blocked') p.say('ব্রাউজার ক্লিপবোর্ড পড়তে দেয়নি: ⌘V (Ctrl+V) চাপুন, বা কিবোর্ডের পেস্ট কী');
    });
  };
  const clipboard = (
    <>
      <Popover label={<span aria-hidden="true">📋</span>} title={t('পেস্ট')} testid="paste-menu" className="tb paste">
        {(close) => (
          <div className="menu" data-testid="paste-list">
            <button type="button" data-testid="paste" onPointerDown={(e) => e.preventDefault()} onClick={() => { close(); paste(false); }}>📋 {t('পেস্ট')}<small>{t('ফরম্যাটসহ')}</small></button>
            <button type="button" data-testid="paste-text" onPointerDown={(e) => e.preventDefault()} onClick={() => { close(); paste(true); }}>A {t('শুধু টেক্সট পেস্ট')}<small>{t('ফন্ট, রং, সাইজ বাদ দিয়ে')}</small></button>
            {/* Paste options (decisions.md 178): straight in the chosen form */}
            <b className="toa-kind">{t('যেভাবে পেস্ট হবে')}</b>
            {(['keep', 'unicode', 'bijoy'] as PasteFormat[]).map((f) => (
              <button key={f} type="button" data-testid={'paste-menu-' + f} onPointerDown={(e) => e.preventDefault()} onClick={() => {
                close();
                void pasteClipboardAs(ed, f).then((r) => {
                  if (r === 'empty') p.say('ক্লিপবোর্ডে কিছু নেই');
                  else if (r === 'blocked') p.say('ব্রাউজার ক্লিপবোর্ড পড়তে দেয়নি: ⌘V (Ctrl+V) চাপুন, বা কিবোর্ডের পেস্ট কী');
                });
              }}>{t(PASTE_LABEL[f])}<small>{t(PASTE_HINT[f])}</small></button>
            ))}
          </div>
        )}
      </Popover>
      {btn('✂', t('কাট (Ctrl/⌘+X)'), false, () => { if (!cutSelection(ed)) p.say('আগে কিছু সিলেক্ট করুন'); }, 'cut', hasSel ? '' : 'dim')}
      {btn('⧉', t('কপি (Ctrl/⌘+C)'), false, () => { if (!copySelection(ed)) p.say('আগে কিছু সিলেক্ট করুন'); }, 'copy', hasSel ? '' : 'dim')}
      {btn('🖌', t('ফরম্যাট কপি (Format Painter): একবার চাপুন, তারপর যে লেখায় বসাতে চান সেটা সিলেক্ট করুন'), painting, startPainter, 'painter')}
    </>
  );
  // ----- Home → Paragraph → Multilevel list, Borders and Shading (decisions.md 154) -----
  const curLevels = (() => {
    // the scheme sits on the outermost numbered list around the caret
    const $f = ed.state.selection.$from;
    let id: string | null = null;
    for (let d = $f.depth; d > 0; d--) if ($f.node(d).type.name === 'orderedList') id = ($f.node(d).attrs.levels as string | null) ?? null;
    return id;
  })();
  const multilevel = (
    <Popover label={<span aria-hidden="true">☷</span>} title={t('মাল্টিলেভেল লিস্ট')} testid="multilevel" active={Boolean(curLevels)}>
      {(close) => (
        <div className="menu ml-menu" data-testid="multilevel-menu">
          {MULTILEVEL.map((m) => (
            <button key={m.id} type="button" className={'ml-opt' + (curLevels === m.id ? ' on' : '')} aria-pressed={curLevels === m.id} data-testid={'ml-' + m.id}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                const c = chain();
                // a numbered paragraph (১।) inside a list would carry two numbers
                if (legal && para.attrs.pstyle === 'numbered') c.setParagraphStyle('normal');
                c.setMultilevel(m.id).run();
                close();
              }}>
              {m.levels.map((l, i) => <span key={i} className="ml-lv" style={{ paddingInlineStart: i * 14 }}>{listLabel(l, 1)} {listLabel(l, 2)}</span>)}
            </button>
          ))}
          {curLevels && <button type="button" data-testid="ml-none" onPointerDown={(e) => e.preventDefault()} onClick={() => { chain().setMultilevel(null).run(); close(); }}>{t('স্কিম তুলে দিন')}</button>}
          <small className="ml-note">{t('⇥ (Indent বাড়ান) চাপলে আইটেম এক লেভেল ভেতরে যায়, ⇤ চাপলে বাইরে।')}</small>
        </div>
      )}
    </Popover>
  );
  const curBorder = (para.attrs.border as ParaBorder | null) ?? null;
  const curShade = (para.attrs.shade as string | null) ?? null;
  const BORDER_LABEL: Record<ParaBorder, string> = { box: 'চারপাশে বর্ডার', top: 'উপরে বর্ডার', bottom: 'নিচে বর্ডার', topbottom: 'উপরে ও নিচে বর্ডার' };
  const bordersTool = (
    <Popover label={<span aria-hidden="true">▢</span>} title={t('বর্ডার ও শেডিং')} testid="borders" active={Boolean(curBorder || curShade)}>
      {(close) => (
        <div className="menu bs-menu" data-testid="borders-menu">
          <div className="bs-borders">
            <button type="button" aria-pressed={!curBorder} data-testid="border-none" onPointerDown={(e) => e.preventDefault()} onClick={() => { chain().setParagraphFormat({ border: null }).run(); close(); }}>
              <span className="bd-ico bd-none" aria-hidden="true" />{t('বর্ডার নেই')}
            </button>
            {PARA_BORDERS.map((b) => (
              <button key={b} type="button" aria-pressed={curBorder === b} data-testid={'border-' + b} onPointerDown={(e) => e.preventDefault()} onClick={() => { chain().setParagraphFormat({ border: b }).run(); close(); }}>
                <span className={'bd-ico bd-' + b} aria-hidden="true" />{t(BORDER_LABEL[b])}
              </button>
            ))}
          </div>
          <div className="bs-shade-title">{t('শেডিং')}</div>
          <div className="swatches">
            {SHADES.map((c) => (
              <button key={c} type="button" className={'sw' + (curShade?.toUpperCase() === c ? ' on' : '')} style={{ background: '#' + c }} aria-label={'#' + c} data-testid={'shade-' + c}
                onPointerDown={(e) => e.preventDefault()} onClick={() => { chain().setParagraphFormat({ shade: c }).run(); close(); }} />
            ))}
            <button type="button" className="btn small" data-testid="shade-none" onPointerDown={(e) => e.preventDefault()} onClick={() => { chain().setParagraphFormat({ shade: null }).run(); close(); }}>{t('রং নেই')}</button>
          </div>
        </div>
      )}
    </Popover>
  );
  // ----- Home → Paragraph → Sort (decisions.md 153) -----
  const sortTool = (
    <Popover label={<span aria-hidden="true">⇅</span>} title={t('সর্ট: সিলেক্ট করা লাইন সাজান')} testid="sort">
      {(close) => (
        <div className="menu" data-testid="sort-menu">
          {(['asc', 'desc'] as const).map((o) => (
            <button key={o} type="button" data-testid={'sort-' + o} onPointerDown={(e) => e.preventDefault()}
              onClick={() => { close(); if (!ed.chain().focus().sortLines(o).run()) p.say('দুই বা তার বেশি লাইন সিলেক্ট করুন'); }}>
              {o === 'asc' ? t('ক → হ, A → Z, ১ → ৯') : t('হ → ক, Z → A, ৯ → ১')}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
  /** Find and replace: main place is Review; on Home only inside "⋯" (one front button per job). */
  const findTools = (
    <>
      {btn('🔍', t('ফাইন্ড (Ctrl+F)'), false, () => p.onFind(false), 'find-open')}
      {btn('⇄', t('রিপ্লেস (Ctrl+H)'), false, () => p.onFind(true), 'replace-open')}
    </>
  );

  const styleNames: Record<string, string> = legal
    ? Object.fromEntries(PARAGRAPH_STYLES.map((x) => [x.id, x.label]))
    : { p: 'সাধারণ লেখা', h1: 'শিরোনাম ১', h2: 'শিরোনাম ২', h3: 'শিরোনাম ৩' };
  const styleTitle = t('স্টাইল') + ': ' + t(styleNames[styleValue] ?? '');
  // ----- Home → Styles: a gallery like Word's (decisions.md 153); the first four in front, ▾ for all -----
  const styleIds = Object.keys(styleNames);
  const styleTile = (v: string) => (
    <button key={v} type="button" role="option" aria-selected={styleValue === v} className={'sg-tile sg-' + v + (styleValue === v ? ' on' : '')}
      data-testid={'style-' + v} title={t(styleNames[v])} onPointerDown={(e) => e.preventDefault()} onClick={() => setStyle(v)}>
      <span className="sg-sample">{(v === 'numbered' ? (lang === 'en' ? '1. ' : '১। ') : '') + (lang === 'en' ? 'AaBb' : 'কখগ')}</span>
      <span className="sg-name">{t(styleNames[v])}</span>
    </button>
  );
  const styleGallery = (
    <>
      {!narrow && <div className="sg-front" role="listbox" aria-label={t('স্টাইল')}>{styleIds.slice(0, 4).map(styleTile)}</div>}
      <Popover label={narrow ? <span className="sg-cur">{t(styleNames[styleValue] ?? '')} ▾</span> : <span aria-hidden="true">▾</span>} title={styleTitle} testid="pstyle" className={'tb sg-more' + (narrow ? ' wide' : '')}>
        {(close) => (
          <div className="sg-all" role="listbox" aria-label={t('স্টাইল')} data-testid="style-list" onClick={() => close()}>
            {styleIds.map(styleTile)}
          </div>
        )}
      </Popover>
    </>
  );
  const home = (
    <>
      {group(t('ক্লিপবোর্ড'), clipboard, 'g-clipboard')}
      {group(t('ফন্ট'), (
        <>
          <FontPicker ed={ed} lists={p.fontLists} defaultFont={p.defaultFont} ansiTyping={p.ansiTyping} ansiFont={p.ansiFont} enFont={p.enFont} onToggleAnsi={p.onToggleAnsi} say={p.say} />
          <input className="sel size" list="pn-sizes" inputMode="decimal" aria-label={t('ফন্ট সাইজ')} title={t('ফন্ট সাইজ')} data-testid="size"
            key={curSize} defaultValue={curSize}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setSize(parseFloat((e.target as HTMLInputElement).value)); } }}
            onBlur={(e) => { const n = parseFloat(e.target.value); if (n && n !== curSize) setSize(n); }} />
          <datalist id="pn-sizes">{FONT_SIZES.map((s) => <option key={s} value={s} />)}</datalist>
          {btn('A+', t('ফন্ট বড়'), false, () => setSize(stepFontSize(curSize, 1)), 'grow')}
          {btn('A−', t('ফন্ট ছোট'), false, () => setSize(stepFontSize(curSize, -1)), 'shrink')}
          {btn(<b>B</b>, t('বোল্ড (Ctrl/⌘+B)'), ed.isActive('bold'), () => chain().toggleBold().run(), 'bold')}
          {btn(<i>I</i>, t('ইটালিক (Ctrl/⌘+I)'), ed.isActive('italic'), () => chain().toggleItalic().run(), 'italic')}
          {btn(<u>U</u>, t('আন্ডারলাইন (Ctrl/⌘+U)'), ed.isActive('underline'), () => chain().toggleUnderline().run(), 'underline')}
          {colorTools}
          <span className="wide-only">{moreFont}</span>
        </>
      ))}
      {group(t('প্যারাগ্রাফ'), (
        <>
          <select className="sel align" aria-label={t('অ্যালাইনমেন্ট')} title={t('অ্যালাইনমেন্ট')} data-testid="align" value={align}
            onChange={(e) => (e.target.value ? chain().setTextAlign(e.target.value).run() : chain().unsetTextAlign().run())}>
            <option value="">{t('অ্যালাইনমেন্ট: স্টাইল অনুযায়ী')}</option>
            <option value="left">⯇ {t('লেফট')}</option>
            <option value="center">↔ {t('সেন্টার')}</option>
            <option value="right">⯈ {t('রাইট')}</option>
            <option value="justify">☰ {t('জাস্টিফাই')}</option>
          </select>
          <select className="sel line" aria-label={t('লাইন স্পেসিং')} title={t('লাইন স্পেসিং')} data-testid="line" value={lineVal ?? ''}
            onChange={(e) => chain().setParagraphFormat(e.target.value ? { lineRule: 'auto', lineVal: Number(e.target.value) } : { lineRule: null, lineVal: null }).run()}>
            <option value="">↕ {t('ডিফল্ট')}</option>
            {LINE_SPACINGS.map((v) => <option key={v} value={v}>↕ {v}</option>)}
          </select>
          {btn('⇤', t('Indent কমান'), false, () => chain().indentLess().run(), 'outdent')}
          {btn('⇥', t('Indent বাড়ান'), false, () => chain().indentMore().run(), 'indent')}
          {multilevel}
          {sortTool}
          {bordersTool}
          {legal ? (
            btn(lang === 'en' ? '1.' : '১।', t('নম্বর দেওয়া অনুচ্ছেদ'), para.attrs.pstyle === 'numbered', () => toParagraph().setParagraphStyle(para.attrs.pstyle === 'numbered' ? 'normal' : 'numbered').run(), 'numbered')
          ) : (
            <>
              {btn('•', t('বুলেট'), ed.isActive('bulletList'), () => chain().toggleBulletList().run(), 'bullets')}
              {btn('1.', t('নাম্বারিং'), ed.isActive('orderedList'), () => chain().toggleOrderedList().run(), 'ordered')}
              {btn('☐', t('চেকলিস্ট'), ed.isActive('taskList'), () => chain().toggleTaskList().run(), 'tasks')}
            </>
          )}
          {/* ▾: ১. (১) ক. (ক) 1. i. a. A. and the number it starts at (decisions.md 79) */}
          <Popover label={<span aria-hidden="true">▾</span>} title={t('নম্বরের ধরন')} testid="ol-style" className="tb ol-more">
            {(close) => (
              <div className="menu ol-menu" data-testid="ol-menu">
                {LIST_STYLES.map((s) => (
                  <button key={s.id} type="button" className={'btn' + ((ed.getAttributes('orderedList').listStyle ?? 'decimal') === s.id && ed.isActive('orderedList') ? ' primary' : '')}
                    data-testid={'ol-style-' + s.id} onPointerDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const c = chain();
                      // a numbered paragraph (১।) inside a (ক) list would carry two numbers
                      if (legal && para.attrs.pstyle === 'numbered') c.setParagraphStyle('normal');
                      if (!ed.isActive('orderedList')) c.toggleOrderedList();
                      c.updateAttributes('orderedList', { listStyle: s.id === 'decimal' ? null : s.id }).run();
                      close();
                    }}>{s.sample}</button>
                ))}
                <label className="ol-start">{t('শুরু হবে')}
                  <NumberField min={1} max={999} testid="ol-start" value={Number(ed.getAttributes('orderedList').start ?? 1)}
                    onChange={(n) => { const c = ed.chain(); if (!ed.isActive('orderedList')) c.toggleOrderedList(); c.updateAttributes('orderedList', { start: n }).run(); }} />
                </label>
              </div>
            )}
          </Popover>
          <span className="wide-only">{morePara}</span>
        </>
      ))}
      {group(t('স্টাইল'), styleGallery, 'g-styles')}
      {group(t('এডিটিং'), (
        <>
          <span className="wide-only">{moreEdit}</span>
          <Popover label="⋯" title={t('আরও')} testid="more">
            {() => (
              <div className="more-grid">
                {narrow && <>{moreFont}{morePara}{moreEdit}</>}
                {findTools}
              </div>
            )}
          </Popover>
        </>
      ))}
      {dictateShown && group(t('ডিকটেট'), <span className="dictate">{p.dictate}</span>, 'g-dictate')}
    </>
  );

  const pg = p.page;
  /** The text column's width at 100%, px: a picture is never wider (decisions.md 157). */
  const textWidth = legal ? (pageSize(pg).w - pg.margins.left - pg.margins.right) / 15 : 640;
  const setPg = (patch: Partial<PageSetup>) => p.onPage(normalizePage({ ...pg, ...patch }, pg));
  const marginId = MARGIN_PRESETS.find((x) => JSON.stringify(x.m) === JSON.stringify(pg.margins))?.id ?? 'custom';
  /** the document's language (numbers, dates, hyphenation): with the proofing tools in Review */
  const docLang = group(t('ল্যাঙ্গুয়েজ'), (
      <select className="sel lang" aria-label={t('ডকুমেন্টের ভাষা')} title={t('ডকুমেন্টের ভাষা')} data-testid="doc-lang" value={pg.lang} onChange={(e) => setPg({ lang: e.target.value as PageSetup['lang'] })}>
        <option value="bn">{t('ডকুমেন্ট: বাংলা')}</option>
        <option value="en">{t('ডকুমেন্ট: English')}</option>
      </select>
  ));
  /** page numbers: Insert → Header & footer (Word's place) */
  const hfMenu = (part: 'header' | 'footer') => (
    <Popover label={<span className="dz-lbl">{part === 'header' ? '▔ ' + t('হেডার') : '▁ ' + t('ফুটার')} ▾</span>} title={t(part === 'header' ? 'হেডার: প্রতি পাতার ওপরে' : 'ফুটার: প্রতি পাতার নিচে')} testid={part} className="tb wide">
      {(close) => (
        <div className="menu" data-testid={part + '-menu'}>
          {(part === 'header' ? HEADER_TEMPLATES : FOOTER_TEMPLATES).map((k) => (
            <button key={k} type="button" data-testid={`${part}-t-${k}`} onClick={() => {
              const j = hfTemplate(k, letterhead(), pg.lang);
              // a design with the page number: the separate page number goes, so it is not on the page twice
              const twice = pg.pageNumbers.show && JSON.stringify(j).includes('"kind":"page"');
              setPg({ hf: { ...EMPTY_HF, ...(pg.hf ?? {}), [part]: j }, ...(twice ? { pageNumbers: { ...pg.pageNumbers, show: false } } : {}) });
              close(); setHfOpen(part);
            }}>{t(TEMPLATE_LABEL[k])}</button>
          ))}
          <button type="button" data-testid={part + '-edit'} onClick={() => { close(); setHfOpen(part); }}>✎ {t(part === 'header' ? 'হেডার এডিট করুন' : 'ফুটার এডিট করুন')}</button>
          {pg.hf?.[part] && <button type="button" data-testid={part + '-remove'} onClick={() => { setPg({ hf: { ...EMPTY_HF, ...pg.hf, [part]: null } }); close(); }}>🗑 {t(part === 'header' ? 'হেডার মুছুন' : 'ফুটার মুছুন')}</button>}
        </div>
      )}
    </Popover>
  );
  const headerFooter = group(t('হেডার ও ফুটার'), (
    <>
      {hfMenu('header')}
      {hfMenu('footer')}
      <Popover label={t('পেজ নাম্বার ▾')} title={t('পেজ নাম্বার')} testid="page-numbers">
        {(close) => (
          <div className="menu">
            <button type="button" data-testid="pn-off" aria-pressed={!pg.pageNumbers.show} onClick={() => { setPg({ pageNumbers: { ...pg.pageNumbers, show: false } }); close(); }}>{t('পাতা নম্বর নেই')}</button>
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} type="button" data-testid={'pn-' + a} aria-pressed={pg.pageNumbers.show && pg.pageNumbers.align === a}
                onClick={() => { setPg({ pageNumbers: { ...pg.pageNumbers, show: true, align: a } }); close(); }}>
                {t({ left: 'নিচে বামে', center: 'নিচে মাঝে', right: 'নিচে ডানে' }[a])}
              </button>
            ))}
            <button type="button" data-testid="pn-style" onClick={() => { setPg({ pageNumbers: { ...pg.pageNumbers, style: pg.pageNumbers.style === 'full' ? 'number' : 'full' } }); close(); }}>
              {pg.pageNumbers.style === 'full' ? t('শুধু নম্বর দেখান') : t('পুরো লেখা দেখান (পাতা – ১/৩)')}
            </button>
          </div>
        )}
      </Popover>
    </>
  ));
  const insert = (
    <>
      {group(t('টেবিল'), (
        <>
      {legal && btn(t('তফসিল'), t('তফসিলের টেবিল (৪ কলাম)'), false, () => chain().insertTable({ rows: 3, cols: 4, withHeaderRow: true }).run(), 'table-add')}
      <TableInsertMenu ed={ed} say={p.say} />
        </>
      ))}
      {group(t('পেজ'), btn(t('পেজ ব্রেক'), t('নতুন পাতা (Ctrl/⌘+Enter)'), false, () => chain().setPageBreak().run(), 'page-break'))}
      {group(t('ইলাস্ট্রেশন'), <PictureButton ed={ed} textWidth={textWidth} say={p.say} />, 'g-illustrations')}
      {group(t('লিংক'), <><LinkMenu ed={ed} say={p.say} /><BookmarkMenu ed={ed} say={p.say} /><XrefMenu ed={ed} say={p.say} /></>, 'g-links')}
      {group(t('কমেন্ট'), <NewComment ed={ed} say={p.say} />, 'g-comments')}
      {legal && headerFooter}
      {group(t('টেক্সট'), (
        <>
      <Popover label="Ω" title={t('সিম্বল')} testid="symbols">
        {(close) => (
          <div className="swatches sym">
            {SYMBOLS.map((s) => (
              <button key={s} type="button" className="symb" onClick={() => { chain().insertContent(s).run(); close(); }}>{s}</button>
            ))}
          </div>
        )}
      </Popover>
      <Popover label={t('তারিখ')} title={t('ডেট')} testid="date">
        {(close) => (
          <div className="menu">
            <button type="button" onClick={() => { chain().insertContent(today()).run(); close(); }}>{today()}</button>
            <button type="button" onClick={() => { chain().insertContent(todayLong()).run(); close(); }}>{todayLong()}</button>
          </div>
        )}
      </Popover>
        </>
      ))}
    </>
  );

  const review = (
    <>
      {group(t('ফাইন্ড ও ওয়ার্ড কাউন্ট'), (
        <>
          {btn(t('খুঁজুন ও বদলান'), t('রিপ্লেস (Ctrl+H)'), false, () => p.onFind(true), 'tools-find')}
          {btn(t('ওয়ার্ড কাউন্ট'), t('শব্দ ও অক্ষর গণনা'), false, p.onWordCount, 'word-count')}
        </>
      ))}
      {p.rx && <ReviewTools ed={ed} btn={btn} group={group} rx={p.rx} say={p.say} />}
      {p.comments && group(t('কমেন্ট'), <ReviewComments ed={ed} shown={p.comments.shown} setShown={p.comments.setShown} say={p.say} btn={btn} />, 'g-review-comments')}
      {group(t('বাংলা'), btn('Converter', t('Converter: ইউনিকোড ⇄ বিজয়'), p.converterOpen, p.onConverter, 'bijoy-toggle'))}
      {group(t('অ্যাসিস্ট্যান্ট'), (
        <>
          {btn('✦ AI', t('AI অ্যাসিস্ট্যান্ট'), p.aiOpen, p.onAi, 'ai')}
          {p.onLawDictionary && btn(t('⚖ আইনি অভিধান'), 'ProNotes Law Dictionary', false, p.onLawDictionary, 'tools-dictionary')}
        </>
      ))}
      {legal && docLang}
    </>
  );

  const tdesign = <TableDesignTools ed={ed} />;
  const table = <TableLayoutTools ed={ed} say={p.say} />;

  // ----- Layout tab: paper, orientation, text direction, margins, page setup -----
  // ----- Design tab (decisions.md 155): theme (font set), watermark, page colour, page border -----
  const des = designOf(pg);
  const BORDER_NAME: Record<PageBorderStyle, string> = { single: 'একক লাইন', double: 'ডাবল লাইন', thick: 'মোটা লাইন', dashed: 'ড্যাশ লাইন' };
  const designTab = (
    <>
      {group(t('থিম'), (
        <Popover label={<span className="dz-lbl">Aa {t('থিম')} ▾</span>} title={t('থিম: এই ডকুমেন্টের ফন্ট, সাইজ আর লাইন স্পেসিং একসাথে')} testid="theme-menu" className="tb wide" active={Boolean(des.theme)}>
          {(close) => (
            <div className="menu" data-testid="theme-list">
              <button type="button" aria-pressed={!des.theme} data-testid="theme-none" onClick={() => { setPg({ theme: null }); close(); }}>{t('সেটিংস অনুযায়ী')}<small>{t('সেটিংস → ডকুমেন্টের ফরম্যাট')}</small></button>
              {THEMES.map((th) => (
                <button key={th.id} type="button" aria-pressed={des.theme === th.id} data-testid={'theme-' + th.id} onClick={() => { setPg({ theme: th.id }); close(); }}
                  style={{ fontFamily: `"${th.f.font}", "Noto Sans Bengali", sans-serif` }}>{t(th.label)}</button>
              ))}
            </div>
          )}
        </Popover>
      ), 'g-theme')}
      {group(t('পেজ ব্যাকগ্রাউন্ড'), (
        <>
          <Popover label={<span className="dz-lbl">{t('ওয়াটারমার্ক')} ▾</span>} title={t('ওয়াটারমার্ক: প্রতিটা পাতার মাঝে আড়াআড়ি হালকা লেখা')} testid="watermark-menu" className="tb wide" active={Boolean(des.watermark)}>
            {(close) => (
              <div className="menu" data-testid="watermark-list">
                {WATERMARKS.map((w) => (
                  <button key={w} type="button" aria-pressed={des.watermark === w} data-testid={'wm-' + w} onClick={() => { setPg({ watermark: { text: w } }); close(); }}>{w}</button>
                ))}
                <form className="wm-custom" onSubmit={(e) => {
                  e.preventDefault();
                  const v = cleanWatermark(String(new FormData(e.currentTarget).get('wm') ?? ''));
                  if (v) { setPg({ watermark: { text: v } }); close(); }
                }}>
                  <input name="wm" className="sel" data-testid="wm-text" maxLength={30} placeholder={t('নিজের লেখা')} aria-label={t('নিজের লেখা')} defaultValue={des.watermark && !WATERMARKS.includes(des.watermark) ? des.watermark : ''} />
                  <button type="submit" className="btn small" data-testid="wm-ok">{t('বসান')}</button>
                </form>
                <button type="button" aria-pressed={!des.watermark} data-testid="wm-none" onClick={() => { setPg({ watermark: null }); close(); }}>{t('ওয়াটারমার্ক নেই')}</button>
              </div>
            )}
          </Popover>
          <Popover label={<span className="dz-lbl"><span className="dz-chip" style={{ background: des.pageColor ? '#' + des.pageColor : undefined }} />{t('পেজ কালার')} ▾</span>} title={t('পেজ কালার: পর্দায় পাতার রং; Word-এর মতো প্রিন্টে আসে না')} testid="pagecolor-menu" className="tb wide" active={Boolean(des.pageColor)}>
            {(close) => (
              <div className="menu" data-testid="pagecolor-list">
                <div className="swatches">
                  {PAGE_COLORS.map((c) => (
                    <button key={c} type="button" className={'sw' + (des.pageColor === c ? ' on' : '')} style={{ background: '#' + c }} aria-label={'#' + c} data-testid={'pc-' + c} onClick={() => { setPg({ pageColor: c }); close(); }} />
                  ))}
                </div>
                <button type="button" aria-pressed={!des.pageColor} data-testid="pc-none" onClick={() => { setPg({ pageColor: null }); close(); }}>{t('রং নেই')}</button>
              </div>
            )}
          </Popover>
          <Popover label={<span className="dz-lbl">▭ {t('পেজ বর্ডার')} ▾</span>} title={t('পেজ বর্ডার: লেখার চারপাশে, ৪ pt বাইরে, প্রতিটা পাতায়')} testid="pageborder-menu" className="tb wide" active={Boolean(des.pageBorder)}>
            {(close) => (
              <div className="menu" data-testid="pageborder-list">
                <button type="button" aria-pressed={!des.pageBorder} data-testid="pb-none" onClick={() => { setPg({ pageBorder: null }); close(); }}>{t('বর্ডার নেই')}</button>
                {PAGE_BORDERS.map((b) => (
                  <button key={b} type="button" aria-pressed={des.pageBorder === b} data-testid={'pb-' + b} onClick={() => { setPg({ pageBorder: b }); close(); }}>
                    <span className={'pb-ico dz-' + b} aria-hidden="true" />{t(BORDER_NAME[b])}
                  </button>
                ))}
              </div>
            )}
          </Popover>
        </>
      ), 'g-page-bg')}
    </>
  );
  const pageTab = (
    <>
      {group(t('পেপার'), (
        <>
      <select className="sel paper" aria-label={t('পেপার সাইজ')} title={t('পেপার সাইজ')} data-testid="paper" value={pg.paper}
        onChange={(e) => {
          const id = e.target.value as PaperId;
          if (id === 'custom') return p.onPageSheet();
          // an envelope also gets the envelope margins and no page numbers
          if (isEnvelope(id)) return setPg({ ...envelopePage(id as 'env-10'), lang: pg.lang, textDir: pg.textDir });
          setPg({ paper: id, width: PAPERS[id].width, height: PAPERS[id].height });
        }}>
        {paperChoices(pg.paper).map((id) => <option key={id} value={id}>{t(PAPERS[id].label)}</option>)}
        <option value="custom">{t('নিজের মাপ…')}</option>
      </select>
      {btn(t('পোর্ট্রেট'), t('পোর্ট্রেট (Portrait)'), pg.orientation === 'portrait', () => setPg({ orientation: 'portrait' }), 'portrait')}
      {btn(t('ল্যান্ডস্কেপ'), t('ল্যান্ডস্কেপ (Landscape)'), pg.orientation === 'landscape', () => setPg({ orientation: 'landscape' }), 'landscape')}
      <Popover label={t('টেক্সট ডিরেকশন ▾')} title={t('প্রিন্টে লেখার দিক (খামের জন্য)')} testid="text-dir">
        {(close) => (
          <div className="menu">
            {TEXT_DIRS.map((x) => (
              <button key={x.id} type="button" data-testid={'dir-' + x.id} aria-pressed={(pg.textDir ?? 'lr') === x.id} onClick={() => { setPg({ textDir: x.id }); close(); }}>
                {t(x.label)}<small>{t(x.note)}</small>
              </button>
            ))}
          </div>
        )}
      </Popover>
        </>
      ))}
      {group(t('মার্জিন'), (
      <Popover label={t('মার্জিন ▾')} title={t('মার্জিন')} testid="margins">
        {(close) => (
          <div className="menu">
            {MARGIN_PRESETS.map((x) => (
              <button key={x.id} type="button" data-testid={'margin-' + x.id} aria-pressed={marginId === x.id} onClick={() => { setPg({ margins: x.m }); close(); }}>{t(x.label)}</button>
            ))}
            <button type="button" onClick={() => { close(); p.onPageSheet(); }}>{t('নিজের মার্জিন…')}</button>
          </div>
        )}
      </Popover>
      ))}
      {group(t('লাইন নাম্বার'), (
        <Popover label={<span className="dz-lbl">№ {t('লাইন নাম্বার')} ▾</span>} title={t('লাইন নাম্বার: প্রতিটা লাইনের বাঁ পাশে নম্বর (প্রিন্ট লেআউটে)')} testid="line-numbers" className="tb wide" active={Boolean(pg.lineNumbers)}>
          {(close) => (
            <div className="menu" data-testid="line-numbers-menu">
              {([[null, 'নেই'], ['page', 'প্রতি পাতায় নতুন করে'], ['continuous', 'টানা (পুরো ডকুমেন্ট)']] as const).map(([m, label]) => (
                <button key={String(m)} type="button" aria-pressed={(pg.lineNumbers ?? null) === m} data-testid={'ln-' + (m ?? 'none')}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setPg({ lineNumbers: m });
                    close();
                    if (m && p.view.layout !== 'print') p.say('লাইন নাম্বার প্রিন্ট লেআউটে দেখা যায়: ভিউ → প্রিন্ট লেআউট');
                  }}>{t(label)}</button>
              ))}
              <button type="button" aria-pressed={para.attrs.noLineNum === true} data-testid="ln-suppress" disabled={!pg.lineNumbers}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => { chain().setParagraphFormat({ noLineNum: para.attrs.noLineNum !== true }).run(); close(); }}>
                {t('এই প্যারাগ্রাফে বাদ')}<small>{t('নম্বর বসবে না, গোনাও হবে না')}</small>
              </button>
            </div>
          )}
        </Popover>
      ), 'g-line-numbers')}
      {group(t('পেজ সেটআপ'), btn(t('পেজ সেটআপ…'), t('পেজ সেটআপ'), false, p.onPageSheet, 'page-setup'))}
    </>
  );

  // ----- view tab -----
  const v = p.view;
  const g = v.grid;
  const setGrid = (patch: Partial<GridPrefs>) => p.setView({ ...v, grid: { ...g, ...patch } });
  const zoomTo = (z: ViewPrefs['zoom']) => p.setView({ ...v, zoom: z });
  const ZOOMS = [50, 75, 90, 100, 125, 150, 200];
  const viewTab = (
    <>
      {group(t('ভিউজ'), (
        <>
      {btn(t('Print Layout'), t('পাতা আলাদা আলাদা দেখান'), v.layout === 'print', () => p.setView({ ...v, layout: 'print' }), 'layout-print')}
      {btn(t('Web Layout'), t('একটানা পাতা'), v.layout === 'web', () => p.setView({ ...v, layout: 'web' }), 'layout-web')}
      {v.layout === 'print' && <span className="pages" data-testid="page-count">{t('{n} পাতা', { n: p.pages })}</span>}
        </>
      ))}
      {group(t('গাইডলাইন'), (
        <>
      {btn(t('Ruler'), t('রুলার দেখান/লুকান'), v.ruler, () => p.setView({ ...v, ruler: !v.ruler }), 'ruler-toggle')}
      {v.ruler && btn(v.rulerUnit === 'cm' ? t('সেমি') : t('ইঞ্চি'), t('Ruler-এর একক'), false, () => p.setView({ ...v, rulerUnit: v.rulerUnit === 'cm' ? 'in' : 'cm' }), 'ruler-unit')}
      {btn(t('Gridlines'), t('Gridlines দেখান/লুকান'), g.on, () => setGrid({ on: !g.on }), 'grid-toggle')}
      <Popover label="▾" title={t('Gridlines-এর অপশন')} testid="grid-opts">
        {() => (
          <div className="menu grid-menu">
            <p className="note">{t('ঘরের মাপ')}</p>
            <div className="chips">
              {(['sm', 'md', 'lg'] as const).map((s) => (
                <button key={s} type="button" data-testid={'grid-' + s} aria-pressed={g.size === s} onClick={() => setGrid({ on: true, size: s })}>
                  {t({ sm: 'ছোট', md: 'মাঝারি', lg: 'বড়' }[s])} ({t('{n} সেমি', { n: GRID_CM[s] })})
                </button>
              ))}
              <button type="button" aria-pressed={g.size === 'custom'} data-testid="grid-custom" onClick={() => setGrid({ on: true, size: 'custom' })}>{t('নিজের মাপ')}</button>
              {g.size === 'custom' && (
                <input className="mini-in" inputMode="decimal" aria-label={t('সেমি')} data-testid="grid-custom-cm" defaultValue={g.custom}
                  onBlur={(e) => { const n = parseFloat(e.target.value); if (n > 0) setGrid({ custom: n }); }} />
              )}
            </div>
            <p className="note">{t('দিক')}</p>
            <div className="chips">
              {(['grid', 'h', 'v', 'dots'] as const).map((d) => (
                <button key={d} type="button" data-testid={'grid-dir-' + d} aria-pressed={g.dir === d} onClick={() => setGrid({ on: true, dir: d })}>
                  {t({ grid: 'ছক', h: 'শুধু আড়াআড়ি', v: 'শুধু খাড়া', dots: 'বিন্দু' }[d])}
                </button>
              ))}
            </div>
            <label className="chk"><input type="checkbox" data-testid="grid-linegrid" checked={g.lineGrid} onChange={(e) => setGrid({ on: true, lineGrid: e.target.checked })} /> {t('লেখার লাইনের গ্রিড (লাইনের ফাঁক অনুযায়ী)')}</label>
            <label className="chk"><input type="checkbox" data-testid="grid-margins" checked={g.margins} onChange={(e) => setGrid({ margins: e.target.checked })} /> {t('মার্জিনের দাগ')}</label>
            <label className="chk"><input type="checkbox" data-testid="grid-center" checked={g.center} onChange={(e) => setGrid({ center: e.target.checked })} /> {t('মাঝের দাগ')}</label>
            <label className="chk"><input type="checkbox" data-testid="grid-tables" checked={g.tables} onChange={(e) => setGrid({ tables: e.target.checked })} /> {t('টেবিলের গ্রিড')}</label>
            <p className="note">{t('গাঢ়ত্ব')}</p>
            <div className="chips">
              {(['light', 'medium', 'dark'] as const).map((s) => (
                <button key={s} type="button" data-testid={'grid-str-' + s} aria-pressed={g.strength === s} onClick={() => setGrid({ strength: s })}>{t({ light: 'হালকা', medium: 'মাঝারি', dark: 'গাঢ়' }[s])}</button>
              ))}
            </div>
          </div>
        )}
      </Popover>
        </>
      ))}
      <ViewExtras btn={btn} group={group} vs={vs} />
      {group(t('Zoom'), (
        <>
      {btn('−', t('জুম আউট'), false, () => zoomTo(Math.max(25, ([...ZOOMS].reverse().find((z) => z < p.zoomPct - 1) ?? 25))), 'zoom-out')}
      <select className="sel zoom" aria-label="Zoom" title="Zoom" data-testid="zoom" value={typeof v.zoom === 'number' ? String(v.zoom) : v.zoom}
        onChange={(e) => zoomTo(/^\d+$/.test(e.target.value) ? Number(e.target.value) : (e.target.value as 'width' | 'page'))}>
        <option value="width">{t('পাতার চওড়া')} ({p.zoomPct}%)</option>
        <option value="page">{t('পুরো পাতা')}</option>
        {ZOOMS.map((z) => <option key={z} value={z}>{z}%</option>)}
        {typeof v.zoom === 'number' && !ZOOMS.includes(v.zoom) && <option value={v.zoom}>{v.zoom}%</option>}
      </select>
      {btn('+', t('জুম ইন'), false, () => zoomTo(Math.min(300, ZOOMS.find((z) => z > p.zoomPct + 1) ?? 300)), 'zoom-in')}
      {btn('100%', t('আসল মাপ'), v.zoom === 100, () => zoomTo(100), 'zoom-100')}
        </>
      ))}
    </>
  );

  // Word's order; File opens the backstage (152); Draw, Design, References and Help come with their own tools (decisions.md 151)
  const tabs: [RibbonTab, string][] = legal
    ? [['home', 'হোম'], ['insert', 'ইনসার্ট'], ['draw', 'ড্র'], ['design', 'ডিজাইন'], ['layout', 'লেআউট'], ['references', 'রেফারেন্স'], ['mailings', 'মেইলিং'], ['review', 'রিভিউ'], ['view', 'ভিউ'], ['help', 'হেল্প']]
    : [['home', 'হোম'], ['insert', 'ইনসার্ট'], ['draw', 'ড্র'], ['references', 'রেফারেন্স'], ['mailings', 'মেইলিং'], ['review', 'রিভিউ'], ['help', 'হেল্প']];
  if (!p.mailings) tabs.splice(tabs.findIndex(([id]) => id === 'mailings'), 1);
  if (inTable) tabs.push(['tdesign', 'টেবিল ডিজাইন'], ['table', 'টেবিল লেআউট']);
  if (onPicture) tabs.push(['picture', 'পিকচার ফরম্যাট']);
  // Help → কী করতে চান?: open the tool's tab and make the tool flash (decisions.md 172)
  const helpGo = (h: HelpItem) => {
    setTab(h.tab);
    if (collapsed) setCollapsed(false);
    window.setTimeout(() => {
      const el = navRef.current?.querySelector<HTMLElement>(`.ribbon-body [data-testid="${h.id}"]`);
      if (el && el.offsetParent) {
        el.scrollIntoView({ block: 'nearest', inline: 'center' });
        el.classList.add('help-flash');
        window.setTimeout(() => el.classList.remove('help-flash'), 2400);
      } else p.say('এটা "⋯" মেনুর ভেতরে আছে');
    }, 80);
  };
  return (
    <nav ref={navRef} className={'ribbon glass' + (collapsed ? ' collapsed' : '') + (narrow ? ' narrow' : '')} aria-label={t('লেখার সরঞ্জাম')}>
      <div className="ribbon-tabbar">
      {/* ☰ sits outside the sideways-scrolling tab row, so it needs no cover of its own (decisions.md 82, 85) */}
      {p.start && <span className="tab-start" data-testid="tab-start">{p.start}</span>}
      <div className="ribbon-tabs" role="tablist" ref={tabRow}>
        {p.onFile && (
          <button type="button" className="rtab file" data-testid="tab-file" aria-haspopup="dialog" onPointerDown={(e) => e.preventDefault()} onClick={p.onFile}>{t('ফাইল')}</button>
        )}
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={'rtab' + (id === 'table' || id === 'tdesign' || id === 'picture' ? ' ctx' : '')} data-testid={'tab-' + id}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => { setTab(id); if (collapsed) setCollapsed(false); }}>
            {t(label)}
          </button>
        ))}
        {/* Undo / Redo on every tab */}
        <span className="tab-undo">
  {btn('↶', t('Undo (Ctrl/⌘+Z)'), false, () => chain().undo().run(), 'undo')}
  {btn('↷', t('Redo (Ctrl/⌘+Y)'), false, () => chain().redo().run(), 'redo')}
        </span>
        <span className="grow" />
      </div>
      {/* ⌨ and ▴ sit outside the sideways-scrolling row too: on an iPhone they were past the right edge,
          so the ProNotes keyboard could not be turned on without swiping the row */}
      <span className="tab-end" data-testid="tab-end">
        {p.end}
        <button type="button" className="tb" data-testid="ribbon-collapse" title={collapsed ? t('সরঞ্জাম দেখান') : t('সরঞ্জাম লুকান')} aria-label={collapsed ? t('সরঞ্জাম দেখান') : t('সরঞ্জাম লুকান')}
          onPointerDown={(e) => e.preventDefault()} onClick={() => setCollapsed((c) => !c)}>{collapsed ? '▾' : '▴'}</button>
      </span>
      </div>
      {!collapsed && (
        <div className="ribbon-body" role="tabpanel" data-testid={'panel-' + tab}>
          <div className={'ribbon-row' + (tab === 'table' || tab === 'tdesign' ? ' wrap' : '')}>{tab === 'home' ? home : tab === 'insert' ? insert : tab === 'design' ? designTab : tab === 'layout' ? pageTab : tab === 'view' ? viewTab : tab === 'review' ? review : tab === 'references' ? referencesTab({ ed, btn, group, t, lang }) : tab === 'draw' ? <DrawTab ed={ed} btn={btn} group={group} t={t} say={p.say} grid={drawGrid} setGrid={setDrawGrid} /> : tab === 'help' ? <HelpTab group={group} tabs={tabs.map((x) => x[0])} tabLabel={(id) => tabs.find((x) => x[0] === id)?.[1] ?? id} go={helpGo} say={p.say} /> : tab === 'mailings' ? <>{p.mx && <MailTools ed={ed} btn={btn} group={group} mx={p.mx} mm={mm} say={p.say} />}{group(t('সেন্ড'), p.mailings, 'send-bar')}</> : tab === 'tdesign' ? tdesign : tab === 'picture' ? pictureTab({ ed, textWidth, say: p.say, group, t }) : table}</div>
        </div>
      )}
      <ViewLayers ed={ed} vs={vs} />
      {hfOpen && p.kind !== 'note' && <HeaderFooterPanel main={ed} pg={pg} setPg={setPg} start={hfOpen} close={() => setHfOpen(null)} say={p.say} />}
    </nav>
  );
}
