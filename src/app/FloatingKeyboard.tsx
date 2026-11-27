import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { load, save } from './prefs';
import { useT } from '../i18n';
import { KbEdgeContext } from './OnScreenKeyboard';
import { KB_LIFT_EVENT, KB_LIFT_MIN, liftRoom, loadKbLift } from './look';

/**
 * The keyboard as a small panel that floats over the page, like the iPad's own floating keyboard and Gboard's;
 * phones too, held upright or sideways (decisions.md 97). Drag the bar to move it, drag the corner ◢ to make it
 * bigger or smaller (within limits); both are remembered on this device. ⤓ puts it back at the bottom. It always
 * stays on screen. The side it floats on tells the keypad where the digits go (nearest the thumb).
 */
const FLOAT_W = 360;
export function FloatingKeyboard({ children, onDock, phone }: { children: ReactNode; onDock: () => void; phone?: boolean }) {
  const { t } = useT();
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => load('kb.floatPos', { x: -1, y: -1 }));
  const wKey = phone ? 'kb.floatWPhone' : 'kb.floatW';
  // the width limits: from about a phone keyboard's 60% up to the screen (and never wider than 560)
  const limits = () => ({ min: Math.min(240, window.innerWidth - 8), max: Math.max(240, Math.min(560, window.innerWidth - 8)) });
  const fitW = (w: number) => { const l = limits(); return Math.round(Math.max(l.min, Math.min(l.max, w))); };
  const [w, setW] = useState<number>(() => fitW(load(wKey, phone ? Math.min(FLOAT_W, window.innerWidth * 0.8) : FLOAT_W)));
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const size = useRef<{ x0: number; w0: number } | null>(null);

  /** Keep the panel inside the window (after a turn of the device, too). */
  const clamp = (x: number, y: number) => {
    const el = box.current;
    const bw = el?.offsetWidth ?? w, h = el?.offsetHeight ?? 260;
    return { x: Math.max(4, Math.min(window.innerWidth - bw - 4, x)), y: Math.max(4, Math.min(window.innerHeight - h - 4, y)) };
  };
  useEffect(() => {
    const place = () => {
      setW((x) => fitW(x));
      setPos((p) => (p.x < 0 ? clamp(window.innerWidth - (box.current?.offsetWidth ?? w) - 24, window.innerHeight - (box.current?.offsetHeight ?? 260) - 24) : clamp(p.x, p.y)));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const edge: 'left' | 'right' = pos.x + w / 2 > window.innerWidth / 2 ? 'right' : 'left';

  return (
    <div ref={box} className={'kb-float' + (phone ? ' phone' : '')} data-testid="kb-floating" data-edge={edge}
      style={{ left: pos.x, top: pos.y, width: w, ['--kb-fs' as string]: String(Math.round((w / FLOAT_W) * 1000) / 1000) }}>
      <div className="kb-float-bar" data-testid="kb-float-bar"
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y }; }}
        onPointerMove={(e) => { if (drag.current) setPos(clamp(e.clientX - drag.current.dx, e.clientY - drag.current.dy)); }}
        onPointerUp={() => { if (drag.current) { drag.current = null; save('kb.floatPos', pos); } }}>
        <span className="grip" aria-hidden="true" />
        <button type="button" tabIndex={-1} data-testid="kb-dock" aria-label={t('কিবোর্ড নিচে বসান')} title={t('কিবোর্ড নিচে বসান')}
          onPointerDown={(e) => e.stopPropagation()} onClick={onDock}>⤓</button>
      </div>
      <KbEdgeContext.Provider value={edge}>{children}</KbEdgeContext.Provider>
      <span className="kb-float-size" data-testid="kb-float-size" role="slider" aria-label={t('কিবোর্ডের মাপ')} aria-valuenow={w} aria-valuemin={limits().min} aria-valuemax={limits().max}
        onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); size.current = { x0: e.clientX, w0: w }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a synthetic press */ } }}
        onPointerMove={(e) => { if (size.current) setW(fitW(size.current.w0 + (e.clientX - size.current.x0))); }}
        onPointerUp={() => { if (size.current) { size.current = null; save(wKey, w); setPos((p) => clamp(p.x, p.y)); } }} />
    </div>
  );
}

export type KbMode = 'dock' | 'float' | 'split' | 'splitPhone';

/** True while the screen is wider than tall (iPad or phone turned sideways). */
export function useLandscape(): boolean {
  const q = () => typeof window !== 'undefined' && window.matchMedia?.('(orientation: landscape)').matches;
  const [l, setL] = useState(q);
  useEffect(() => {
    const m = window.matchMedia?.('(orientation: landscape)');
    const on = () => setL(Boolean(m?.matches));
    m?.addEventListener?.('change', on);
    window.addEventListener('resize', on);
    return () => { m?.removeEventListener?.('change', on); window.removeEventListener('resize', on); };
  }, []);
  return Boolean(l);
}

/**
 * iPad: the docked keyboard (whole or split) can be raised from the bottom edge, so two thumbs reach it
 * while the hands hold the iPad. Drag the bar above it; the height is remembered for upright and
 * sideways separately.
 */
