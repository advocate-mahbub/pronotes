// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { Editor } from '@tiptap/core';
import { editorExtensions, mergeAll, mergeFieldsOf, mergeJson, mergeKey } from '../../src/editor';
import { envelopeDoc, recordsFromCsv } from '../../src/app/MailTools';
import { navFind, navHeadings } from '../../src/app/ViewTools';
import { findHelp, HELP_ITEMS } from '../../src/app/help-items';

const cfg = { getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never };
const TPL = { type: 'doc', content: [
  { type: 'paragraph', content: [{ type: 'text', text: 'প্রিয় «নাম»,' }] },
  { type: 'paragraph', content: [{ type: 'text', text: 'ঠিকানা: «ঠিকানা» «অজানা»' }] },
] };

describe('Mail merge (decisions.md 171)', () => {
  it('finds the fields and puts each record in their place; addresses become lines', () => {
    expect(mergeFieldsOf(TPL)).toEqual(['নাম', 'ঠিকানা', 'অজানা']);
    const one = mergeJson(TPL, { নাম: 'করিম', ঠিকানা: 'মোহাম্মদপুর\nঢাকা' });
    expect(one.content![0].content![0].text).toBe('প্রিয় করিম,');
    expect(one.content![1].content!.map((c) => c.type)).toEqual(['text', 'hardBreak', 'text']);
    expect(one.content![1].content![2].text).toBe('ঢাকা «অজানা»');
    const all = mergeAll(TPL, [{ নাম: 'ক' }, { নাম: 'খ' }]);
    expect(all.content!.filter((c) => c.type === 'pageBreak')).toHaveLength(1);
    expect(all.content).toHaveLength(5);
  });
  it('reads a CSV with a header row; builds an envelope', () => {
    const { fields, recs } = recordsFromCsv('Name,City\nRahim,"Dhaka, BD"\n\nKarim,Khulna\n');
    expect(fields).toEqual(['Name', 'City']);
    expect(recs).toEqual([{ Name: 'Rahim', City: 'Dhaka, BD' }, { Name: 'Karim', City: 'Khulna' }]);
    const env = envelopeDoc('«Name»\n«City»', 'Chamber\nDhaka', 'env-10', 'Name');
    expect(env.page.paper).toBe('env-10');
    expect(env.page.orientation).toBe('landscape');
    expect(env.content.content).toHaveLength(4);
    expect(env.content.content![2].attrs!.indL).toBeGreaterThan(0);
  });
  it('preview shows a record over the fields without changing the draft', () => {
    const el = document.createElement('div'); document.body.appendChild(el);
    const ed = new Editor({ element: el, extensions: editorExtensions(cfg), content: '<p>প্রিয় «নাম»,</p>' });
    ed.view.dispatch(ed.state.tr.setMeta(mergeKey, { on: true, rec: { নাম: 'করিম' } }));
    expect(el.querySelector('.mf-value')?.textContent).toBe('করিম');
    expect(ed.getText()).toBe('প্রিয় «নাম»,');
    ed.view.dispatch(ed.state.tr.setMeta(mergeKey, { on: false, rec: null }));
    expect(el.querySelector('.mf-value')).toBeNull();
    ed.destroy();
  });
});

describe('View → navigation (decisions.md 170) and Help (172)', () => {
  it('lists headings and finds text', () => {
    const ed = new Editor({ extensions: editorExtensions(cfg), content: '<h1>Facts</h1><p>the plot is 12</p><h2>Prayer</h2><p>plot again</p>' });
    expect(navHeadings(ed).map((h) => [h.level, h.text])).toEqual([[1, 'Facts'], [2, 'Prayer']]);
    const f = navFind(ed, 'PLOT');
    expect(f).toHaveLength(2);
    expect(ed.state.doc.textBetween(f[1].from, f[1].to)).toBe('plot');
    ed.destroy();
  });
  it('finds a tool by its words, only in the tabs shown', () => {
    const t = (s: string) => s;
    expect(findHelp('footnote', ['references'], t).map((h) => h.id)).toEqual(['fn-insert']);
    expect(findHelp('খাম', ['home'], t)).toEqual([]);
    expect(new Set(HELP_ITEMS.map((h) => h.tab + h.id)).size).toBe(HELP_ITEMS.length);
  });
});
