// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import { editorExtensions, recognise, ruled, strokePath, strokeNear, parseStrokes, outlinePath, filled, type Stroke } from '../../src/editor';

const circle = (cx: number, cy: number, r: number, n = 40) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]).flat();
const path = (...pts: number[][]) => {
  const out: number[] = [];
  for (let i = 1; i < pts.length; i++) for (let k = 0; k < 10; k++) out.push(pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / 10, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / 10);
  out.push(...pts[pts.length - 1]);
  return out;
};

describe('Draw (decisions.md 165)', () => {
  it('ink to shape: a box, a ring, a triangle, a line; a scribble stays as drawn', () => {
    expect(recognise(path([10, 10], [110, 12], [112, 80], [9, 78], [11, 11]))).toMatchObject({ s: 'rect' });
    expect(recognise(circle(100, 100, 50))).toMatchObject({ s: 'ellipse', p: [100, 100, 50, 50] });
    expect(recognise(path([50, 10], [100, 90], [5, 90], [50, 12]))).toMatchObject({ s: 'poly' });
    expect(recognise(path([0, 0], [100, 52]))).toMatchObject({ s: 'line', p: [0, 0, 100, 52] });
    expect(recognise(path([0, 0], [30, 60], [60, 0], [90, 60], [120, 0]))).toBeNull();
  });
  it('the ruler keeps a stroke straight, in steps of 15°; the eraser finds strokes near; paths', () => {
    const [x0, y0, x, y] = ruled(0, 0, 100, 3);
    expect([x0, y0, Math.round(x), Math.round(y)]).toEqual([0, 0, 100, 0]);
    const r = ruled(0, 0, 50, 52);
    expect(Math.round((Math.atan2(r[3], r[2]) * 180) / Math.PI)).toBe(45);
    const s: Stroke = { t: 'pen', c: '#000', w: 3, p: [0, 0, 100, 0] };
    expect(strokeNear(s, 50, 4, 3)).toBe(true);
    expect(strokeNear(s, 50, 20, 3)).toBe(false);
    expect(strokeNear({ ...s, s: 'rect', p: [10, 10, 50, 50] }, 35, 35, 3)).toBe(false); // inside a box, not on its line
    expect(strokePath({ ...s, s: 'rect', p: [10, 10, 50, 40] })).toBe('M10 10h50v40h-50Z');
    expect(strokePath({ ...s, p: [0, 0, 10, 10, 20, 0] })).toBe('M0 0Q10 10 15 5L20 0');
    // an Apple Pencil: wider where pressed harder (a filled outline)
    const light = outlinePath([0, 0, 50, 0, 100, 0], [0.1, 0.1, 0.1], 4), hard = outlinePath([0, 0, 50, 0, 100, 0], [1, 1, 1], 4);
    const ys = (d: string) => Math.max(...[...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Math.abs(Number(m[0]))).filter((v) => v < 20));
    expect(ys(hard)).toBeGreaterThan(ys(light) * 2);
    expect(filled({ ...s, pr: [0.5, 0.5] })).toBe(true);
    expect(filled({ ...s, s: 'line', pr: [0.5, 0.5] })).toBe(false);
  });
});

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });
it('a drawing box in the text, kept through HTML as an SVG picture; cleared; not part of the text', () => {
  const el = document.createElement('div');
  document.body.appendChild(el);
  ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }), content: '<p>above</p>' });
  ed.commands.setTextSelection(6);
  ed.commands.insertDrawing({ h: 200 });
  let pos = -1;
  ed.state.doc.forEach((n, p) => { if (n.type.name === 'drawing') pos = p; });
  expect(pos).toBe(7); // after the paragraph: the caret was at its end
  const strokes = JSON.stringify([{ t: 'pen', c: '#d32f2f', w: 3, p: [10, 10, 90, 90] }]);
  ed.chain().command(({ tr }) => { tr.setNodeMarkup(pos, undefined, { ...tr.doc.nodeAt(pos)!.attrs, strokes }); return true; }).run();
  const html = ed.getHTML();
  expect(html).toContain('<svg viewBox="0 0 600 200"');
  expect(html).toContain('stroke="#d32f2f"');
  ed.commands.setContent(html);
  let back = '';
  ed.state.doc.forEach((n) => { if (n.type.name === 'drawing') back = n.attrs.strokes; });
  expect(parseStrokes(back)).toHaveLength(1);
  ed.chain().setNodeSelection(7).clearDrawing().run();
  ed.state.doc.forEach((n) => { if (n.type.name === 'drawing') back = n.attrs.strokes; });
  expect(back).toBe('[]');
  expect(ed.getText().trim()).toBe('above');
});
