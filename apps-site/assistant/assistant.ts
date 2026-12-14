/**
 * The assistant's chat window (decisions.md 210): a round button in the corner; a tap opens the chat. Questions in
 * Bangla or English (typed or spoken), answers with numbered sources, read aloud on request; the owner (admin key)
 * can save an answer as a research note and publish it. The talk is kept on this device only.
 * Built without a framework so the law book (now) and ProNotes itself (next) can use the same window.
 */
import './assistant.css';
import { PcmRecorder, encodeWav, peak, toBase64, cleanTranscript } from '../../src/ai/transcribe';
import { cloudVoice, setVoiceChoice, voiceChoice, type VoiceChoice } from '../../src/voice/cloud-voice';

export interface Source { n: number; kind: string; title: string; label?: string; url?: string; used?: boolean; /** opened in the page (onSource), when there is no address */ id?: string }
export interface Turn { role: 'user' | 'ai'; text: string; sources?: Source[]; error?: boolean; saved?: number; /** what is sent back as the talk so far, when it differs from what is shown (hidden names) */ raw?: string }
export interface AssistantOptions {
  /** the Worker */
  api: string;
  /** POST here with { q, history, lang } → { answer, sources } */
  path: string;
  name: { bn: string; en: string };
  tagline: { bn: string; en: string };
  placeholder: { bn: string; en: string };
  /** the page's language; the user can switch the answers' language in the window */
  lang: 'bn' | 'en';
  /** the admin key, when on the owner's device: saving and publishing notes */
  ownerKey?: () => string;
  /** localStorage key of the talk */
  store: string;
  /** after a note is saved or published */
  onNote?: () => void;
  /** the save / publish buttons (the law book's notes); off for other uses */
  notes?: boolean;
  /** more of the question's body, e.g. the case diary's table (ProNotesAI, decisions.md 211) */
  request?: (q: string) => Promise<Record<string, unknown>> | Record<string, unknown>;
  /** the Worker's reply as shown: text with [n] marks, its sources, and what is sent back as the talk */
  answer?: (j: Record<string, unknown>) => { text: string; sources: Source[]; raw?: string };
  /** a source with no address, opened in the page */
  onSource?: (s: Source) => void;
  hello?: { bn: string; en: string };
  foot?: { bn: string; en: string };
  /** a setting in the window's settings (⚙), e.g. sending names */
  toggle?: { label: { bn: string; en: string }; get(): boolean; set(v: boolean): void };
  /**
   * the window's ⚙ settings (decisions.md 230): where to look (laws, judgments or both) and how long the answer is,
   * sent with each question; `owner` draws the owner's own part (the research words) when the admin key is set
   */
  settings?: { scope?: boolean; length?: boolean; owner?: (box: HTMLElement, lang: 'bn' | 'en') => void };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

export function mountAssistant(o: AssistantOptions): { open: (q?: string) => void } {
  const VOICE = 'pn-ask-voice';
  const voice = cloudVoice(o.api);
  let playing = '';
  let lang = o.lang;
  const L = (bn: string, en: string) => (lang === 'en' ? en : bn);
  // the settings kept on this device (decisions.md 230)
  const SET = o.store + '-set';
  const set: { scope: 'all' | 'laws' | 'cases'; length: 'short' | 'long' } = { scope: 'all', length: 'short' };
  try { Object.assign(set, JSON.parse(localStorage.getItem(SET) ?? '{}')); } catch { /* storage off */ }
  const keepSet = () => { try { localStorage.setItem(SET, JSON.stringify(set)); } catch { /* storage off */ } };
  let talk: Turn[] = [];
  try { talk = JSON.parse(localStorage.getItem(o.store) ?? '[]'); } catch { talk = []; }
  const keep = () => { try { localStorage.setItem(o.store, JSON.stringify(talk.slice(-40))); } catch { /* storage off */ } };

  const root = document.createElement('div');
  root.className = 'pa';
  root.innerHTML = `
    <button type="button" class="pa-fab" data-testid="pa-fab" aria-label="${esc(o.name[o.lang])}"><span class="pa-star" aria-hidden="true">✦</span></button>
    <div class="pa-pill" data-testid="pa-pill" aria-hidden="true"></div>
    <section class="pa-win" role="dialog" aria-modal="false" hidden data-testid="pa-win">
      <header class="pa-head"><span class="pa-logo" aria-hidden="true">✦</span>
        <div class="pa-who"><b data-name></b><small><span class="pa-dot"></span> <span data-tag></span></small></div>
        <div class="pa-lang" role="group"><button type="button" data-lang="en">EN</button><button type="button" data-lang="bn">বাং</button></div>
        <button type="button" class="pa-icon" data-set data-testid="pa-set" aria-label="settings" aria-expanded="false">⚙</button>
        <button type="button" class="pa-icon" data-new data-testid="pa-new" aria-label="new">↺</button>
        <button type="button" class="pa-icon" data-close data-testid="pa-close" aria-label="close">✕</button></header>
      <div class="pa-settings" data-settings data-testid="pa-settings" hidden>
        <b data-set-title></b>
        <label class="pa-row"><span data-vlabel></span> <select data-voice data-testid="pa-voice"><option value="f"></option><option value="m"></option><option value="device"></option></select></label>
        ${o.settings?.scope ? '<label class="pa-row"><span data-slabel></span> <select data-scope data-testid="pa-scope"><option value="all"></option><option value="laws"></option><option value="cases"></option></select></label>' : ''}
        ${o.settings?.length ? '<label class="pa-row"><span data-llabel></span> <select data-length data-testid="pa-length"><option value="short"></option><option value="long"></option></select></label>' : ''}
        ${o.toggle ? '<label class="pa-row"><input type="checkbox" data-toggle data-testid="pa-toggle"> <span data-tlabel></span></label>' : ''}
        <div data-owner-set></div>
      </div>
      <div class="pa-body" data-body data-testid="pa-body"></div>
      <form class="pa-ask" data-form>
        <textarea rows="1" data-q data-testid="pa-q"></textarea>
        <button type="button" class="pa-icon pa-mic" data-mic data-testid="pa-mic" hidden aria-label="mic">🎙</button>
        <button type="submit" class="pa-send" data-testid="pa-send" aria-label="send">↑</button>
      </form>
      <p class="pa-foot" data-foot></p>
    </section>`;
  document.body.append(root);
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const win = $<HTMLElement>('.pa-win');
  const body = $<HTMLElement>('[data-body]');
  const q = $<HTMLTextAreaElement>('[data-q]');

  const label = () => {
    $('[data-name]').textContent = o.name[lang];
    $('[data-tag]').textContent = L('অনলাইন', 'Online') + ' · ' + o.tagline[lang];
    $('.pa-pill').textContent = L(`${o.name.bn}-কে জিজ্ঞেস করুন`, `Ask ${o.name.en}`);
    q.placeholder = o.placeholder[lang];
    $('[data-foot]').textContent = o.foot ? o.foot[lang] : L('উত্তর শুধু দ্রুত ধারণার জন্য; ভুল বা বাদ পড়া থাকতে পারে। আদালতে ব্যবহারের আগে মূল আইন বা রায় যাচাই করুন।', 'Answers may contain errors or omissions. Please verify all information against the original law or judgment.');
    if (o.toggle) $('[data-tlabel]').textContent = o.toggle.label[lang];
    $('[data-vlabel]').textContent = L('কণ্ঠ:', 'Voice:');
    const opts = root.querySelectorAll<HTMLOptionElement>('[data-voice] option');
    [L('অনলাইন কণ্ঠ — নারী', 'Online voice — woman'), L('অনলাইন কণ্ঠ — পুরুষ', 'Online voice — man'), L('ডিভাইসের কণ্ঠ', 'Device voice')].forEach((x, i) => (opts[i].textContent = x));
    root.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    $('[data-set-title]').textContent = L('সেটিংস', 'Settings');
    $('[data-set]').setAttribute('aria-label', L('সেটিংস', 'Settings'));
    if (o.settings?.scope) {
      $('[data-slabel]').textContent = L('কোথায় খুঁজবে:', 'Look in:');
      const so = root.querySelectorAll<HTMLOptionElement>('[data-scope] option');
      [L('আইন ও রায়', 'Laws and judgments'), L('শুধু আইন', 'Laws only'), L('শুধু রায়', 'Judgments only')].forEach((x, i) => (so[i].textContent = x));
    }
    if (o.settings?.length) {
      $('[data-llabel]').textContent = L('উত্তর:', 'Answer:');
      const lo = root.querySelectorAll<HTMLOptionElement>('[data-length] option');
      [L('ছোট', 'Short'), L('বিস্তারিত', 'In full')].forEach((x, i) => (lo[i].textContent = x));
    }
    const own = $('[data-owner-set]');
    own.innerHTML = '';
    if (o.settings?.owner && o.ownerKey?.()) o.settings.owner(own, lang);
  };

  /** an answer: [n] marks become small numbered chips that open the source */
  const answerHtml = (t: Turn) => {
    const src = new Map((t.sources ?? []).map((s) => [s.n, s]));
    // the source numbers in the answer's own script: an English answer on the Bangla page keeps 6, not ৬
    const bnText = /[\u0980-\u09ff]/.test(t.text) || (lang !== 'en' && !/[A-Za-z]/.test(t.text));
    const num = (n: number) => (bnText ? String(n).replace(/\d/g, (d) => BN_DIGITS[+d]) : String(n));
    const text = esc(t.text).replace(/\[(\d{1,2})\]/g, (_m, n) => {
      const s = src.get(+n);
      return s ? `<a class="pa-cite" ${s.url ? `href="${esc(s.url)}" target="_blank" rel="noopener"` : `href="#" data-src="${s.n}"`} title="${esc(s.label ?? s.title)}">${num(+n)}</a>` : '';
    }).replace(/\n/g, '<br>');
    const used = (t.sources ?? []).filter((s) => s.used || t.text.includes(`[${s.n}]`));
    return `<div class="pa-text">${text}</div>
      ${used.length ? `<div class="pa-srcs"><div class="pa-srch">${L('উৎস', 'Sources')}</div>${used.map((s) => `<a class="pa-src" data-testid="pa-src" ${s.url ? `href="${esc(s.url)}" target="_blank" rel="noopener"` : `href="#" data-src="${s.n}"`}><b>${num(s.n)}</b> ${esc(s.label ?? s.title)}</a>`).join('')}</div>` : ''}`;
  };

  const draw = () => {
    body.innerHTML = talk.length ? talk.map((t, i) => t.role === 'user'
      ? `<div class="pa-me" data-testid="pa-me">${esc(t.text)}</div>`
      : `<div class="pa-ai ${t.error ? 'err' : ''}" data-testid="pa-ai" data-turn="${i}"><span class="pa-logo sm" aria-hidden="true">✦</span><div class="pa-card">${t.error ? esc(t.text) : answerHtml(t)}
          ${t.error ? '' : `<div class="pa-acts"><button type="button" data-say="${i}" data-testid="pa-say">🔊 ${L('শুনুন', 'Listen')}</button><button type="button" data-copy="${i}">${L('কপি', 'Copy')}</button>
          ${o.notes && o.ownerKey?.() ? (t.saved ? `<span class="pa-ok" data-testid="pa-saved">✓ ${L('নোটে রাখা', 'Saved as a note')}</span>` : `<button type="button" data-save="${i}" data-testid="pa-save">${L('নোটে রাখুন', 'Save as note')}</button><button type="button" data-pub="${i}" data-testid="pa-pub">${L('প্রকাশ করুন', 'Publish')}</button>`) : ''}</div>`}</div></div>`).join('')
      : `<div class="pa-hello" data-testid="pa-hello">${o.hello ? esc(o.hello[lang]) : L('আইন, ধারা বা রায় নিয়ে প্রশ্ন করুন — বাংলায় বা ইংরেজিতে। উত্তর আসবে শুধু আইনের বই আর রেফারেন্স থেকে, প্রতিটা কথার পাশে উৎসসহ।', 'Ask about a law, a section or a judgment — in Bangla or English. Answers come only from the law book and the references, each point with its source.')}</div>`;
    body.scrollTop = body.scrollHeight;
  };

  const busy = (on: boolean) => {
    root.classList.toggle('pa-busy', on);
    if (on) body.insertAdjacentHTML('beforeend', `<div class="pa-ai pa-wait" data-testid="pa-wait"><span class="pa-logo sm">✦</span><div class="pa-card">${L('খুঁজছি…', 'Searching…')}</div></div>`);
    body.scrollTop = body.scrollHeight;
  };

  async function send(text: string): Promise<void> {
    text = text.trim();
    if (!text || root.classList.contains('pa-busy')) return;
    const history = talk.slice(-6).filter((t) => !t.error).map((t) => ({ role: t.role, text: t.raw ?? t.text }));
    talk.push({ role: 'user', text });
    draw();
    busy(true);
    try {
      const key = o.ownerKey?.();
      const r = await fetch(o.api + o.path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) }, body: JSON.stringify({ ...(await o.request?.(text)), q: text, history, lang, ...(o.settings?.scope ? { scope: set.scope } : {}), ...(o.settings?.length ? { length: set.length } : {}) }), signal: AbortSignal.timeout(90000) });
      const j = await r.json().catch(() => ({})) as { answer?: string; sources?: Source[]; error?: string };
      if (!r.ok || !j.answer) throw new Error(j.error || `${r.status}`);
      const a = o.answer ? o.answer(j as Record<string, unknown>) : { text: j.answer, sources: j.sources ?? [] };
      talk.push({ role: 'ai', text: a.text, sources: a.sources, ...('raw' in a && a.raw !== a.text ? { raw: a.raw } : {}) });
    } catch (e) {
      talk.push({ role: 'ai', error: true, text: L('উত্তর আনা গেল না', 'No answer came') + ` (${(e as Error).message})` });
    }
    keep();
    busy(false);
    draw();
  }

  async function note(i: number, pub: boolean): Promise<void> {
    const a = talk[i];
    const asked = talk.slice(0, i).reverse().find((t) => t.role === 'user')?.text ?? '';
    try {
      const r = await fetch(o.api + '/ask/notes', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + o.ownerKey!() }, body: JSON.stringify({ q: asked, answer: a.text, sources: (a.sources ?? []).filter((s) => a.text.includes(`[${s.n}]`)), public: pub }) });
      const j = await r.json() as { id?: number };
      if (j.id) { a.saved = j.id; keep(); draw(); o.onNote?.(); }
    } catch { /* the buttons stay */ }
  }

  body.addEventListener('click', (e) => {
    const src = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-src]');
    if (src) {
      e.preventDefault();
      const t = talk[+(src.closest<HTMLElement>('[data-turn]')?.dataset.turn ?? -1)];
      const s = t?.sources?.find((x) => x.n === +src.dataset.src!);
      if (s) o.onSource?.(s);
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.say) {
      const t = talk[+b.dataset.say].text.replace(/\s*\[\d+\]/g, '');
      const device = () => {
        const u = new SpeechSynthesisUtterance(t);
        u.lang = /[\u0980-\u09ff]/.test(t) ? 'bn-BD' : 'en-US';
        speechSynthesis.speak(u);
      };
      // a second tap on the playing answer stops it
      const was = playing;
      voice.stop();
      speechSynthesis.cancel();
      body.querySelectorAll('[data-say]').forEach((x) => x.classList.remove('on'));
      playing = '';
      if (was === b.dataset.say) return;
      playing = b.dataset.say;
      b.classList.add('on');
      const done = () => { b.classList.remove('on'); if (playing === b.dataset.say) playing = ''; };
      const v = voiceChoice(VOICE, 'f');
      if (v === 'device') { device(); return; }
      // the online voice through the Worker (Gemini, or Azure when set; decisions.md 213, 214); the device's own when it is not there
      voice.unlock();
      void voice.speak(t, { voice: v, onend: done }).then((ok) => { if (!ok && playing === b.dataset.say) { done(); device(); } });
    }
    if (b.dataset.copy) void navigator.clipboard?.writeText(talk[+b.dataset.copy].text);
    if (b.dataset.save) void note(+b.dataset.save, false);
    if (b.dataset.pub) void note(+b.dataset.pub, true);
  });

  // speaking the question, where the browser can (Safari, Chrome)
  const SR = (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;
  // The question spoken (decisions.md 215): recorded here, written down by Gemini through the Worker (/hear) — Bangla
  // in Bangla letters, English in English, whatever the EN/বাং switch says. The browser's own speech service (Safari
  // takes no Bangla) only where recording cannot run.
  const mic = $<HTMLButtonElement>('[data-mic]');
  const canRecord = PcmRecorder.supported();
  const addText = (t: string) => { q.value = (q.value ? q.value.trimEnd() + ' ' : '') + t.trim(); q.dispatchEvent(new Event('input')); q.focus(); };
  const browserSpeech = () => {
    if (!SR) return;
    const r = new SR();
    r.lang = lang === 'en' ? 'en-US' : 'bn-BD';
    r.interimResults = false;
    r.onresult = (ev) => addText(ev.results[0][0].transcript);
    mic.classList.add('on');
    r.onend = () => mic.classList.remove('on');
    r.start();
  };
  let rec: PcmRecorder | null = null;
  const hint = (t: string) => { const was = q.placeholder; q.placeholder = t; setTimeout(() => { if (q.placeholder === t) q.placeholder = was; }, 3500); };
  if (canRecord || SR) mic.hidden = false;
  mic.onclick = () => {
    if (rec) {
      const r = rec;
      rec = null;
      mic.classList.remove('on');
      let samples: Float32Array;
      try { samples = r.stop(); } catch { hint(L('কিছু শোনা যায়নি', 'Nothing was heard')); return; }
      if (peak(samples) < 0.01) { hint(L('কিছু শোনা যায়নি', 'Nothing was heard')); return; }
      mic.classList.add('wait');
      void fetch(o.api + '/hear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audio: toBase64(encodeWav(samples)), lang }), signal: AbortSignal.timeout(90000) })
        .then(async (res) => { const j = await res.json().catch(() => ({})) as { text?: string; error?: string }; if (!res.ok || typeof j.text !== 'string') throw new Error(j.error || String(res.status)); if (j.text.trim()) addText(cleanTranscript(j.text)); else hint(L('কিছু শোনা যায়নি', 'Nothing was heard')); })
        .catch(() => { hint(L('কথা লেখা গেল না; আবার চেষ্টা করুন', 'Could not write it down; try again')); })
        .finally(() => mic.classList.remove('wait'));
      return;
    }
    if (!canRecord) { browserSpeech(); return; }
    // started in the tap itself (iPad)
    const r = new PcmRecorder();
    rec = r;
    mic.classList.add('on');
    hint(L('বলুন… শেষ হলে মাইকে আবার চাপুন', 'Speak… tap the mic again when done'));
    r.start().catch(() => { if (rec === r) { rec = null; mic.classList.remove('on'); } browserSpeech(); });
  };

  $<HTMLFormElement>('[data-form]').addEventListener('submit', (e) => { e.preventDefault(); const t = q.value; q.value = ''; void send(t); });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $<HTMLFormElement>('[data-form]').requestSubmit(); } });
  q.addEventListener('input', () => { q.style.height = 'auto'; q.style.height = Math.min(140, q.scrollHeight) + 'px'; });
  // the window fits the screen that is really visible (an iPad's toolbars, the on-screen keyboard; decisions.md 215)
  // on a phone the window is the whole visible screen, pinned to it even while the keyboard is up or the page is
  // moved sideways (decisions.md 220)
  const phone = () => window.innerWidth <= 600 || window.matchMedia('(max-width: 600px)').matches;
  // the page's text size (অ−/অ+) zooms the whole page; sizes set here in screen pixels are zoomed with it, so they
  // are divided by the zoom first, or the window is wider and lower than the screen (the buttons and the question
  // box off it)
  const zoom = () => { const z = parseFloat((document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom || '1'); return z > 0 ? z : 1; };
  const fit = () => {
    const vv = window.visualViewport;
    const z = zoom();
    const h = (vv ? vv.height : window.innerHeight) / z;
    if (phone() && !win.hidden) {
      root.classList.add('pa-full');
      // the keyboard is up: the voice line and the note make room for the talk
      root.classList.toggle('pa-kb', !!vv && vv.height < window.innerHeight * 0.75);
      Object.assign(win.style, { left: (vv?.offsetLeft ?? 0) / z + 'px', top: (vv?.offsetTop ?? 0) / z + 'px', width: (vv?.width ?? window.innerWidth) / z + 'px', height: h + 'px', maxHeight: 'none' });
      return;
    }
    root.classList.remove('pa-full', 'pa-kb');
    Object.assign(win.style, { left: '', top: '', width: z === 1 ? '' : `min(400px, ${(window.innerWidth / z) - 32}px)`, height: '' });
    win.style.maxHeight = Math.max(260, h - 100) + 'px';
  };
  window.visualViewport?.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('scroll', fit);
  window.addEventListener('resize', fit);
  const shut = () => { win.hidden = true; root.classList.remove('pa-open', 'pa-full'); document.documentElement.classList.remove('pa-lock'); fit(); };
  const open = (ask?: string) => {
    win.hidden = false; root.classList.add('pa-open');
    if (phone()) document.documentElement.classList.add('pa-lock');
    fit(); draw(); if (ask) void send(ask); else q.focus();
  };
  $<HTMLButtonElement>('.pa-fab').onclick = () => (win.hidden ? open() : shut());
  $<HTMLButtonElement>('[data-close]').onclick = shut;
  $<HTMLButtonElement>('[data-new]').onclick = () => { talk = []; keep(); draw(); };
  root.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => (b.onclick = () => { lang = b.dataset.lang as 'bn' | 'en'; label(); draw(); }));
  {
    const sel = $<HTMLSelectElement>('[data-voice]');
    sel.value = voiceChoice(VOICE, 'f');
    sel.onchange = () => setVoiceChoice(VOICE, sel.value as VoiceChoice);
  }
  {
    const b = $<HTMLButtonElement>('[data-set]');
    const panel = $<HTMLElement>('[data-settings]');
    b.onclick = () => { panel.hidden = !panel.hidden; b.setAttribute('aria-expanded', String(!panel.hidden)); };
    const sc = root.querySelector<HTMLSelectElement>('[data-scope]');
    if (sc) { sc.value = set.scope; sc.onchange = () => { set.scope = sc.value as typeof set.scope; keepSet(); }; }
    const ln = root.querySelector<HTMLSelectElement>('[data-length]');
    if (ln) { ln.value = set.length; ln.onchange = () => { set.length = ln.value as typeof set.length; keepSet(); }; }
  }
  if (o.toggle) {
    const t = $<HTMLInputElement>('[data-toggle]');
    t.checked = o.toggle.get();
    t.onchange = () => o.toggle!.set(t.checked);
  }
  label();
  return { open };
}

interface SpeechRecognitionLike { lang: string; interimResults: boolean; start(): void; onresult: (e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void; onend: () => void }
