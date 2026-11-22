// The layout maker's .kmp button (decisions.md 111): Keyman's own compiler, run on files in memory.
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { buildKmp } from '../../apps-site/layout/kmp';
import { PRO_NOTES_LAYOUT, type LayoutMap } from '../../src/bornona-engine/layouts';
import { keymanId, writeKeymanSource, writeKeymanTouchLayout, writeKeymanPackage, type TouchOptions } from '../../src/bornona-engine/writers';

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
});
