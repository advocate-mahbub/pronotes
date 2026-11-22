import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  PRO_NOTES_LAYOUT, parseAvroLayout, parseOpenBanglaLayout, writeAvroLayout, writeOpenBanglaLayout, writeKeymanSource,
  writeKeymanTouchLayout, writeKeymanPackage, keymanId, defaultPhonePages, LAYOUT_KEYS, type LayoutMap,
} from '../../src/bornona-engine';
import { readLayoutFile } from '../../src/app/layout-files';

// decisions.md 107: the Custom Layout Generator writes what ProNotes (and Avro, OpenBangla, Keyman) read
const meta = { name: 'ProNotes Test', developer: 'Mahbubur Rahman', version: '1.0', comment: 'পরীক্ষা ]]> & <ok>' };
const four = (m: LayoutMap) => Object.fromEntries(LAYOUT_KEYS.map((c) => [c, [0, 1, 2, 3].map((i) => m[c]?.[i] ?? '')]));
const map: LayoutMap = { ...PRO_NOTES_LAYOUT.map, Numpad1: ['১'], NumpadAdd: ['+'], KeyQ: ['ঙ', 'ং', 'ক্ষ', '‍'] };

describe('layout writers', () => {
  it('Avro: what is written reads back the same, numpad too; odd text in CDATA survives', () => {
    const xml = writeAvroLayout(map, meta, { normalShift: 'Qk0=' });
    const back = parseAvroLayout(xml);
    expect(back.name).toBe('ProNotes Test');
    expect(back.dev).toBe('Mahbubur Rahman');
    expect(four(back.map)).toEqual(four(map));
    expect(back.map.Numpad1).toEqual(['১']);
    expect(back.map.NumpadAdd).toEqual(['+']);
    expect(xml).toContain('<ImageNormalShift>Qk0=</ImageNormalShift>');
    expect(xml).toContain('পরীক্ষা ]]]]><![CDATA[> & <ok>');
  });
  it('OpenBangla: a fixed layout, version 2, read back the same', () => {
    const json = writeOpenBanglaLayout(map, meta, { image0: 'iVBOR' });
    const d = JSON.parse(json);
    expect(d.info.type).toBe('fixed');
    expect(d.info.layout.image0).toBe('iVBOR');
    expect(d.layout.Key_q_Normal).toBe('ঙ');
    expect(d.layout.Key_Q_AltGr).toBe('‍');
    const back = parseOpenBanglaLayout(json);
    expect(four(back.map)).toEqual(four(map));
    expect(back.map.Numpad1).toEqual(['১']);
  });
  it('Keyman source: one rule per filled key and layer, characters as U+XXXX', () => {
    const kmn = writeKeymanSource(map, meta, 'pronotes_test');
    expect(kmn).toContain("store(&NAME) 'ProNotes Test'");
    expect(kmn).toContain("store(&LAYOUTFILE) 'pronotes_test.keyman-touch-layout'");
    expect(kmn).toContain('+ [K_Q] > U+0999');
    expect(kmn).toContain('+ [RALT K_Q] > U+0995 U+09CD U+09B7');
    expect(kmn).toContain('+ [SHIFT RALT K_Q] > U+200D');
    expect(kmn).toContain('+ [K_NP1] > U+09E7');
    const touch = JSON.parse(writeKeymanTouchLayout(map, { phone: 'full' }));
    expect(touch.phone.layer.map((l: { id: string }) => l.id)).toEqual(['default', 'shift', 'rightalt', 'rightalt-shift']);
    expect(touch.phone.layer[2].row[1].key[0]).toEqual({ id: 'K_Q', text: 'ক্ষ' });
    expect(writeKeymanPackage(meta, 'pronotes_test')).toContain('<ID>pronotes_test</ID>');
    expect(keymanId('আমার লেআউট 2')).toBe('kb_2');
    expect(keymanId('My Layout!')).toBe('my_layout');
  });
  it('split for the iPad, cut like ProNotes\' own, the anna-ganda signs in the gap; the phone whole (decisions.md 108)', () => {
    const t = JSON.parse(writeKeymanTouchLayout(map, { split: true, anna: true, phone: 'full' }));
    const ids = (r: { key: { id: string }[] }) => r.key.map((k) => k.id);
    const row0 = ids(t.tablet.layer[0].row[0]);
    expect(row0.slice(6, 12)).toEqual(['K_6', 'U_09F4', 'U_09F5', 'U_09F6', 'U_09F7_09F9', 'K_7']);
    const row1 = ids(t.tablet.layer[0].row[1]);
    expect(row1[row1.indexOf('K_T') + 1]).toBe('U_09F7_09F4'); // 5 annas after T, then Y
    expect(ids(t.tablet.layer[0].row[3])[0]).toBe('K_SHIFT');
    expect(ids(t.tablet.layer[0].row[4])).toEqual(['T_ALTGR', 'K_LOPT', 'K_SPACE', 'U_09FB', 'U_09F9', 'U_0020', 'K_ENTER']);
    expect(ids(t.phone.layer[0].row[0])).not.toContain('U_09F4');
    const blank = JSON.parse(writeKeymanTouchLayout(map, { split: true, phone: 'full' }));
    expect(blank.tablet.layer[0].row[0].key[7]).toMatchObject({ sp: 10, width: 400 });
    expect(writeKeymanSource(map, meta)).toContain("store(&VERSION) '15.0'");
  });
  it('the phone like ProNotes\' own: letters 10 · 10 · 9 · ⇧7⌫, the sign pages, AltGr on a long press (decisions.md 109)', () => {
    const t = JSON.parse(writeKeymanTouchLayout(map, {}));
    type L = { id: string; row: { key: { id: string; text: string; nextlayer?: string; sk?: { text: string; layer: string }[] }[] }[] };
    const L = (id: string) => (t.phone.layer as L[]).find((l) => l.id === id)!;
    expect((t.phone.layer as L[]).map((l) => l.id)).toEqual(['default', 'shift', 'numeric', 'symbol', 'marks', 'rightalt', 'rightalt-shift']);
    expect(L('default').row.map((r) => r.key.length)).toEqual([10, 10, 9, 9, 4]);
    expect(L('default').row[4].key.map((k) => k.id)).toEqual(['T_NUM', 'K_LOPT', 'K_SPACE', 'K_ENTER']);
    expect(L('default').row[1].key[0].sk).toEqual([{ id: 'K_Q', text: 'ক্ষ', layer: 'rightalt' }, { id: 'K_Q', text: '\u200d', layer: 'rightalt-shift' }]);
    // ১২৩: the anna-ganda signs, the iPhone's marks with ৻, then #+= (held: the owner's signs) . , ? ! ' ⌫
    expect(L('numeric').row[0].key[0].text).toBe('৴');
    expect(L('numeric').row[1].key.map((k) => k.text).join(' ')).toBe('- / : ; ( ) ৳ ৻ @ "');
    expect(L('numeric').row[2].key[0]).toMatchObject({ id: 'T_SYM', nextlayer: 'symbol', sk: [{ nextlayer: 'marks' }] });
    expect(L('symbol').row[0].key.map((k) => k.text).join('')).toBe('[]{}#%^*+=');
    expect(L('marks').row[0].key[0].text).toBe('✓');
    // a sign page cell emptied is no key; a key left off the touch keyboards is gone from both
    const pages = defaultPhonePages(map);
    pages.sym1[1][7] = '';
    const t2 = JSON.parse(writeKeymanTouchLayout(map, { pages, hidden: ['KeyQ'] }));
    expect(t2.phone.layer[2].row[1].key).toHaveLength(9);
    expect(JSON.stringify(t2.phone.layer[0])).not.toContain('"K_Q"');
    // the iPad split from these same pages, exactly ProNotes' split: 1–5 | signs | 6–0
    const s = JSON.parse(writeKeymanTouchLayout(map, { split: true, anna: true }));
    expect(s.tablet.layer[0].row[0].key.map((k: { id: string }) => k.id)).toEqual(['K_1', 'K_2', 'K_3', 'K_4', 'K_5', 'T_GAP0', 'U_09F4', 'U_09F5', 'U_09F6', 'U_09F7_09F9', 'T_GAP1', 'K_6', 'K_7', 'K_8', 'K_9', 'K_0']);
    expect(s.tablet.layer[0].row[2].key.slice(0, 5).map((k: { id: string }) => k.id)).toEqual(['K_A', 'K_S', 'K_D', 'K_F', 'T_GAP4']);
    expect(s.tablet.layer[0].row[4].key.map((k: { id: string }) => k.id)).toEqual(['T_NUM', 'K_LOPT', 'K_SPACE', 'T_GAP8', 'U_09FB', 'U_09F9', 'T_GAP9', 'U_0020', 'K_ENTER']);
  });
  it('an empty key types nothing on a computer (not the English letter)', () => {
    const kmn = writeKeymanSource({ KeyQ: ['ঙ'] }, meta);
    expect(kmn).toContain('+ [SHIFT K_Q] > nul');
    expect(kmn).toContain('+ [K_W] > nul');
    expect(kmn).not.toContain('[RALT K_W] > nul');
  });
  it('the package Keyman\'s compiler built from these files opens in ProNotes with the same keys', async () => {
    // tests/fixtures/kmx/generated_pronotes.kmp: kmc 18 built it from writeKeymanSource/TouchLayout/Package(PRO_NOTES_LAYOUT)
    const buf = fs.readFileSync(path.join(__dirname, '../fixtures/kmx/generated_pronotes.kmp'));
    const [l] = await readLayoutFile(new File([buf], 'generated_pronotes.kmp'));
    expect(l.name).toBe('ProNotes Test');
    for (const c of LAYOUT_KEYS) for (const i of [0, 1, 2]) expect([c, i, l.map[c]?.[i] ?? '']).toEqual([c, i, PRO_NOTES_LAYOUT.map[c]?.[i] ?? '']);
  });
});
