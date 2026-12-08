/**
 * The rest of the Review tab (decisions.md 166–169): Track Changes, Compare, spelling, Read Aloud, Translate
 * and Restrict Editing.
 */
import { useEffect, useReducer, useRef, useState } from 'react';
import type { Editor, JSONContent } from '@tiptap/core';
import { compareDocs, countDifferences, listChanges, protectHash, spellKey, spellSuggestions } from '../editor';
import { allDictionaryWords } from '../suggest';
import { num, useT } from '../i18n';
import { load, save } from './prefs';
import { Popover } from './ui';
import { cloudVoice, setVoiceChoice, voiceChoice, type VoiceChoice } from '../voice/cloud-voice';

/** the court Worker (set at build; on this computer also from localStorage), for the Bangladeshi voices (decisions.md 213) */
const COURT_API = (() => {
  const built = (import.meta.env.VITE_COURT_API ?? '').trim();
  try { return ((location.hostname === 'localhost' ? localStorage.getItem('pn-court-api') : null) || built).replace(/\/$/, ''); } catch { return built.replace(/\/$/, ''); }
})();
const VOICE_KEY = 'pn-read-voice';

type T = (s: string, v?: Record<string, string | number>) => string;
type Btn = (label: React.ReactNode, title: string, on: boolean, run: () => void, id: string) => React.ReactNode;
type Group = (label: string, children: React.ReactNode, id?: string) => React.ReactNode;
export type TcView = 'all' | 'final' | 'original';
export interface CompareSource { id: string; label: string; content: () => Promise<JSONContent | undefined> }
export interface ReviewExtras {
  /** what this draft can be compared with: its earlier versions, other drafts */
  compareSources: () => Promise<{ versions: CompareSource[]; docs: CompareSource[] }>;
  /** opens a new draft (the comparison) */
  openNew: (title: string, content: JSONContent) => void;
  title: string;
  spell: { on: boolean; set: (v: boolean) => void };
  translate: (task: 'to-en' | 'to-bn') => void;
}

const useTick = (ed: Editor) => {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { ed.on('transaction', tick); return () => { ed.off('transaction', tick); }; }, [ed]);
};

/** The markup view, kept for this device: all the marks, the final text, or the original. */
export function applyTcView(v: TcView) {
  document.body.classList.toggle('tc-final', v === 'final');
  document.body.classList.toggle('tc-original', v === 'original');
}