export function LiftableKeyboard({ children, phone = false, edgeToEdge = false }: { children: ReactNode; landscape: boolean; phone?: boolean; edgeToEdge?: boolean }) {
  // no grip any more: the keyboard's height is set in Settings → কিবোর্ড (decisions.md 88)
  // split on the iPad: the halves belong at the screen's edges, where the thumbs are, even with the
  // drafts list open beside the page — the keyboard reaches out over it, edge to edge
  const wrap = useRef<HTMLDivElement>(null);
  const [reach, setReach] = useState<{ l: number; w: number } | null>(null);
  useLayoutEffect(() => {
    if (!edgeToEdge) return setReach(null);
    const place = () => {
      const p = wrap.current?.parentElement?.getBoundingClientRect();
      if (p) setReach({ l: p.left, w: window.innerWidth });
    };
    place();
    window.addEventListener('resize', place);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    if (wrap.current?.parentElement) ro?.observe(wrap.current.parentElement);
    return () => { window.removeEventListener('resize', place); ro?.disconnect(); };
  }, [edgeToEdge]);
  // a phone: the keys shrink until the whole keyboard is on screen and the page keeps room to write and
  // scroll. On a small iPhone (or with Safari's bars showing) the keyboard was cut off at the bottom and
  // the page was a few lines high. Worked out from the keyboard's natural size each time, so it never
  // creeps; the height chosen in Settings → কিবোর্ড stays the starting point.
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!phone || !el) return;
    let raf = 0;
    const fit = () => {
      const app = el.closest('.app');
      const desk = app?.querySelector('.deskwrap');
      if (!app || !desk) return;
      el.style.removeProperty('--kb-hs');
      const rows = Array.from(el.querySelectorAll('.kb-main > .kb-row'));
      const scaled = rows.reduce((n, r) => n + r.getBoundingClientRect().height, 0);
      if (!scaled) return;
      const a = app.getBoundingClientRect();
      const cut = Math.max(0, el.getBoundingClientRect().bottom - a.bottom);
      const short = Math.max(0, Math.min(150, a.height * 0.25) - desk.getBoundingClientRect().height);
      if (cut + short < 1) return;
      const base = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb-hs')) || 1;
      const s = Math.max(0.6, (scaled - cut - short) / scaled);
      el.style.setProperty('--kb-hs', String(Math.round(base * s * 1000) / 1000));
    };
    const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); };
    fit();
    const vv = window.visualViewport;
    window.addEventListener('resize', later);
    vv?.addEventListener('resize', later);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(later) : null;
    const app = el.closest('.app');
    if (app) ro?.observe(app);
    // another keypad (১২৩, ৴৵৶) has other rows: fitted before it is drawn, so the keys never jump under a finger
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(fit) : null;
    mo?.observe(el, { childList: true, subtree: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', later); vv?.removeEventListener('resize', later); ro?.disconnect(); mo?.disconnect(); el.style.removeProperty('--kb-hs'); };
  }, [phone]);
  // iPad (and any bigger screen): lifted from the bottom edge by Settings → কিবোর্ড → কিবোর্ডের উচ্চতা. The keys keep
  // their size; only the empty room under them grows (decisions.md 144). Not on a phone, where the keys are fitted
  // to the screen above.
  const [lift, setLift] = useState(loadKbLift);
  useEffect(() => {
    const on = (e: Event) => setLift(Number((e as CustomEvent<number>).detail) || KB_LIFT_MIN);
    window.addEventListener(KB_LIFT_EVENT, on);
    return () => window.removeEventListener(KB_LIFT_EVENT, on);
  }, []);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    if (phone || lift <= KB_LIFT_MIN) { el.style.removeProperty('padding-bottom'); delete el.dataset.lift; return; }
    const fit = () => {
      const now = parseFloat(el.style.paddingBottom) || 0;
      const keys = el.getBoundingClientRect().height - now;
      const room = liftRoom(keys, lift, window.visualViewport?.height ?? window.innerHeight);
      if (Math.abs(room - now) >= 1) el.style.paddingBottom = room + 'px';
      el.dataset.lift = String(room);
    };
    fit();
    const vv = window.visualViewport;
    window.addEventListener('resize', fit);
    vv?.addEventListener('resize', fit);
    // another keypad (১২৩, ৴৵৶) or the split keyboard has another height
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(fit) : null;
    mo?.observe(el, { childList: true, subtree: true });
    return () => { window.removeEventListener('resize', fit); vv?.removeEventListener('resize', fit); mo?.disconnect(); el.style.removeProperty('padding-bottom'); delete el.dataset.lift; };
  }, [phone, lift]);
  return (
    <div ref={wrap} className={'kb-liftwrap' + (phone ? ' phone' : '') + (reach ? ' reach' : '')} data-testid="kb-liftwrap"
      style={reach ? { marginLeft: -reach.l, width: reach.w } : undefined}>
      {children}
    </div>
  );
}

/** A phone held sideways: wide but short, with a finger for a pointer. It still gets the phone keyboard. */
export function useShortTouch(): boolean {
  const Q = '(max-height: 500px) and (orientation: landscape) and (pointer: coarse)';
  const [v, setV] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.(Q).matches));
  useEffect(() => {
    const m = window.matchMedia?.(Q);
    const on = () => setV(Boolean(m?.matches));
    m?.addEventListener?.('change', on);
    return () => m?.removeEventListener?.('change', on);
  }, []);
  return v;
}
