// The layout maker's .kmp button (decisions.md 111): Keyman's own compiler, run on files in memory.
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { buildKmp } from '../../apps-site/layout/kmp';
import { PRO_NOTES_LAYOUT, type LayoutMap } from '../../src/bornona-engine/layouts';
import { keymanId, PHONE_LETTER_ROWS, writeKeymanSource, writeKeymanTouchLayout, writeKeymanPackage, type TouchOptions } from '../../src/bornona-engine/writers';

const map: LayoutMap = PRO_NOTES_LAYOUT.map;
const meta = { name: 'Naba Test', developer: 'Mahbubur Rahman', version: '1.0.0', comment: '' };
const id = keymanId(meta.name);
const sources = (o: TouchOptions) => ({ kmn: writeKeymanSource(map, meta, id), touch: writeKeymanTouchLayout(map, o), kps: writeKeymanPackage(meta, id) });

describe('the .kmp made in the page', () => {
  for (const [name, o] of [['phone like ProNotes', {}], ['iPad split with anna', { split: true, anna: true }], ['the full phone', { phone: 'full' }]] as const) {
    it(`builds a whole package: ${name}`, async () => {
      const r = await buildKmp(id, sources(o as TouchOptions));
      expect(r.ok, JSON.stringify(r.messages)).toBe(true);
      if (!r.ok) return;
      const zip = await JSZip.loadAsync(r.kmp);
      expect(Object.keys(zip.files).sort()).toEqual(['kmp.inf', 'kmp.json', `${id}.js`, `${id}.kmx`]);
      const kmx = await zip.file(`${id}.kmx`)!.async('uint8array');
      expect(String.fromCharCode(...kmx.subarray(0, 4))).toBe('KXTS');
      const js = await zip.file(`${id}.js`)!.async('string');
      expect(js).toContain(`Keyboard_${id}`);
      expect(js).toContain('"phone"');
      const info = JSON.parse(await zip.file('kmp.json')!.async('string'));
      expect(info.keyboards[0]).toMatchObject({ id, name: meta.name });
    }, 30_000);
  }

  it('says what is wrong instead of making a broken file', async () => {
    const s = sources({});
    const r = await buildKmp(id, { ...s, kmn: s.kmn.replace(/^begin Unicode.*$/m, 'begin Unicode > use(nowhere)') });
    expect(r.ok).toBe(false);
    expect(r.messages.length).toBeGreaterThan(0);
  }, 30_000);

  // decisions.md 112: the phone's own letters and rows, checked by Keyman's own compiler
  it('a key typing something else on the phone, and rows of the owner\'s own', async () => {
    const rows = PHONE_LETTER_ROWS.map((r) => [...r]);
    rows[1] = rows[1].filter((c) => c !== 'KeyQ');           // ং off the Q row …
    rows[3].push('KeyQ');                                      // … to the end of the bottom row
    rows[2] = [];                                              // an emptied row keeps its place
    const o: TouchOptions = { split: true, anna: true, rows, text: { KeyW: ['ক্ষ', '', 'U'], KeyE: ['', 'ঐ'] } };
    const touch = JSON.parse(writeKeymanTouchLayout(map, o));
    const def = touch.phone.layer.find((l: { id: string }) => l.id === 'default');
    const ids = (r: number) => def.row[r].key.map((k: { id: string }) => k.id);
    expect(ids(1)).not.toContain('K_Q');
    expect(ids(3).slice(-2)).toEqual(['K_Q', 'K_BKSP']);
    expect(ids(2)).toEqual(['T_EMPTY3']);
    const w = def.row[1].key.find((k: { text: string }) => k.text === 'ক্ষ');
    expect(w.id).toBe('U_0995_09CD_09B7');
    expect(w.sk).toEqual([{ id: 'U_0055', text: 'U' }]);           // the long press: the phone's own too
    const shift = touch.phone.layer.find((l: { id: string }) => l.id === 'shift');
    expect(shift.row[1].key.find((k: { id: string }) => k.id === 'U_0990').text).toBe('ঐ');
    expect(shift.row[1].key.find((k: { id: string }) => k.id === 'K_W').text).toBe(map.KeyW[1]); // Shift kept the computer's
    // the computer keyboard (.kmn) is untouched
    expect(writeKeymanSource(map, meta, id)).not.toContain('ক্ষ');
    const r = await buildKmp(id, { kmn: writeKeymanSource(map, meta, id), touch: writeKeymanTouchLayout(map, o), kps: writeKeymanPackage(meta, id) });
    expect(r.ok, JSON.stringify(r.messages)).toBe(true);
    expect(r.messages).toEqual([]); // not even a warning
  }, 30_000);
});