export function ReviewTools({ ed, btn, group, rx, say }: { ed: Editor; btn: Btn; group: Group; rx: ReviewExtras; say: (m: string, v?: Record<string, string>) => void }) {
  const { t, lang } = useT();
  useTick(ed);
  const [view, setView0] = useState<TcView>(() => load('device.tcView', 'all'));
  const setView = (v: TcView) => { setView0(v); save('device.tcView', v); applyTcView(v); };
  useEffect(() => applyTcView(view), [view]);
  const track = !!ed.state.doc.attrs.track;
  const protect = String(ed.state.doc.attrs.protect || '');
  const changes = listChanges(ed.state.doc);
  const go = (dir: 1 | -1) => {
    if (!changes.length) return say('কোনো পরিবর্তন নেই');
    const { from, empty } = ed.state.selection;
    const at = empty ? from - 1 : from; // a change starting right at the caret is the next one
    const c = dir > 0 ? changes.find((x: { from: number }) => x.from > at) ?? changes[0] : [...changes].reverse().find((x) => x.to < at) ?? changes[changes.length - 1];
    ed.chain().focus().setTextSelection({ from: c.from, to: c.to }).scrollIntoView().run();
  };
  const VIEWS: [TcView, string][] = [['all', 'সব চিহ্ন'], ['final', 'চিহ্ন ছাড়া (চূড়ান্ত)'], ['original', 'আসল (বদলের আগে)']];
  return (
    <>
      {group(t('ট্র্যাকিং'), (
        <>
          {btn(<span className="dz-lbl">✎ {t('ট্র্যাক চেঞ্জেস')}</span>, t('ট্র্যাক চেঞ্জেস: যা লিখবেন বা মুছবেন, নাম আর সময়সহ চিহ্ন হয়ে থাকবে'), track, () => {
            if (!ed.chain().focus().setTracking(!track).run()) say('এই ড্রাফটে এডিট বন্ধ: শুধু ট্র্যাক চেঞ্জেসে লেখা যায়');
          }, 'tc-toggle')}
          <Popover label={<span className="dz-lbl">{t(VIEWS.find((v) => v[0] === view)![1])} ▾</span>} title={t('কী দেখাবে: সব চিহ্ন, চূড়ান্ত লেখা, না আসল লেখা')} testid="tc-view" className="tb wide">
            {(close) => (
              <div className="menu">
                {VIEWS.map(([v, l]) => <button key={v} type="button" className={v === view ? 'on' : ''} data-testid={'tc-view-' + v} onClick={() => { setView(v); close(); }}>{t(l)}</button>)}
              </div>
            )}
          </Popover>
        </>
      ), 'g-track')}
      {group(t('পরিবর্তন'), (
        <>
          {btn('◀', t('আগের পরিবর্তন'), false, () => go(-1), 'tc-prev')}
          <span className="pic-size" data-testid="tc-count">{t('{n}টা', { n: num(changes.length, lang) })}</span>
          {btn('▶', t('পরের পরিবর্তন'), false, () => go(1), 'tc-next')}
          <Popover label={<span className="dz-lbl">✓ {t('গ্রহণ')} ▾</span>} title={t('পরিবর্তন গ্রহণ')} testid="tc-accept" className="tb wide">
            {(close) => (
              <div className="menu">
                <button type="button" data-testid="tc-accept-one" onClick={() => { ed.chain().focus().acceptChange().run(); close(); go(1); }}>{t('এটা গ্রহণ করে পরেরটায়')}</button>
                <button type="button" data-testid="tc-accept-all" onClick={() => { ed.chain().focus().acceptChange(true).run(); close(); }}>{t('সব পরিবর্তন গ্রহণ')}</button>
              </div>
            )}
          </Popover>
          <Popover label={<span className="dz-lbl">✗ {t('বাতিল')} ▾</span>} title={t('পরিবর্তন বাতিল')} testid="tc-reject" className="tb wide">
            {(close) => (
              <div className="menu">
                <button type="button" data-testid="tc-reject-one" onClick={() => { ed.chain().focus().rejectChange().run(); close(); go(1); }}>{t('এটা বাতিল করে পরেরটায়')}</button>
                <button type="button" data-testid="tc-reject-all" onClick={() => { ed.chain().focus().rejectChange(true).run(); close(); }}>{t('সব পরিবর্তন বাতিল')}</button>
              </div>
            )}
          </Popover>
        </>
      ), 'g-changes')}
      {group(t('তুলনা'), (
        <Popover label={<span className="dz-lbl">⇄ {t('তুলনা')} ▾</span>} title={t('তুলনা: এই ড্রাফটের আগের ভার্সন বা অন্য একটা ড্রাফটের সাথে; পার্থক্যগুলো চিহ্নসহ নতুন ড্রাফটে')} testid="compare" className="tb wide">
          {(close) => <CompareMenu ed={ed} rx={rx} close={close} t={t} say={say} />}
        </Popover>
      ), 'g-compare')}
      {group(t('বানান ও শোনা'), (
        <>
          {btn(<span className="dz-lbl">abc ✓ {t('বানান')}</span>, t('বানান যাচাই: অভিধানে নেই এমন বাংলা শব্দের নিচে লাল ঢেউ; চাপলে কাছাকাছি শব্দ'), rx.spell.on, () => rx.spell.set(!rx.spell.on), 'spell-toggle')}
          {rx.spell.on && btn('⤓', t('পরের ভুল বানান'), false, () => nextSpell(ed, say), 'spell-next')}
          <ReadAloud ed={ed} btn={btn} t={t} say={say} />
        </>
      ), 'g-proof')}
      {group(t('অনুবাদ'), (
        <Popover label={<span className="dz-lbl">🌐 {t('অনুবাদ')} ▾</span>} title={t('অনুবাদ: সিলেক্ট করা লেখা (না থাকলে পুরোটা)')} testid="translate" className="tb wide">
          {(close) => (
            <div className="menu" data-testid="translate-menu">
              <button type="button" data-testid="translate-en" onClick={() => { close(); rx.translate('to-en'); }}>{t('ইংরেজিতে (AI, নাম লুকিয়ে)')}</button>
              <button type="button" data-testid="translate-bn" onClick={() => { close(); rx.translate('to-bn'); }}>{t('বাংলায় (AI, নাম লুকিয়ে)')}</button>
              <button type="button" data-testid="translate-google" onClick={() => {
                close();
                const { from, to, empty } = ed.state.selection;
                const text = (empty ? ed.getText() : ed.state.doc.textBetween(from, to, '\n')).slice(0, 4500);
                const bn = /[ঀ-৿]/.test(text);
                window.open(`https://translate.google.com/?sl=${bn ? 'bn' : 'en'}&tl=${bn ? 'en' : 'bn'}&op=translate&text=${encodeURIComponent(text)}`, '_blank', 'noopener');
              }}>{t('Google Translate-এ খুলুন (লেখা সরাসরি যায়)')}</button>
            </div>
          )}
        </Popover>
      ), 'g-translate')}
      {group(t('সুরক্ষা'), (
        <Popover label={<span className="dz-lbl">🔒 {t(protect ? 'এডিট বন্ধ আছে' : 'এডিট বন্ধ')} ▾</span>} title={t('এডিট বন্ধ: ভুল করে বদল ঠেকাতে — শুধু পড়া, শুধু কমেন্ট, বা শুধু ট্র্যাক চেঞ্জেসে')} testid="protect" className="tb wide">
          {(close) => <ProtectMenu ed={ed} close={close} t={t} say={say} />}
        </Popover>
      ), 'g-protect')}
    </>
  );
}

