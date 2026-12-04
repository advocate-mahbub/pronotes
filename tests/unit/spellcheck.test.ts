// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import { editorExtensions, knownWord, misspelled, spellKey, spellSuggestions } from '../../src/editor';

const WORDS = ['আদালত', 'বাদী', 'বিবাদী', 'সংবাদ', 'জমি', 'দলিল'];
const known = (w: string) => WORDS.includes(w);
let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });

describe('Spell check (decisions.md 168)', () => {
  it('knows words, their stems before common endings, and words with ং ঁ ঃ whole', () => {
    expect(knownWord('আদালত', known)).toBe(true);
    expect(knownWord('আদালতের', known)).toBe(true);
    expect(knownWord('বাদীগণ', known)).toBe(true);
    expect(knownWord('দলিলগুলো', known)).toBe(true);
    expect(knownWord('আদলত', known)).toBe(false);
    const ed2 = new Editor({ extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }), content: '<p>সংবাদ আদলত ১২ plaintif জমি</p>' });
    expect(misspelled(ed2.state.doc, known).map((x) => x[2])).toEqual(['আদলত']);
    ed2.destroy();
  });
  it('suggests close dictionary words, nearest first', () => {
    expect(spellSuggestions('আদলত', WORDS)[0]).toBe('আদালত');
    expect(spellSuggestions('বাদি', WORDS)).toContain('বাদী');
  });
  it('marks unknown words only while on, and again when asked', () => {
    let on = false;
    const el = document.createElement('div'); document.body.appendChild(el);
    ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }, { spell: { enabled: () => on, known } }), content: '<p>বাদী আদলত</p>' });
    expect(spellKey.getState(ed.state)!.find().length).toBe(0);
    on = true;
    ed.view.dispatch(ed.state.tr.setMeta(spellKey, true));
    expect(spellKey.getState(ed.state)!.find().length).toBe(1);
    expect(el.querySelector('.spell-err')?.textContent).toBe('আদলত');
  });
});
