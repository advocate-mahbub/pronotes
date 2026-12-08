/**
 * The Tab key as in Word (decisions.md 192, 207). Before this a hardware keyboard's Tab (iPad, computer) left the page:
 * the browser moved the focus to the next button, and nothing was typed.
 *
 * - In a list, Tab / Shift+Tab move the item in or out (ListKeymap does that first); in a table they go to the
 *   next or previous cell (the table's own keys). This extension runs after both.
 * - Several paragraphs selected: Tab moves each of them one step in, Shift+Tab one step out, like Word's
 *   Increase / Decrease Indent.
 * - At the start of a paragraph (before its first letter, or in an empty one) Tab moves the first line to the next
 *   tab stop as a first-line indent, as Word does ("set indents with Tab and Backspace", decision 207): the text
 *   lands where a tab character would have put it, but the ruler's first-line marker stands right above it and the
 *   paragraph's later lines keep their place. Shift+Tab or Backspace there take one stop back.
 *   (Not in a centred or right-aligned paragraph, where an indent is not what a tab does.)
 * - Anywhere else Tab types a tab character, which pushes the text on to the next tab stop (every 1.27 cm from
 *   the paragraph's left edge, app.css; marked on the ruler) and goes into .docx / .rtf as Word's own tab.
 * - Shift+Tab right after a tab character takes it away; otherwise it does nothing (the focus stays on the page).
 */
import { Extension, type Editor } from '@tiptap/core';
import { effectiveIndent, isLegalView, STYLE_INDENTS } from './formatting';

/** Word's default tab stop: half an inch = 1.27 cm = 720 twips */
export const TAB_STOP = 720;

/** the caret at the very start of a left-aligned paragraph (not in a list or table cell's own handling) */
function atLineStart(editor: Editor): boolean {
  const { empty, $from } = editor.state.selection;
  const p = $from.parent;
  if (!empty || $from.parentOffset !== 0 || (p.type.name !== 'paragraph' && p.type.name !== 'heading')) return false;
  const al = String(p.attrs.textAlign ?? 'left');
  return al === 'left' || al === 'justify';
}

/** the first-line indent one stop on (+1) or back (-1); false when there is nothing to take back */
function stepFirstLine(editor: Editor, dir: 1 | -1): boolean {
  const legal = isLegalView(editor);
  const p = editor.state.selection.$from.parent;
  const ind = effectiveIndent(p.attrs, legal);
  // a hanging paragraph (a numbered one) keeps its shape: there Tab types a tab
  if (ind.first < 0) return false;
  // at most 12 stops (15 cm): beyond that the line would leave the page
  if (dir > 0 && ind.first >= 12 * TAB_STOP) return false;
  // the stop is counted from the paragraph's left edge, as the tab stops are
  const next = dir > 0 ? (Math.floor(ind.first / TAB_STOP) + 1) * TAB_STOP : (Math.ceil(ind.first / TAB_STOP) - 1) * TAB_STOP;
  const own = legal ? STYLE_INDENTS[String(p.attrs.pstyle || 'normal')]?.first ?? 0 : 0;
  if (dir < 0 && ind.first <= own) return false;
  const first = dir < 0 ? Math.max(own, next) : next;
  return editor.chain().setParagraphFormat({ first: first === own ? null : first }).run();
}

export const TabKey = Extension.create({
  name: 'tabKey',
  // lower than the default 100: the list and table keys get the key first
  priority: 50,
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        const { state } = this.editor;
        const { from, to, $from, $to } = state.selection;
        // more than one paragraph selected: indent them all, as Word does
        if (from !== to && !$from.sameParent($to)) return this.editor.commands.indentMore();
        if (atLineStart(this.editor) && stepFirstLine(this.editor, 1)) return true;
        return this.editor.commands.insertContent('\t');
      },
      'Shift-Tab': () => {
        const { state } = this.editor;
        const { from, to, $from, $to, empty } = state.selection;
        if (from !== to && !$from.sameParent($to)) return this.editor.commands.indentLess();
        if (empty && $from.parent.textBetween(0, $from.parentOffset).endsWith('\t'))
          return this.editor.commands.deleteRange({ from: from - 1, to: from });
        if (atLineStart(this.editor)) stepFirstLine(this.editor, -1);
        return true; // the focus stays on the page
      },
      // Backspace at the start of an indented first line takes one stop back before it joins lines (Word)
      Backspace: () => atLineStart(this.editor) && stepFirstLine(this.editor, -1),
    };
  },
});