function CompareMenu({ ed, rx, close, t, say }: { ed: Editor; rx: ReviewExtras; close: () => void; t: T; say: (m: string, v?: Record<string, string>) => void }) {
  const [src, setSrc] = useState<{ versions: CompareSource[]; docs: CompareSource[] } | null>(null);
  useEffect(() => { void rx.compareSources().then(setSrc); }, [rx]);
  const run = async (s: CompareSource) => {
    const older = await s.content();
    if (!older) return say('ভার্সনটা পাওয়া গেল না');
    const result = compareDocs(older, ed.getJSON(), s.label);
    close();
    rx.openNew(t('তুলনা: {a} ⇄ {b}', { a: rx.title, b: s.label }), { ...result, attrs: { ...(result.attrs ?? {}), track: false } });
    say('{n}টা পার্থক্য: চিহ্নসহ নতুন ড্রাফটে খুলল', { n: String(countDifferences(result)) });
  };
  if (!src) return <div className="menu"><p className="muted">{t('খুঁজছি…')}</p></div>;
  return (
    <div className="menu compare-menu" data-testid="compare-menu">
      <b className="toa-kind">{t('এই ড্রাফটের আগের ভার্সন')}</b>
      {src.versions.length ? src.versions.map((v) => <button key={v.id} type="button" data-testid="compare-version" onClick={() => void run(v)}>{v.label}</button>) : <p className="muted">{t('এখনো কোনো আগের ভার্সন নেই')}</p>}
      <b className="toa-kind">{t('অন্য ড্রাফট')}</b>
      {src.docs.length ? src.docs.map((d) => <button key={d.id} type="button" data-testid="compare-doc" onClick={() => void run(d)}>{d.label}</button>) : <p className="muted">{t('অন্য কোনো ড্রাফট নেই')}</p>}
    </div>
  );
}

