// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import { editorExtensions, findAuthorities, authorityKey } from '../../src/editor';

const t = (s: string) => findAuthorities(s).map((f) => [f.kind, f.text]);

describe('finding authorities (decisions.md 164)', () => {
  it('law-report citations in their usual shapes, English and Bangla', () => {
    expect(t('as held in 56 DLR (AD) 12 and (2004) 56 DLR 45.')).toEqual([['case', '56 DLR (AD) 12'], ['case', '(2004) 56 DLR 45']]);
    expect(t('1999 BLD (AD) 345; 15 BLC 123; 7 ADC 89; 11 SCOB [2019] AD 1')).toEqual([['case', '1999 BLD (AD) 345'], ['case', '15 BLC 123'], ['case', '7 ADC 89'], ['case', '11 SCOB [2019] AD 1']]);
    expect(t('PLD 1960 SC 1 and AIR 1950 SC 124 and [1964] AC 40')).toEqual([['case', 'PLD 1960 SC 1'], ['case', 'AIR 1950 SC 124'], ['case', '[1964] AC 40']]);
    expect(t('যেমন ৫৬ ডিএলআর (এডি) ১২ মামলায়')).toEqual([['case', '৫৬ ডিএলআর (এডি) ১২']]);
    expect(authorityKey('৫৬ ডিএলআর (এডি) ১২')).toBe(authorityKey('56   ডিএলআর(এডি)12'));
  });
  it('the case name before a citation, without the words that lead to it', () => {
    expect(t('In the case of Abdul Karim vs. Rahima Begum, 56 DLR (AD) 12, it was held')).toEqual([['case', 'Abdul Karim vs. Rahima Begum, 56 DLR (AD) 12']]);
    expect(t('See Md. Rafiq v. State 15 BLC 123.')).toEqual([['case', 'Md. Rafiq v. State, 15 BLC 123']]);
    expect(t('আব্দুল করিম বনাম রহিমা বেগম, ৫৬ ডিএলআর ১২ মামলায়')).toEqual([['case', 'আব্দুল করিম বনাম রহিমা বেগম, ৫৬ ডিএলআর ১২']]);
  });
  it('statutes with their year, cut where their names begin; the Constitution', () => {
    expect(t('under section 9 of the Code of Civil Procedure, 1908 and the Specific Relief Act, 1877.')).toEqual([['statute', 'Code of Civil Procedure, 1908'], ['statute', 'Specific Relief Act, 1877']]);
    expect(t('The State Acquisition and Tenancy Act, 1950 applies')).toEqual([['statute', 'State Acquisition and Tenancy Act, 1950']]);
    expect(t('the Muslim Family Laws Ordinance (VIII of 1961)')).toEqual([['statute', 'Muslim Family Laws Ordinance, 1961']]);
    expect(t('ধারা ৯ মোতাবেক দেওয়ানী কার্যবিধি, ১৯০৮ এবং রাষ্ট্রীয় অধিগ্রহণ ও প্রজাস্বত্ব আইন, ১৯৫০ অনুযায়ী')).toEqual([['statute', 'দেওয়ানী কার্যবিধি, ১৯০৮'], ['statute', 'রাষ্ট্রীয় অধিগ্রহণ ও প্রজাস্বত্ব আইন, ১৯৫০']]);
    expect(t('গণপ্রজাতন্ত্রী বাংলাদেশের সংবিধান অনুচ্ছেদ ১০২')).toEqual([['statute', 'গণপ্রজাতন্ত্রী বাংলাদেশের সংবিধান']]);
    // not a statute: no year
    expect(t('the Act provides')).toEqual([]);
  });
});

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });
function make(html: string) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }), content: html });
  return ed;
}
const rows = (e: Editor) => { let v: { kind: string; text: string }[] = []; e.state.doc.forEach((n) => { if (n.type.name === 'toa') v = JSON.parse(n.attrs.entries); }); return v.map((x) => [x.kind, x.text]); };

describe('the table of authorities in the draft', () => {
  it('found and marked authorities, each once, by kind and name; footnotes count; one left out; kept up to date', () => {
    const e = make('<p>start</p><p>Rahim vs Karim, 56 DLR (AD) 12 and the Code of Civil Procedure, 1908.</p><p>Again 56 DLR (AD) 12.<sup data-footnote="See 7 ADC 89" class="fn"></sup></p><p>a government circular</p>');
    e.commands.setTextSelection(1);
    e.commands.insertToa();
    expect(rows(e)).toEqual([['case', '7 ADC 89'], ['case', 'Rahim vs Karim, 56 DLR (AD) 12'], ['statute', 'Code of Civil Procedure, 1908']]);
    // marked by hand
    let at = 0;
    e.state.doc.descendants((n, p) => { if (n.isText && n.text === 'a government circular') at = p; });
    e.chain().setTextSelection({ from: at, to: at + 21 }).markAuthority('other', 'Circular No. 5 of 2020').run();
    expect(rows(e).at(-1)).toEqual(['other', 'Circular No. 5 of 2020']);
    // the search got one wrong: left out
    e.commands.toggleAuthority(authorityKey('7 ADC 89'));
    expect(rows(e).map((r) => r[1])).not.toContain('7 ADC 89');
    // a new citation: it comes in
    e.chain().setTextSelection(3).insertContent(' 15 BLC 123 ').run();
    expect(rows(e).map((r) => r[1])).toContain('15 BLC 123');
    expect(e.getText()).not.toContain('অথরিটির');
  });
});
