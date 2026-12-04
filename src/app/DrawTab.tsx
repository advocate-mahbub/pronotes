/**
 * The Draw tab (decisions.md 165): a drawing box in the text, and the tools to draw in it.
 * The chosen tool, colour and thickness are this device's (kept for next time); leaving the tab puts the
 * tool down, so the boxes are selected and moved like pictures again.
 */
import { useEffect, useReducer } from 'react';
import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { drawState, onDraw, setDraw, type DrawTool } from '../editor';
import { load, save } from './prefs';
import { Popover } from './ui';

type T = (s: string, v?: Record<string, string | number>) => string;
type Btn = (label: React.ReactNode, title: string, on: boolean, run: () => void, id: string) => React.ReactNode;
type Group = (label: string, children: React.ReactNode, id?: string) => React.ReactNode;

const PEN_COLORS = ['#1b1b1b', '#1f3b73', '#1e6fd9', '#d32f2f', '#2e7d32', '#ef6c00', '#6a1b9a', '#795548'];
const HL_COLORS = ['#ffeb3b', '#8bc34a', '#f48fb1', '#81d4fa', '#ffb74d'];
const SIZES: [number, string][] = [[1.5, 'খুব সরু'], [3, 'সরু'], [5, 'মাঝারি'], [8, 'মোটা দাগ'], [12, 'খুব মোটা']];
const TOOLS: [DrawTool, string, string][] = [['pen', '🖊', 'কলম'], ['pencil', '✏️', 'পেন্সিল'], ['highlighter', '🖍', 'হাইলাইটার'], ['eraser', '🧽', 'ইরেজার']];

/** the colour and thickness last used on this device */
export function initDrawPrefs() {
  setDraw({ color: load('device.drawColor', '#1f3b73'), size: load('device.drawSize', 3), ruler: load('device.drawRuler', false), shapes: load('device.drawShapes', false) });
}

const hasDrawing = (ed: Editor) => { let has = false; ed.state.doc.descendants((n) => { if (n.type.name === 'drawing') has = true; return !has; }); return has; };
const selectedDrawing = (ed: Editor) => { const s = ed.state.selection; return s instanceof NodeSelection && s.node.type.name === 'drawing'; };