function nextSpell(ed: Editor, say: (m: string) => void) {
  const set = spellKey.getState(ed.state) as { find: (a?: number, b?: number) => { from: number; to: number }[] } | undefined;
  const all = set ? set.find() : [];
  if (!all.length) return say('কোনো ভুল বানান পাওয়া যায়নি');
  const at = ed.state.selection.to;
  const d = all.find((x) => x.from >= at) ?? all[0];
  ed.chain().focus().setTextSelection({ from: d.from, to: d.to }).scrollIntoView().run();
}

/** The card for a misspelled word at the caret: close words, add it to my words, ignore it. */
export function SpellCard({ ed, on, addWord, ignore }: { ed: Editor; on: boolean; addWord: (w: string) => void; ignore: (w: string) => void }) {
  const { t } = useT();
  useTick(ed);
  const set = on ? (spellKey.getState(ed.state) as { find: (a?: number, b?: number) => { from: number; to: number }[] } | undefined) : null;
  const { from, to } = ed.state.selection;
  const hit = set?.find(from, to).find((d: { from: number; to: number }) => d.from <= from && to <= d.to);
  const word = hit ? ed.state.doc.textBetween(hit.from, hit.to) : '';
  const [list, setList] = useState<{ word: string; s: string[] }>({ word: '', s: [] });
  useEffect(() => { if (word && word !== list.word) setList({ word, s: spellSuggestions(word, allDictionaryWords()) }); }, [word, list.word]);
  if (!hit) return null;
  const s = list.word === word ? list.s : [];
  const replace = (w: string) => ed.chain().focus().insertContentAt({ from: hit.from, to: hit.to }, w).run();
  return (
    <aside className="cmt-card spell-card" data-testid="spell-card">
      <header><b>{word}</b> <small>{t('অভিধানে নেই')}</small></header>
      <div className="spell-list">
        {s.length ? s.map((w) => <button key={w} type="button" className="chip" data-testid="spell-suggestion" onPointerDown={(e) => e.preventDefault()} onClick={() => replace(w)}>{w}</button>) : <small className="muted">{t('কাছাকাছি কোনো শব্দ নেই')}</small>}
      </div>
      <div className="cmt-actions">
        <button type="button" className="btn small" data-testid="spell-add" onPointerDown={(e) => e.preventDefault()} onClick={() => addWord(word)}>{t('আমার শব্দে যোগ')}</button>
        <button type="button" className="btn small" data-testid="spell-ignore" onPointerDown={(e) => e.preventDefault()} onClick={() => ignore(word)}>{t('উপেক্ষা')}</button>
      </div>
    </aside>
  );
}

/** Read Aloud: reads from the caret (or the selection), sentence by sentence, selecting each — in the device's own
 *  voice, or (when chosen) Azure's Bangladeshi voices through the court Worker (decisions.md 213; the sentences then go
 *  to Microsoft to be read, so the device's voice stays the default). */
