import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import { TableKit } from '@tiptap/extension-table';
import { TextStyleKit } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { BulletList, OrderedList, ListItem, ListKeymap, TaskList, TaskItem } from '@tiptap/extension-list';
import Heading from '@tiptap/extension-heading';
import { BornonaExtension, type BornonaOptions } from './bornona-extension';
import { LegalParagraph } from './legal-format';
import { CharFormatting, FormattingMarks, PageBreak, ParagraphFormatting } from './formatting';
import { SortLines } from './sort-lines';
import { Multilevel } from './multilevel';
import { LineNumbers } from './line-numbers';
import { Picture } from './picture';
import { Comment } from './comments';
import { Bookmark, Xref } from './bookmarks';
import { Footnote } from './footnotes';
import { Toc, TocLevel } from './toc';
import { Authority, Toa } from './authorities';
import { Drawing } from './drawing';
import { Deletion, Insertion, TrackChanges } from './track-changes';
import { MergePreview } from './mailmerge';
import { HfField } from './header-footer';
import { SpellCheck, type SpellOptions } from './spellcheck';
import { InterimText } from './interim';
import { FindReplace } from './find-replace';
import { Pagination, type PageLayout } from './pagination';
import { TableTools } from './table-tools';
import { TabKey } from './tab-key';
import { TableTouch, TouchTableView } from './table-touch';
import { WordShortcuts } from './word-shortcuts';
import { SelectionKeys } from './selection-keys';
import { SelectionMark } from './selection-mark';
import { hasAltLayer, isAnsiKey, isToggleKey } from '../bornona-engine';

/** Markdown-like shortcuts ("- ", "1. ", "# ", "[ ] ") must never reshape a legal draft while typing. */
const noInput = { addInputRules: () => [] };

/**
 * Extensions used by the ProNotes editor (all document kinds share one schema;
 * the toolbar decides which tools each kind shows). Code and links stay off.
 */
/** Word puts these keys to other uses (Ctrl+Shift+L bullets, Ctrl+Shift+8 ¶); word-shortcuts.ts has Word's set. */
const noKeys = { addKeyboardShortcuts: () => ({}) };

export function editorExtensions(bornona: Partial<BornonaOptions> & Pick<BornonaOptions, 'getConfig'>, opts: { getLayout?: () => PageLayout; getDefaultSize?: () => number; trackAuthor?: () => string; spell?: SpellOptions } = {}) {
  return [
    StarterKit.configure({
      // Insert → Link (decisions.md 157): typed and pasted web addresses become links; a tap edits, ⌘/Ctrl+click opens
      link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: 'https', HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' } },
      codeBlock: false, code: false, blockquote: false, horizontalRule: false,
      heading: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false,
    }),
    Heading.extend(noInput).configure({ levels: [1, 2, 3] }),
    BulletList.extend({ ...noInput, ...noKeys }),
    OrderedList.extend({
      ...noInput,
      // ১. (১) ক. (ক) 1. i. a. A. (decisions.md 79); start number is the list's own `start`
      addAttributes() {
        return {
          ...this.parent?.(),
          listStyle: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute('data-list-style'),
            renderHTML: (a: { listStyle?: string | null }) => (a.listStyle ? { 'data-list-style': a.listStyle } : {}),
          },
          // Multilevel list scheme of an outer list (decisions.md 154)
          levels: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute('data-levels'),
            renderHTML: (a: { levels?: string | null }) => (a.levels ? { 'data-levels': a.levels } : {}),
          },
        };
      },
    }),
    ListItem,
    ListKeymap,
    TaskList,
    TaskItem.extend(noInput).configure({ nested: true }),
    Highlight.configure({ multicolor: true }),
    TextStyleKit.configure({ backgroundColor: false, lineHeight: false }),
    TextAlign.extend(noKeys).configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'] }),
    Subscript,
    Superscript,
    TableKit.configure({ table: { resizable: false, View: TouchTableView } }),
    // the table worked with a finger: move it, column and row lines (decisions.md 144)
    TableTouch,
    TableTools,
    LegalParagraph,
    ParagraphFormatting,
    CharFormatting,
    PageBreak,
    InterimText,
    FindReplace,
    SortLines,
    Picture,
    Comment,
    Bookmark,
    TocLevel,
    Drawing,
    Insertion,
    SpellCheck.configure(opts.spell ?? {}),
    Deletion,
    TrackChanges.configure({ author: opts.trackAuthor ?? (() => '') }), MergePreview, HfField,
    Authority,
    Toa.configure({ getLayout: opts.getLayout ?? (() => ({ on: false }) as PageLayout) }),
    Toc.configure({ getLayout: opts.getLayout ?? (() => ({ on: false }) as PageLayout) }),
    Footnote.configure({ getLayout: opts.getLayout ?? (() => ({ on: false }) as PageLayout) }),
    Xref.configure({ getLayout: opts.getLayout ?? (() => ({ on: false }) as PageLayout) }),
    Multilevel,
    SelectionMark,
    FormattingMarks,
    Pagination.configure({ getLayout: opts.getLayout ?? (() => ({ on: false }) as PageLayout) }),
    LineNumbers.configure({ getLayout: opts.getLayout ?? (() => ({ on: false }) as PageLayout) }),
    // before the typing engine: Shift+←/→ move the selection's moving end (decisions.md 142)
    SelectionKeys,
    // Tab types a tab (Word's way); lists and tables keep their own Tab (decisions.md 192)
    TabKey,
    BornonaExtension.configure(bornona),
    WordShortcuts.configure({
      getBijoyFont: () => bornona.getConfig().ansi?.bijoyFont,
      getDefaultSize: opts.getDefaultSize ?? (() => 12),
      ctrlSpaceIsToggle: () => (bornona.getConfig().toggleKey ?? 'ctrl+space') === 'ctrl+space',
      bornonaWants: (e) => {
        const c = bornona.getConfig();
        const ki = { code: e.code, key: e.key, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey };
        if (isToggleKey(ki, c.toggleKey) || isAnsiKey(ki, c.ansiKey)) return true;
        // Windows reports AltGr as Ctrl+Alt: when the Bangla layout has AltGr characters, real AltGr (the
        // AltGraph state) types them; left Ctrl+Alt stays Word's shortcut (© —, Heading 1…)
        const typing = c.bangla && !c.suspended;
        const altGr = Boolean(e.getModifierState?.('AltGraph'));
        return e.ctrlKey && e.altKey && typing && (!!c.rules || (altGr && hasAltLayer(c.map ?? {})));
      },
    }),
  ];
}
