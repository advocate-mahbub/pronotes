/**
 * Draw tab (decisions.md 165): a drawing box in the text (it moves with the text, prints, and goes into Word as a
 * picture) to draw in with a finger, a mouse or an Apple Pencil — pen, pencil, highlighter, eraser; a ruler that
 * makes every stroke straight; "ink to shape" that turns a rough box, ring, triangle or line into a neat one; a
 * grid to draw by (on screen only). An Apple Pencil draws thicker where it presses harder. Each stroke is one step for Undo. With an Apple Pencil in use, fingers scroll
 * and only the Pencil draws (palm rejection).
 *
 * The strokes are kept on the box (`strokes`, JSON) in the box's own coordinates (`w` × `h`), so the drawing
 * scales with the page.
 */
import { Node, mergeAttributes } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

export type DrawTool = 'pen' | 'pencil' | 'highlighter' | 'eraser';
export type ShapeKind = 'line' | 'rect' | 'ellipse' | 'poly';
/** One stroke: a tool, a colour, a width, its points (x, y pairs), or a recognised shape. */
export interface Stroke { t: 'pen' | 'pencil' | 'highlighter'; c: string; w: number; p: number[]; s?: ShapeKind; /** an Apple Pencil's pressure at each point (0–1): the line is thicker where it pressed harder */ pr?: number[] }

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    drawing: {
      /** Puts a drawing box before the block at the caret (or after it, when the caret is at its end). */
      insertDrawing: (o?: { h?: number }) => ReturnType;
      /** Takes every stroke out of the selected box. */
      clearDrawing: () => ReturnType;
    };
  }
}

// ---------- the tools (one set for the whole app, set by the Draw tab) ----------

export interface DrawState { tool: DrawTool | null; color: string; size: number; ruler: boolean; shapes: boolean }
let state: DrawState = { tool: null, color: '#1f3b73', size: 3, ruler: false, shapes: false };
const listeners = new Set<() => void>();
export const drawState = () => state;
export function setDraw(patch: Partial<DrawState>) {
  state = { ...state, ...patch };
  listeners.forEach((f) => f());
}
export const onDraw = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** An Apple Pencil (or another pen) has drawn: from now on fingers scroll instead of drawing. */
let penSeen = false;

// ---------- geometry ----------

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
/** distance from a point to a segment */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return dist(px, py, ax + t * dx, ay + t * dy);
}
/** Ramer–Douglas–Peucker: the corners of a stroke */
function simplify(p: number[], eps: number): number[] {
  if (p.length <= 4) return p;
  const n = p.length / 2;
  let max = 0, at = 0;
  for (let i = 1; i < n - 1; i++) {
    const d = segDist(p[2 * i], p[2 * i + 1], p[0], p[1], p[p.length - 2], p[p.length - 1]);
    if (d > max) { max = d; at = i; }
  }
  if (max <= eps) return [p[0], p[1], p[p.length - 2], p[p.length - 1]];
  const a = simplify(p.slice(0, 2 * at + 2), eps), b = simplify(p.slice(2 * at), eps);
  return [...a.slice(0, -2), ...b];
}
const pathLength = (p: number[]) => { let l = 0; for (let i = 2; i < p.length; i += 2) l += dist(p[i - 2], p[i - 1], p[i], p[i + 1]); return l; };
const bbox = (p: number[]) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};

/** "Ink to shape": a stroke as a neat line, box, ring or triangle, or null when it is none of these. */
export function recognise(p: number[]): { s: ShapeKind; p: number[] } | null {
  if (p.length < 8) return null;
  const b = bbox(p);
  const size = Math.hypot(b.w, b.h);
  if (size < 12) return null;
  const len = pathLength(p);
  const closed = dist(p[0], p[1], p[p.length - 2], p[p.length - 1]) < size * 0.25;
  if (!closed) {
    const straight = dist(p[0], p[1], p[p.length - 2], p[p.length - 1]);
    return straight > len * 0.92 ? { s: 'line', p: [p[0], p[1], p[p.length - 2], p[p.length - 1]] } : null;
  }
  const corners = simplify(p, size * 0.08);
  // a closed simplification repeats its first point at the end
  const k = corners.length / 2 - (dist(corners[0], corners[1], corners[corners.length - 2], corners[corners.length - 1]) < size * 0.25 ? 1 : 0);
  if (k === 3) return { s: 'poly', p: corners.slice(0, 6) };
  if (k === 4) {
    // a box: when its sides run along the axes, a true rectangle on the bounding box
    const c = corners.slice(0, 8);
    let axis = true;
    for (let i = 0; i < 4; i++) {
      const ax = c[2 * i], ay = c[2 * i + 1], bx = c[(2 * i + 2) % 8], by = c[(2 * i + 3) % 8];
      const ang = (Math.abs(Math.atan2(by - ay, bx - ax)) * 180) / Math.PI;
      if (Math.min(ang % 90, 90 - (ang % 90)) > 15) axis = false;
    }
    return axis ? { s: 'rect', p: [b.x0, b.y0, b.w, b.h] } : { s: 'poly', p: c };
  }
  // a round closed stroke: its length is near an ellipse's
  const ra = b.w / 2, rb = b.h / 2;
  const ell = Math.PI * (3 * (ra + rb) - Math.sqrt((3 * ra + rb) * (ra + 3 * rb))); // Ramanujan
  if (k >= 5 && len < ell * 1.35) return { s: 'ellipse', p: [b.x0 + b.w / 2, b.y0 + b.h / 2, b.w / 2, b.h / 2] };
  return null;
}