export function DrawTab({ ed, btn, group, t, say, grid, setGrid }: { ed: Editor; btn: Btn; group: Group; t: T; say: (m: string) => void; grid: boolean; setGrid: (v: boolean) => void }) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onDraw(bump), []);
  useEffect(() => { ed.on('selectionUpdate', bump); return () => { ed.off('selectionUpdate', bump); }; }, [ed]);
  const s = drawState();
  const pick = (tool: DrawTool | null) => {
    setDraw({ tool });
    if (tool && tool !== 'eraser' && !hasDrawing(ed)) { ed.chain().focus().insertDrawing().run(); say('আঁকার জন্য একটা ড্রয়িং বক্স বসানো হলো'); }
    if (tool === 'highlighter' && !HL_COLORS.includes(s.color)) setColor(HL_COLORS[0]);
    if ((tool === 'pen' || tool === 'pencil') && HL_COLORS.includes(s.color)) setColor(load('device.drawColor', '#1f3b73'));
  };
  const setColor = (c: string) => { setDraw({ color: c }); if (!HL_COLORS.includes(c)) save('device.drawColor', c); };
  const toggle = (k: 'ruler' | 'shapes') => { const v = !s[k]; setDraw({ [k]: v }); save(k === 'ruler' ? 'device.drawRuler' : 'device.drawShapes', v); };
  const colors = s.tool === 'highlighter' ? HL_COLORS : PEN_COLORS;
  return (
    <>
      {group(t('ড্রয়িং বক্স'), (
        <>
          {btn(<span className="dz-lbl">▭ {t('ড্রয়িং বক্স')}</span>, t('ড্রয়িং বক্স ইনসার্ট: ক্যারেটের জায়গায় আঁকার একটা বক্স (লেখার সঙ্গে সরে)'), false, () => { ed.chain().focus().insertDrawing().run(); if (!s.tool) setDraw({ tool: 'pen' }); }, 'draw-box')}
          {btn('⌫', t('সব দাগ মুছুন (সিলেক্ট করা বক্সের)'), false, () => { if (!ed.chain().focus().clearDrawing().run()) say('আগে বক্সটা সিলেক্ট করুন (সিলেক্ট টুল দিয়ে চাপুন)'); }, 'draw-clear')}
          {btn('🗑', t('বক্স মুছুন (সিলেক্ট করা)'), false, () => { if (selectedDrawing(ed)) ed.chain().focus().deleteSelection().run(); else say('আগে বক্সটা সিলেক্ট করুন (সিলেক্ট টুল দিয়ে চাপুন)'); }, 'draw-delete')}
        </>
      ), 'g-draw-box')}
      {group(t('টুল'), (
        <>
          {btn(<span className="dz-lbl">↖ {t('সিলেক্ট')}</span>, t('সিলেক্ট: আঁকা বন্ধ; বক্সে চাপলে সিলেক্ট হয়, নিচের কোণ টেনে বড়-ছোট'), !s.tool, () => pick(null), 'draw-select')}
          {TOOLS.map(([id, icon, label]) => btn(<span className="dz-lbl">{icon} {t(label)}</span>, t(label), s.tool === id, () => pick(s.tool === id ? null : id), 'draw-' + id))}
        </>
      ), 'g-draw-tools')}
      {group(t('রং ও মোটা'), (
        <>
          <Popover label={<span className="dz-lbl"><span className="draw-swatch" style={{ background: s.color }} /> {t('রং')} ▾</span>} title={t('কলমের রং')} testid="draw-color" className="tb wide">
            {(close) => (
              <div className="menu draw-colors" data-testid="draw-color-list">
                {colors.map((c) => (
                  <button key={c} type="button" className={'draw-chip' + (c === s.color ? ' on' : '')} style={{ background: c }} aria-label={c} data-testid="draw-color-chip" onClick={() => { setColor(c); close(); }} />
                ))}
              </div>
            )}
          </Popover>
          <Popover label={<span className="dz-lbl"><span className="draw-line" style={{ height: Math.min(10, s.size) }} /> {t('মোটা')} ▾</span>} title={t('দাগ কতটা মোটা')} testid="draw-size" className="tb wide">
            {(close) => (
              <div className="menu" data-testid="draw-size-list">
                {SIZES.map(([v, label]) => (
                  <button key={v} type="button" className={v === s.size ? 'on' : ''} data-testid="draw-size-item" onClick={() => { setDraw({ size: v }); save('device.drawSize', v); close(); }}>
                    <span className="draw-line" style={{ height: v, width: 40 }} /> {t(label)}
                  </button>
                ))}
              </div>
            )}
          </Popover>
        </>
      ), 'g-draw-style')}
      {group(t('সাহায্য'), (
        <>
          {btn(<span className="dz-lbl">📏 {t('রুলার')}</span>, t('রুলার: প্রতিটা দাগ সোজা হয় (১৫° ধাপে)'), s.ruler, () => toggle('ruler'), 'draw-ruler')}
          {btn(<span className="dz-lbl">◯ {t('আঁকা থেকে আকার')}</span>, t('আঁকা থেকে আকার: হাতে আঁকা বাক্স, গোল, ত্রিভুজ, সরল রেখা নিখুঁত হয়ে যায়'), s.shapes, () => toggle('shapes'), 'draw-shapes')}
          {btn(<span className="dz-lbl">▦ {t('গ্রিড')}</span>, t('গ্রিড: বক্সে ঘর কাটা দাগ (শুধু পর্দায়, প্রিন্টে আসে না)'), grid, () => setGrid(!grid), 'draw-grid')}
        </>
      ), 'g-draw-help')}
    </>
  );
}
