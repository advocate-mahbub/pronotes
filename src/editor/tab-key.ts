/**
 * The Tab key as in Word (decisions.md 192). Before this a hardware keyboard's Tab (iPad, computer) left the page:
 * the browser moved the focus to the next button, and nothing was typed.
 *
 * - In a list, Tab / Shift+Tab move the item in or out (ListKeymap does that first); in a table they go to the
 *   next or previous cell (the table's own keys). This extension runs after both.
 * - Several paragraphs selected: Tab moves each of them one step in, Shift+Tab one step out, like Word's
 *   Increase / Decrease Indent.
 * - Anywhere else Tab types a tab character, which pushes the text on to the next tab stop (every half inch,
 *   app.css) and goes into .docx / .rtf as Word's own tab.
 * - Shift+Tab right after a tab character takes it away; otherwise it does nothing (the focus stays on the page).
 */
import { Extension } from '@tiptap/core';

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
        return this.editor.commands.insertContent('\t');
      },
      'Shift-Tab': () => {
        const { state } = this.editor;
        const { from, to, $from, $to, empty } = state.selection;
        if (from !== to && !$from.sameParent($to)) return this.editor.commands.indentLess();
        if (empty && $from.parent.textBetween(0, $from.parentOffset).endsWith('\t'))
          return this.editor.commands.deleteRange({ from: from - 1, to: from });
        return true; // the focus stays on the page
      },
    };
  },
});