/** With the ruler: the stroke is a straight line from where it began, its angle in steps of 15°. */
export function ruled(x0: number, y0: number, x: number, y: number): number[] {
  const len = dist(x0, y0, x, y);
  const step = Math.PI / 12;
  const a = Math.round(Math.atan2(y - y0, x - x0) / step) * step;
  return [x0, y0, x0 + Math.cos(a) * len, y0 + Math.sin(a) * len];
}

/** The SVG path of a stroke: smooth curves through its points, or the shape. */
export function strokePath(s: Stroke): string {
  const p = s.p, r = (v: number) => Math.round(v * 10) / 10;
  if (s.s === 'rect') return `M${r(p[0])} ${r(p[1])}h${r(p[2])}v${r(p[3])}h${r(-p[2])}Z`;
  if (s.s === 'ellipse') return `M${r(p[0] - p[2])} ${r(p[1])}a${r(p[2])} ${r(p[3])} 0 1 0 ${r(2 * p[2])} 0a${r(p[2])} ${r(p[3])} 0 1 0 ${r(-2 * p[2])} 0Z`;
  if (s.s === 'poly') { let d = `M${r(p[0])} ${r(p[1])}`; for (let i = 2; i < p.length; i += 2) d += `L${r(p[i])} ${r(p[i + 1])}`; return d + 'Z'; }
  if (p.length === 2) return `M${r(p[0])} ${r(p[1])}l0.01 0`;
  if (s.s === 'line' || p.length === 4) return `M${r(p[0])} ${r(p[1])}L${r(p[p.length - 2])} ${r(p[p.length - 1])}`;
  let d = `M${r(p[0])} ${r(p[1])}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${r(p[i])} ${r(p[i + 1])} ${r((p[i] + p[i + 2]) / 2)} ${r((p[i + 1] + p[i + 3]) / 2)}`;
  return d + `L${r(p[p.length - 2])} ${r(p[p.length - 1])}`;
}
/**
 * A pressed stroke (Apple Pencil) as a filled outline: each point as wide as it was pressed, round ends.
 * `w` is the width at an ordinary press (0.5).
 */
export function outlinePath(p: number[], pr: number[], w: number): string {
  const n = p.length / 2, r = (v: number) => Math.round(v * 10) / 10;
  const half = (i: number) => (w * (0.35 + 1.3 * Math.max(0, Math.min(1, pr[i] ?? 0.5)))) / 2;
  if (n < 2) { const h = half(0); return `M${r(p[0] - h)} ${r(p[1])}a${r(h)} ${r(h)} 0 1 0 ${r(2 * h)} 0a${r(h)} ${r(h)} 0 1 0 ${r(-2 * h)} 0Z`; }
  const L: number[] = [], R: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let tx = p[2 * b] - p[2 * a], ty = p[2 * b + 1] - p[2 * a + 1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    const h = half(i);
    L.push(p[2 * i] - ty * h, p[2 * i + 1] + tx * h);
    R.push(p[2 * i] + ty * h, p[2 * i + 1] - tx * h);
  }
  const side = (q: number[]) => {
    let d = '';
    for (let i = 2; i < q.length - 2; i += 2) d += `Q${r(q[i])} ${r(q[i + 1])} ${r((q[i] + q[i + 2]) / 2)} ${r((q[i + 1] + q[i + 3]) / 2)}`;
    return d + `L${r(q[q.length - 2])} ${r(q[q.length - 1])}`;
  };
  const rev = (q: number[]) => { const o: number[] = []; for (let i = q.length - 2; i >= 0; i -= 2) o.push(q[i], q[i + 1]); return o; };
  const he = half(n - 1), hs = half(0);
  const Rr = rev(R);
  return `M${r(L[0])} ${r(L[1])}` + side(L) + `A${r(he)} ${r(he)} 0 0 1 ${r(Rr[0])} ${r(Rr[1])}` + side(Rr) + `A${r(hs)} ${r(hs)} 0 0 1 ${r(L[0])} ${r(L[1])}Z`;
}
/** A stroke drawn as a filled outline (pressed with a Pencil), rather than a line of one width. */
export const filled = (s: Stroke) => !!s.pr?.length && !s.s && s.t !== 'highlighter';