function ReadAloud({ ed, btn, t, say }: { ed: Editor; btn: Btn; t: T; say: (m: string, v?: Record<string, string>) => void }) {
  const { lang } = useT();
  const [on, setOn] = useState(false);
  const [rate, setRate0] = useState<number>(() => load('device.readRate', 1));
  const stop = useRef(false);
  const partsRef = useRef<[number, number][]>([]);
  const cloud = useRef(cloudVoice(COURT_API));
  const [vc, setVc0] = useState<VoiceChoice>(() => (COURT_API ? voiceChoice(VOICE_KEY, 'device') : 'device'));
  const setVc = (v: VoiceChoice) => { setVc0(v); setVoiceChoice(VOICE_KEY, v); };
  const setRate = (r: number) => { setRate0(r); save('device.readRate', r); };
  useEffect(() => () => { stop.current = true; cloud.current.stop(); if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); }, []);
  const start = () => {
    const useCloud = !!COURT_API && vc !== 'device';
    if (useCloud) cloud.current.unlock();
    if (!useCloud && typeof speechSynthesis === 'undefined') return say('এই ব্রাউজারে পড়ে শোনানোর সুবিধা নেই');
    const { from, to, empty } = ed.state.selection;
    const end = empty ? ed.state.doc.content.size : to;
    // the sentences from here: [from, to] each
    const parts: [number, number][] = [];
    ed.state.doc.nodesBetween(from, end, (n, pos) => {
      if (!n.isText) return;
      const text = n.text!;
      const re = /[^।?!.\n]+[।?!.]*/g;
      for (const m of text.matchAll(re)) {
        const a = pos + m.index!, b = a + m[0].length;
        if (b <= from || a >= end || !m[0].trim()) continue;
        parts.push([Math.max(a, from), Math.min(b, end)]);
      }
    });
    if (!parts.length) return say('পড়ার মতো লেখা নেই');
    partsRef.current = parts;
    stop.current = false;
    setOn(true);
    if (useCloud) {
      // a few sentences at a time (up to ~500 letters): fewer requests (the free limits are small), fewer pauses
      const chunks: { a: number; b: number; first: number }[] = [];
      parts.forEach(([a, b], i) => {
        const last = chunks[chunks.length - 1];
        if (last && b - last.a <= 500) last.b = b; else chunks.push({ a, b, first: i });
      });
      const texts = chunks.map((c) => ed.state.doc.textBetween(c.a, c.b, ' '));
      const v = vc as 'f' | 'm';
      const step = (i: number) => {
        if (stop.current || i >= chunks.length) { setOn(false); return; }
        ed.chain().setTextSelection({ from: chunks[i].a, to: chunks[i].b }).scrollIntoView().run();
        if (texts[i + 1]) cloud.current.prefetch(texts[i + 1], v, false);
        void cloud.current.speak(texts[i], { voice: v, rate, keep: false, onend: () => step(i + 1) }).then((ok) => {
          if (ok || stop.current) return;
          say('অনলাইন কণ্ঠ পাওয়া গেল না; ডিভাইসের কণ্ঠে পড়ছি');
          deviceFrom(chunks[i].first);
        });
      };
      step(0);
      return;
    }
    deviceFrom(0);
  };
  const deviceFrom = (first: number) => {
    if (typeof speechSynthesis === 'undefined') { setOn(false); return; }
    const parts = partsRef.current;
    const voices = speechSynthesis.getVoices();
    const bnVoice = voices.find((v) => v.lang.toLowerCase().startsWith('bn'));
    let warned = false;
    const next = (i: number) => {
      if (stop.current || i >= parts.length) { setOn(false); return; }
      const [a, b] = parts[i];
      const text = ed.state.doc.textBetween(a, b);
      const bn = /[ঀ-৿]/.test(text);
      if (bn && !bnVoice && !warned) { warned = true; say('এই ডিভাইসে বাংলা কণ্ঠ নেই; বাংলা লেখা ঠিকমতো পড়বে না (সেটিংসে বাংলা কণ্ঠ যোগ করুন)'); }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = bn ? 'bn-BD' : 'en-US';
      if (bn && bnVoice) u.voice = bnVoice;
      u.rate = rate;
      u.onend = () => next(i + 1);
      u.onerror = () => next(i + 1);
      ed.chain().setTextSelection({ from: a, to: b }).scrollIntoView().run();
      speechSynthesis.speak(u);
    };
    speechSynthesis.cancel();
    next(first);
  };
  return (
    <>
      {on
        ? btn(<span className="dz-lbl">■ {t('থামান')}</span>, t('পড়া থামান'), true, () => { stop.current = true; cloud.current.stop(); if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); setOn(false); }, 'read-stop')
        : btn(<span className="dz-lbl">🔊 {t('পড়ে শোনান')}</span>, vc === 'device' ? t('পড়ে শোনান: ক্যারেট থেকে (বা সিলেক্ট করা লেখা), ডিভাইসের কণ্ঠে') : t('পড়ে শোনান: ক্যারেট থেকে (বা সিলেক্ট করা লেখা), অনলাইন বাংলাদেশি কণ্ঠে'), false, start, 'read-aloud')}
      <Popover label={<span>{num(rate, lang)}×</span>} title={COURT_API ? t('পড়ার গতি ও কণ্ঠ') : t('পড়ার গতি')} testid="read-rate" className="tb">
        {(close) => (
          <div className="menu">
            {[0.75, 1, 1.25, 1.5].map((r) => <button key={r} type="button" className={r === rate ? 'on' : ''} onClick={() => { setRate(r); close(); }}>{r}×</button>)}
            {COURT_API && <>
              <hr />
              {([['device', 'ডিভাইসের কণ্ঠ'], ['f', 'অনলাইন কণ্ঠ — নারী'], ['m', 'অনলাইন কণ্ঠ — পুরুষ']] as [VoiceChoice, string][]).map(([v, l]) => (
                <button key={v} type="button" className={v === vc ? 'on' : ''} data-testid={`read-voice-${v}`} onClick={() => { setVc(v); close(); }}>{t(l)}</button>))}
              <p className="menu-note">{t('অনলাইন কণ্ঠে পড়তে লেখাটা Worker হয়ে Google Gemini-তে যায়।')}</p>
            </>}
          </div>
        )}
      </Popover>
    </>
  );
}

