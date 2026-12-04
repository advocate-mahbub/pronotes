/**
 * AutoCAD drawings (decisions.md 174): a DXF (ASCII) file drawn as SVG — lines, polylines (with bulges), circles,
 * arcs, ellipses, splines (through their points), points, text and blocks placed with INSERT (position, scale,
 * rotation). Colours by AutoCAD's index (7 = black on paper). Layers that are off are left out. The SVG can be put
 * in a draft as a picture or edited in VectorCraft. DWG (AutoCAD's own format) is closed; save it as DXF first.
 */
type P = [number, number];
interface Ent { type: string; g: [number, string][] }
interface Mat { a: number; b: number; c: number; d: number; e: number; f: number }
const I: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const mul = (m: Mat, n: Mat): Mat => ({ a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d, e: m.a * n.e + m.c * n.f + m.e, f: m.b * n.e + m.d * n.f + m.f });
const ap = (m: Mat, [x, y]: P): P => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];

/** AutoCAD colour index → CSS (the first ones; others grey). */
const ACI: Record<number, string> = { 1: '#e00000', 2: '#c8b400', 3: '#00a000', 4: '#00a0b4', 5: '#0030e0', 6: '#c000c0', 7: '#000', 8: '#808080', 9: '#c0c0c0' };

export interface DxfDrawing { svg: string; width: number; height: number; entities: number; skipped: string[] }

function pairs(text: string): [number, string][] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) out.push([Number(lines[i].trim()), lines[i + 1].trim()]);
  return out;
}

export function parseDxf(text: string): { entities: Ent[]; blocks: Map<string, { base: P; ents: Ent[] }>; layers: Map<string, { color: number; off: boolean }> } {
  if (text.startsWith('AutoCAD Binary DXF')) throw new Error('binary DXF');
  const g = pairs(text);
  const entities: Ent[] = [];
  const blocks = new Map<string, { base: P; ents: Ent[] }>();
  const layers = new Map<string, { color: number; off: boolean }>();
  let section = '';
  let cur: Ent | null = null;
  let block: { name: string; base: P; ents: Ent[] } | null = null;
  const push = () => {
    if (!cur) return;
    if (section === 'ENTITIES') entities.push(cur);
    else if (section === 'BLOCKS' && block && cur.type !== 'BLOCK' && cur.type !== 'ENDBLK') block.ents.push(cur);
    else if (section === 'TABLES' && cur.type === 'LAYER') {
      const name = cur.g.find((x) => x[0] === 2)?.[1] ?? '';
      const color = Number(cur.g.find((x) => x[0] === 62)?.[1] ?? 7);
      const flags = Number(cur.g.find((x) => x[0] === 70)?.[1] ?? 0);
      layers.set(name, { color: Math.abs(color), off: color < 0 || !!(flags & 1) });
    }
    cur = null;
  };
  for (let i = 0; i < g.length; i++) {
    const [c, v] = g[i];
    if (c === 0) {
      push();
      if (v === 'SECTION') { section = g[i + 1]?.[0] === 2 ? g[i + 1][1] : ''; i++; continue; }
      if (v === 'ENDSEC') { section = ''; continue; }
      if (v === 'EOF') break;
      if (section === 'BLOCKS' && v === 'BLOCK') {
        const ent: Ent = { type: v, g: [] };
        let j = i + 1;
        for (; j < g.length && g[j][0] !== 0; j++) ent.g.push(g[j]);
        const name = ent.g.find((x) => x[0] === 2)?.[1] ?? '';
        const base: P = [Number(ent.g.find((x) => x[0] === 10)?.[1] ?? 0), Number(ent.g.find((x) => x[0] === 20)?.[1] ?? 0)];
        block = { name, base, ents: [] };
        blocks.set(name, block);
        i = j - 1;
        continue;
      }
      if (v === 'ENDBLK') { block = null; continue; }
      cur = { type: v, g: [] };
    } else if (cur) cur.g.push([c, v]);
  }
  push();
  return { entities, blocks, layers };
}

const num = (e: Ent, c: number, d = 0) => { const x = e.g.find((p) => p[0] === c); return x ? Number(x[1]) : d; };
const str = (e: Ent, c: number) => e.g.find((p) => p[0] === c)?.[1] ?? '';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** MTEXT formatting codes out: \P is a new line; {\fArial|b0;…} and the like dropped. */
const mtext = (s: string) => s.replace(/\\P/g, '\n').replace(/\\[A-Za-z][^;\\{}]*;/g, '').replace(/\\[~]/g, ' ').replace(/[{}]/g, '').replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±');