/** How a stroke's tool looks: width, opacity, ends. */
export function strokeStyle(s: Stroke): { width: number; opacity: number; cap: 'round' | 'square' } {
  if (s.t === 'highlighter') return { width: s.w * 4, opacity: 0.35, cap: 'square' };
  if (s.t === 'pencil') return { width: Math.max(1, s.w * 0.7), opacity: 0.75, cap: 'round' };
  return { width: s.w, opacity: 1, cap: 'round' };
}
/** Does a stroke pass within `r` of a point (the eraser)? */
export function strokeNear(s: Stroke, x: number, y: number, r: number): boolean {
  const p = s.s === 'rect' ? [s.p[0], s.p[1], s.p[0] + s.p[2], s.p[1], s.p[0] + s.p[2], s.p[1] + s.p[3], s.p[0], s.p[1] + s.p[3], s.p[0], s.p[1]]
    : s.s === 'ellipse' ? Array.from({ length: 25 }, (_, i) => [s.p[0] + s.p[2] * Math.cos((i / 24) * 2 * Math.PI), s.p[1] + s.p[3] * Math.sin((i / 24) * 2 * Math.PI)]).flat()
    : s.s === 'poly' ? [...s.p, s.p[0], s.p[1]] : s.p;
  const rr = r + strokeStyle(s).width / 2;
  if (p.length === 2) return dist(x, y, p[0], p[1]) <= rr;
  for (let i = 2; i < p.length; i += 2) if (segDist(x, y, p[i - 2], p[i - 1], p[i], p[i + 1]) <= rr) return true;
  return false;
}

export const parseStrokes = (v: unknown): Stroke[] => { try { const a = JSON.parse(String(v || '[]')); return Array.isArray(a) ? a : []; } catch { return []; } };

const SVG = 'http://www.w3.org/2000/svg';
function strokeEl(s: Stroke): SVGPathElement {
  const el = document.createElementNS(SVG, 'path');
  const st = strokeStyle(s);
  if (filled(s)) {
    el.setAttribute('d', outlinePath(s.p, s.pr!, st.width));
    el.setAttribute('fill', s.c);
    if (st.opacity < 1) el.setAttribute('fill-opacity', String(st.opacity));
    return el;
  }
  el.setAttribute('d', strokePath(s));
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', s.c);
  el.setAttribute('stroke-width', String(st.width));
  el.setAttribute('stroke-linecap', st.cap);
  el.setAttribute('stroke-linejoin', 'round');
  if (st.opacity < 1) el.setAttribute('stroke-opacity', String(st.opacity));
  if (s.t === 'highlighter') el.setAttribute('class', 'hl');
  return el;
}