/** Restrict Editing: read only, comments only, or tracked changes only — with a password if wanted. */
function ProtectMenu({ ed, close, t, say }: { ed: Editor; close: () => void; t: T; say: (m: string, v?: Record<string, string>) => void }) {
  const protect = String(ed.state.doc.attrs.protect || '');
  const key = String(ed.state.doc.attrs.protectKey || '');
  const [mode, setMode] = useState<'read' | 'comments' | 'track'>('read');
  const [pw, setPw] = useState('');
  const MODES: ['read' | 'comments' | 'track', string][] = [['read', 'শুধু পড়া'], ['comments', 'শুধু কমেন্ট'], ['track', 'শুধু ট্র্যাক চেঞ্জেসে বদল']];
  if (protect) {
    return (
      <form className="menu link-form" data-testid="protect-unlock" onSubmit={async (e) => {
        e.preventDefault();
        if (key && (await protectHash(pw)) !== key) return say('পাসওয়ার্ড মেলেনি');
        ed.chain().setProtect('').run();
        close();
        say('এডিট আবার খোলা হলো');
      }}>
        <p>{t('এখন: {m}', { m: t(MODES.find((m) => m[0] === protect)?.[1] ?? protect) })}</p>
        {key && <label>{t('পাসওয়ার্ড')}<input className="sel" type="password" data-testid="protect-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus /></label>}
        <div className="link-row"><button type="submit" className="btn small primary" data-testid="protect-off">{t('এডিট খুলুন')}</button></div>
      </form>
    );
  }
  return (
    <form className="menu link-form" data-testid="protect-form" onSubmit={async (e) => {
      e.preventDefault();
      ed.chain().setProtect(mode, await protectHash(pw)).run();
      close();
      say('এডিট বন্ধ হলো');
    }}>
      {MODES.map(([m, l]) => (
        <label key={m} className="protect-mode"><input type="radio" name="protect" data-testid={'protect-' + m} checked={mode === m} onChange={() => setMode(m)} /> {t(l)}</label>
      ))}
      <label>{t('পাসওয়ার্ড (ইচ্ছা হলে)')}<input className="sel" type="password" data-testid="protect-new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <small className="muted">{t('এটা শুধু ProNotes-এ ভুল করে বদল ঠেকায়; ফাইলটা অন্য অ্যাপে খুললে বদলানো যায়।')}</small>
      <div className="link-row"><button type="submit" className="btn small primary" data-testid="protect-on">{t('এডিট বন্ধ করুন')}</button></div>
    </form>
  );
}
