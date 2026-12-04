// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { dxfToSvg, parseDxf } from '../../src/import/dxf';
import { epsiBitmap, epsPostScript } from '../../src/import/eps';

const dxf = (body: string) => ['0', 'SECTION', '2', 'TABLES', '0', 'LAYER', '2', 'HIDDEN', '62', '-7', '70', '0', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '2', 'TREE', '10', '0', '20', '0', '0', 'CIRCLE', '8', '0', '10', '0', '20', '0', '40', '1', '0', 'ENDBLK',
  '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', body, '0', 'ENDSEC', '0', 'EOF'].join('\n');

describe('AutoCAD DXF → SVG (decisions.md 174)', () => {
  it('draws lines, polylines, arcs, text and blocks; leaves hidden layers and unknown things out', () => {
    const body = ['0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '100', '21', '50',
      '0', 'LWPOLYLINE', '8', '0', '90', '3', '70', '1', '10', '0', '20', '0', '10', '10', '20', '0', '42', '1', '10', '10', '20', '10',
      '0', 'ARC', '8', '0', '62', '1', '10', '50', '20', '50', '40', '5', '50', '0', '51', '90',
      '0', 'TEXT', '8', '0', '10', '5', '20', '5', '40', '2', '1', 'দাগ ১২৩',
      '0', 'INSERT', '8', '0', '2', 'TREE', '10', '200', '20', '0', '41', '2', '42', '2',
      '0', 'LINE', '8', 'HIDDEN', '10', '0', '20', '0', '11', '-500', '21', '-500',
      '0', '3DSOLID', '8', '0'].join('\n');
    const d = dxfToSvg(dxf(body));
    expect(d.entities).toBe(6);
    expect(d.skipped).toEqual(['3DSOLID']);
    expect(d.svg).toContain('দাগ ১২৩');
    expect(d.svg).toContain('stroke="#e00000"');
    // the block was placed at x 200 with scale 2: the drawing reaches x 202
    expect(d.width).toBeCloseTo(202, 0);
    // the hidden layer's line (to -500) is not drawn
    expect(d.svg).not.toContain('-500');
    expect(parseDxf(dxf(body)).layers.get('HIDDEN')!.off).toBe(true);
  });
});

describe('EPS preview (decisions.md 174)', () => {
  it('reads an EPSI bitmap; finds the PostScript after a DOS EPS header', () => {
    const ps = '%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 8 2\n%%BeginPreview: 8 2 1 2\n% F0\n% 00\n%%EndPreview\nshowpage\n';
    const b = epsiBitmap(ps)!;
    expect([b.width, b.height]).toEqual([8, 2]);
    // mostly white page: the black pixels are the four 1-bits
    const dark = [...Array(16).keys()].filter((i) => b.rgba[i * 4] < 128).length;
    expect(dark).toBe(4);
    const head = new Uint8Array(30);
    const dv = new DataView(head.buffer);
    dv.setUint32(0, 0xc5d0d3c6, false); dv.setUint32(4, 30, true); dv.setUint32(8, ps.length, true);
    const all = new Uint8Array(30 + ps.length); all.set(head); all.set(new TextEncoder().encode(ps), 30);
    expect(epsPostScript(all.buffer)).toBe(ps);
  });
});