/** The box on the page: draws when a tool is chosen, otherwise is selected like a picture (and resized by its grip). */
class DrawingView {
  dom: HTMLElement;
  private svg: SVGSVGElement;
  private node: PMNode;
  private off: () => void;
  constructor(node: PMNode, private view: EditorView, private getPos: () => number | undefined) {
    this.node = node;
    this.dom = document.createElement('div');
    this.dom.className = 'drawing';
    this.dom.contentEditable = 'false';
    this.dom.setAttribute('data-testid', 'drawing');
    this.svg = document.createElementNS(SVG, 'svg');
    this.dom.appendChild(this.svg);
    const grip = document.createElement('span');
    grip.className = 'drawing-grip';
    grip.setAttribute('data-testid', 'drawing-grip');
    grip.title = 'টেনে বক্স বড়-ছোট করুন';
    this.dom.appendChild(grip);
    this.render();
    this.off = onDraw(() => this.mode());
    this.mode();
    this.svg.addEventListener('pointerdown', (e) => this.down(e));
    grip.addEventListener('pointerdown', (e) => this.resize(e));
  }
  private mode() { this.dom.classList.toggle('inking', !!state.tool); this.dom.setAttribute('data-tool', state.tool ?? ''); }
  private render() {
    const { w, h } = this.node.attrs;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.svg.setAttribute('width', '100%');
    this.dom.style.aspectRatio = `${w} / ${h}`;
    this.svg.replaceChildren(...parseStrokes(this.node.attrs.strokes).map(strokeEl));
  }
  private at(e: PointerEvent): [number, number] {
    const r = this.svg.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * this.node.attrs.w, ((e.clientY - r.top) / r.height) * this.node.attrs.h];
  }
  private save(strokes: Stroke[], attrs: Record<string, unknown> = {}) {
    const pos = this.getPos();
    if (pos === undefined) return;
    this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, ...attrs, strokes: JSON.stringify(strokes) }));
  }
  private down(e: PointerEvent) {
    const tool = state.tool;
    if (!tool) return;
    if (e.pointerType === 'pen') penSeen = true;
    else if (e.pointerType === 'touch' && penSeen) return; // a palm or a finger while the Pencil draws: scroll
    e.preventDefault();
    e.stopPropagation();
    try { this.svg.setPointerCapture(e.pointerId); } catch { /* a pointer the browser no longer has */ }
    const strokes = parseStrokes(this.node.attrs.strokes);
    const [x0, y0] = this.at(e);
    const unit = this.node.attrs.w / Math.max(1, this.svg.getBoundingClientRect().width); // box units per screen px
    if (tool === 'eraser') {
      const gone = new Set<number>();
      const rub = (ev: PointerEvent) => {
        const [x, y] = this.at(ev);
        strokes.forEach((s, i) => { if (!gone.has(i) && strokeNear(s, x, y, 8 * unit)) { gone.add(i); (this.svg.children[i] as SVGElement | undefined)?.setAttribute('opacity', '0.15'); } });
      };
      rub(e);
      const up = () => { this.svg.removeEventListener('pointermove', rub); if (gone.size) this.save(strokes.filter((_, i) => !gone.has(i))); };
      this.svg.addEventListener('pointermove', rub);
      this.svg.addEventListener('pointerup', up, { once: true });
      this.svg.addEventListener('pointercancel', up, { once: true });
      return;
    }
    const pressed = e.pointerType === 'pen' && tool !== 'highlighter' && !state.ruler;
    const s: Stroke = { t: tool, c: state.color, w: state.size, p: [Math.round(x0), Math.round(y0)], ...(pressed ? { pr: [Math.round((e.pressure || 0.5) * 100) / 100] } : {}) };
    const live = strokeEl(s);
    this.svg.appendChild(live);
    const move = (ev: PointerEvent) => {
      const evs = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : [ev];
      for (const c of evs.length ? evs : [ev]) {
        const [x, y] = this.at(c);
        if (state.ruler) s.p = ruled(s.p[0], s.p[1], x, y).map(Math.round);
        else if (dist(x, y, s.p[s.p.length - 2], s.p[s.p.length - 1]) >= 1.5 * unit) {
          s.p.push(Math.round(x), Math.round(y));
          s.pr?.push(Math.round((c.pressure || 0.5) * 100) / 100);
        }
      }
      live.setAttribute('d', filled(s) ? outlinePath(s.p, s.pr!, strokeStyle(s).width) : strokePath(s));
    };
    const up = () => {
      this.svg.removeEventListener('pointermove', move);
      if (state.shapes && !state.ruler && s.t !== 'highlighter') {
        const shape = recognise(s.p);
        if (shape) { s.s = shape.s; s.p = shape.p.map((v) => Math.round(v)); delete s.pr; }
      }
      this.save([...strokes, s]);
    };
    this.svg.addEventListener('pointermove', move);
    this.svg.addEventListener('pointerup', up, { once: true });
    this.svg.addEventListener('pointercancel', up, { once: true });
  }
  /** the grip: the box taller or shorter (its width is the text's) */
  private resize(e: PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    const grip = e.currentTarget as HTMLElement;
    grip.setPointerCapture(e.pointerId);
    const r = this.svg.getBoundingClientRect();
    const k = this.node.attrs.w / r.width;
    const y0 = e.clientY, h0 = this.node.attrs.h;
    let h = h0;
    const move = (ev: PointerEvent) => { h = Math.max(80, Math.min(2000, Math.round(h0 + (ev.clientY - y0) * k))); this.dom.style.aspectRatio = `${this.node.attrs.w} / ${h}`; };
    const up = () => { grip.removeEventListener('pointermove', move); if (h !== h0) this.save(parseStrokes(this.node.attrs.strokes), { h }); };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up, { once: true });
  }
  update(node: PMNode) {
    if (node.type !== this.node.type) return false;
    const changed = node.attrs !== this.node.attrs;
    this.node = node;
    if (changed) this.render();
    return true;
  }
  selectNode() { this.dom.classList.add('ProseMirror-selectednode'); }
  deselectNode() { this.dom.classList.remove('ProseMirror-selectednode'); }
  stopEvent(e: Event) {
    // while a tool is chosen, every touch on the box is drawing, not the editor's
    if (e.type.startsWith('pointer') || e.type.startsWith('touch') || e.type.startsWith('mouse')) return !!state.tool || (e.target as HTMLElement).classList?.contains('drawing-grip');
    return false;
  }
  ignoreMutation() { return true; }
  destroy() { this.off(); }
}