export function dxfToSvg(text: string): DxfDrawing {
  const { entities, blocks, layers } = parseDxf(text);
  const parts: string[] = [];
  const skipped = new Set<string>();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = ([x, y]: P) => { if (isFinite(x) && isFinite(y)) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); } };
  let count = 0;
  const colorOf = (e: Ent, inherit: string) => {
    const layer = layers.get(str(e, 8));
    let c = num(e, 62, 256);
    if (c === 0) return inherit; // BYBLOCK
    if (c === 256) c = layer?.color ?? 7;
    return ACI[c] ?? '#555';
  };
  const path = (pts: P[], closed: boolean, color: string, m: Mat) => {
    const q = pts.map((p) => ap(m, p));
    q.forEach(grow);
    if (q.length > 1) parts.push(`<path d="M${q.map((p) => p.map((v) => +v.toFixed(3)).join(' ')).join(' L')}${closed ? ' Z' : ''}" stroke="${color}"/>`);
  };
  const arcPts = (cx: number, cy: number, r: number, a0: number, a1: number): P[] => {
    const s = (a0 * Math.PI) / 180; let e = (a1 * Math.PI) / 180;
    while (e <= s) e += Math.PI * 2;
    const n = Math.max(8, Math.ceil(((e - s) / (Math.PI * 2)) * 72));
    return Array.from({ length: n + 1 }, (_, i) => { const t = s + ((e - s) * i) / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as P; });
  };
  /** a polyline segment with a bulge (an arc between two points) */
  const bulgePts = (a: P, b: P, bulge: number): P[] => {
    if (!bulge) return [b];
    const th = 4 * Math.atan(bulge);
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const chord = Math.hypot(dx, dy);
    const r = chord / (2 * Math.sin(th / 2));
    const mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const h = r * Math.cos(th / 2);
    const nx = -dy / chord, ny = dx / chord;
    const c: P = [mid[0] + nx * h, mid[1] + ny * h];
    const s = Math.atan2(a[1] - c[1], a[0] - c[0]);
    const n = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI / 18)));
    return Array.from({ length: n }, (_, i) => { const t = s + (th * (i + 1)) / n; return [c[0] + Math.abs(r) * Math.cos(t), c[1] + Math.abs(r) * Math.sin(t)] as P; });
  };
  const draw = (list: Ent[], m: Mat, inherit: string, depth: number) => {
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      const layer = layers.get(str(e, 8));
      if (layer?.off) continue;
      const color = colorOf(e, inherit);
      count++;
      switch (e.type) {
        case 'LINE': path([[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)]], false, color, m); break;
        case 'LWPOLYLINE': {
          const xs = e.g.filter((p) => p[0] === 10).map((p) => Number(p[1]));
          const ys = e.g.filter((p) => p[0] === 20).map((p) => Number(p[1]));
          // bulges belong to the vertex before them (code 42 after its 10/20)
          const bul: number[] = []; let vi = -1;
          for (const [c, v] of e.g) { if (c === 10) { vi++; bul[vi] = 0; } if (c === 42 && vi >= 0) bul[vi] = Number(v); }
          const closed = !!(num(e, 70) & 1);
          const pts: P[] = xs.map((x, i) => [x, ys[i] ?? 0]);
          const out: P[] = pts.length ? [pts[0]] : [];
          for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) out.push(...bulgePts(pts[i], pts[(i + 1) % pts.length], bul[i] ?? 0));
          path(out, closed, color, m);
          break;
        }
        case 'POLYLINE': {
          const pts: P[] = []; const bul: number[] = [];
          let j = k + 1;
          for (; j < list.length && list[j].type === 'VERTEX'; j++) { pts.push([num(list[j], 10), num(list[j], 20)]); bul.push(num(list[j], 42)); }
          if (list[j]?.type === 'SEQEND') j++;
          k = j - 1;
          const closed = !!(num(e, 70) & 1);
          const out: P[] = pts.length ? [pts[0]] : [];
          for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) out.push(...bulgePts(pts[i], pts[(i + 1) % pts.length], bul[i] ?? 0));
          path(out, closed, color, m);
          break;
        }
        case 'CIRCLE': path(arcPts(num(e, 10), num(e, 20), num(e, 40), 0, 360), true, color, m); break;
        case 'ARC': path(arcPts(num(e, 10), num(e, 20), num(e, 40), num(e, 50), num(e, 51)), false, color, m); break;
        case 'ELLIPSE': {
          const c: P = [num(e, 10), num(e, 20)], mj: P = [num(e, 11), num(e, 21)], ratio = num(e, 40, 1);
          const s = num(e, 41, 0); let en = num(e, 42, Math.PI * 2);
          if (en <= s) en += Math.PI * 2;
          const rot = Math.atan2(mj[1], mj[0]), a = Math.hypot(...mj), b = a * ratio;
          const n = 72;
          path(Array.from({ length: n + 1 }, (_, i) => { const t = s + ((en - s) * i) / n; const x = a * Math.cos(t), y = b * Math.sin(t); return [c[0] + x * Math.cos(rot) - y * Math.sin(rot), c[1] + x * Math.sin(rot) + y * Math.cos(rot)] as P; }), Math.abs(en - s - Math.PI * 2) < 1e-6, color, m);
          break;
        }
        case 'SPLINE': {
          const fit = e.g.filter((p) => p[0] === 11).length ? [11, 21] : [10, 20];
          const xs = e.g.filter((p) => p[0] === fit[0]).map((p) => Number(p[1]));
          const ys = e.g.filter((p) => p[0] === fit[1]).map((p) => Number(p[1]));
          path(xs.map((x, i) => [x, ys[i] ?? 0]), !!(num(e, 70) & 1), color, m);
          break;
        }
        case 'POINT': { const p = ap(m, [num(e, 10), num(e, 20)]); grow(p); parts.push(`<circle cx="${+p[0].toFixed(3)}" cy="${+p[1].toFixed(3)}" r="0.5" fill="${color}" stroke="none"/>`); break; }
        case 'TEXT': case 'MTEXT': case 'ATTRIB': {
          const raw = e.type === 'MTEXT' ? mtext(e.g.filter((p) => p[0] === 3 || p[0] === 1).map((p) => p[1]).join('')) : mtext(str(e, 1));
          if (!raw.trim()) break;
          const at = ap(m, [num(e, e.type === 'TEXT' && num(e, 72) ? 11 : 10), num(e, e.type === 'TEXT' && num(e, 72) ? 21 : 20)]);
          const scale = Math.hypot(m.a, m.b);
          const h = num(e, 40, 2.5) * scale;
          const rot = num(e, 50) + (Math.atan2(m.b, m.a) * 180) / Math.PI;
          grow(at); grow([at[0] + h * raw.length * 0.6, at[1] + h]);
          const anchor = e.type === 'TEXT' ? ['start', 'middle', 'end'][num(e, 72)] ?? 'start' : ['start', 'start', 'middle', 'end'][((num(e, 71, 1) - 1) % 3) + 1] ?? 'start';
          // text is drawn upright: the whole picture is flipped (y up in CAD), so each label flips back
          parts.push(`<text transform="translate(${+at[0].toFixed(3)} ${+at[1].toFixed(3)}) scale(1 -1) rotate(${+(-rot).toFixed(2)})" font-size="${+h.toFixed(3)}" fill="${color}" stroke="none" text-anchor="${anchor}">${raw.split('\n').map((l, i) => `<tspan x="0" dy="${i ? +(h * 1.25).toFixed(3) : 0}">${esc(l)}</tspan>`).join('')}</text>`);
          break;
        }
        case 'INSERT': {
          const b = blocks.get(str(e, 2));
          if (!b || depth > 8) { skipped.add('INSERT'); break; }
          const sx = num(e, 41, 1), sy = num(e, 42, 1), r = (num(e, 50) * Math.PI) / 180;
          const t: Mat = { a: Math.cos(r) * sx, b: Math.sin(r) * sx, c: -Math.sin(r) * sy, d: Math.cos(r) * sy, e: num(e, 10), f: num(e, 20) };
          const toBase: Mat = { ...I, e: -b.base[0], f: -b.base[1] };
          draw(b.ents, mul(m, mul(t, toBase)), color, depth + 1);
          break;
        }
        case 'VERTEX': case 'SEQEND': case 'ATTDEF': case 'VIEWPORT': break;
        default: count--; skipped.add(e.type);
      }
    }
  };
  draw(entities, I, '#000', 0);
  if (!isFinite(minX)) { minX = minY = 0; maxX = maxY = 100; }
  const w = maxX - minX || 1, h = maxY - minY || 1;
  const pad = Math.max(w, h) * 0.02;
  const stroke = Math.max(w, h) / 800;
  // CAD's y grows upwards: flip the whole drawing
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${+(minX - pad).toFixed(3)} ${+(-maxY - pad).toFixed(3)} ${+(w + 2 * pad).toFixed(3)} ${+(h + 2 * pad).toFixed(3)}" width="${Math.round(Math.min(2000, Math.max(400, (w / Math.max(w, h)) * 1600)))}" height="${Math.round(Math.min(2000, Math.max(200, (h / Math.max(w, h)) * 1600)))}">`
    + `<rect x="${+(minX - pad).toFixed(3)}" y="${+(-maxY - pad).toFixed(3)}" width="${+(w + 2 * pad).toFixed(3)}" height="${+(h + 2 * pad).toFixed(3)}" fill="#fff"/>`
    + `<g transform="scale(1 -1)" fill="none" stroke-width="${+stroke.toPrecision(3)}" stroke-linecap="round" stroke-linejoin="round" font-family="Arial, sans-serif">${parts.join('')}</g></svg>`;
  return { svg, width: w, height: h, entities: count, skipped: [...skipped] };
}