export const Drawing = Node.create({
  name: 'drawing',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    return {
      w: { default: 600, parseHTML: (el) => Number(el.getAttribute('data-w')) || 600, renderHTML: (a) => ({ 'data-w': String(a.w) }) },
      h: { default: 300, parseHTML: (el) => Number(el.getAttribute('data-h')) || 300, renderHTML: (a) => ({ 'data-h': String(a.h) }) },
      strokes: { default: '[]', parseHTML: (el) => el.getAttribute('data-strokes') || '[]', renderHTML: (a) => ({ 'data-strokes': a.strokes }) },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-drawing]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    // copies and HTML files: the drawing as an SVG picture
    const paths = parseStrokes(node.attrs.strokes).map((s) => {
      const st = strokeStyle(s);
      if (filled(s)) return ['http://www.w3.org/2000/svg path', { d: outlinePath(s.p, s.pr!, st.width), fill: s.c, ...(st.opacity < 1 ? { 'fill-opacity': String(st.opacity) } : {}) }];
      return ['http://www.w3.org/2000/svg path', { d: strokePath(s), fill: 'none', stroke: s.c, 'stroke-width': String(st.width), 'stroke-linecap': st.cap, 'stroke-linejoin': 'round', ...(st.opacity < 1 ? { 'stroke-opacity': String(st.opacity) } : {}) }];
    });
    return ['div', mergeAttributes(HTMLAttributes, { 'data-drawing': '', class: 'drawing' }),
      ['http://www.w3.org/2000/svg svg', { viewBox: `0 0 ${node.attrs.w} ${node.attrs.h}`, width: '100%' }, ...paths]];
  },
  renderText() {
    return '';
  },
  addNodeView() {
    return ({ node, view, getPos }) => new DrawingView(node as PMNode, view, getPos as () => number | undefined);
  },
  addCommands() {
    return {
      insertDrawing: (o = {}) => ({ state: st, tr, dispatch }) => {
        const $f = st.selection.$from;
        let at = $f.depth >= 1 ? $f.before(1) : 0;
        // the caret at the end of a block: the box goes after it
        if ($f.depth >= 1 && $f.parentOffset === $f.parent.content.size && $f.parent.content.size > 0) at = $f.after(1);
        const node = st.schema.nodes.drawing.create({ h: o.h ?? 300 });
        if (dispatch) {
          tr.insert(at, node);
          tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView();
          dispatch(tr);
        }
        return true;
      },
      clearDrawing: () => ({ state: st, tr, dispatch }) => {
        const s = st.selection;
        if (!(s instanceof NodeSelection) || s.node.type.name !== 'drawing') return false;
        if (dispatch) dispatch(tr.setNodeMarkup(s.from, undefined, { ...s.node.attrs, strokes: '[]' }));
        return true;
      },
    };
  },
});

/** A drawing as a PNG picture (for Word): its strokes painted on a canvas, `scale` × its size. Browser only. */
export async function drawingPng(attrs: { w: number; h: number; strokes: string }, scale = 2): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Path2D === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = Math.round(attrs.w * scale);
  c.height = Math.round(attrs.h * scale);
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(scale, scale);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, attrs.w, attrs.h);
  for (const s of parseStrokes(attrs.strokes)) {
    const st = strokeStyle(s);
    g.globalAlpha = st.opacity;
    g.globalCompositeOperation = s.t === 'highlighter' ? 'multiply' : 'source-over';
    if (filled(s)) { g.fillStyle = s.c; g.fill(new Path2D(outlinePath(s.p, s.pr!, st.width))); continue; }
    g.strokeStyle = s.c;
    g.lineWidth = st.width;
    g.lineCap = st.cap;
    g.lineJoin = 'round';
    g.stroke(new Path2D(strokePath(s)));
  }
  try { return c.toDataURL('image/png'); } catch { return null; }
}
