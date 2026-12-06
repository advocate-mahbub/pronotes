/**
 * The Custom Layout Generator (decisions.md 107) on apps.mahbuburrahman.bd/layout/: start from a template or
 * any layout file, set what each key types on each of its four layers (and the numpad), and take it out as
 * Avro (.avrolayout), OpenBangla (.json) or Keyman (.kmn + touch layout + .kps, built into an installable
 * .kmp by Keyman's own compiler). Drafts stay in this browser; nothing leaves the device.
 */
import JSZip from 'jszip';
import legacy from '../../src/bornona-engine/builtin-layouts.json';
import {
  PRO_NOTES_LAYOUT, US, LAYOUT_KEYS, SPLIT_ANNA, PHONE_LETTER_ROWS, splitRow, defaultPhonePages, keymanId, keymanKey, keymanBuildCommand, writeAvroLayout, writeOpenBanglaLayout,
  writeKeymanSource, writeKeymanTouchLayout, writeKeymanPackage, type LayoutMap, type LayoutMeta, type TouchOptions, type PhonePages,
} from '../../src/bornona-engine';
import { readLayoutFile } from '../../src/app/layout-files';
import { currentLang, langButton } from '../law/lang';
import { themeButton } from '../law/theme';

const en = currentLang() === 'en';
const T = (bn: string, eng: string) => (en ? eng : bn);
document.documentElement.lang = en ? 'en' : 'bn';
document.title = T('লেআউট বানান — ProNotes', 'Layout maker — ProNotes');

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};

// ---------------------------------------------------------------- templates
type Tpl = { id: string; bn: string; en: string; map: () => LayoutMap; touch?: Touch };
/** The iPad's keyboard in Keyman: split in two like ProNotes' own, with the anna-ganda signs in the gap (decisions.md 108). */
type Touch = { split: boolean; anna: boolean; phone?: 'iphone' | 'full'; pages?: PhonePages; hidden?: string[]; text?: Record<string, string[]>; rows?: string[][] };
const old = (id: string) => (legacy as { id: string; map: LayoutMap }[]).find((l) => l.id === id)?.map ?? {};
const qwerty = (): LayoutMap => Object.fromEntries(LAYOUT_KEYS.map((c) => [c, [US[c][0], US[c][1]]]));
const TEMPLATES: Tpl[] = [
  { id: 'pronotes', bn: 'ProNotes (বর্ণনা + আনা-গণ্ডা)', en: 'ProNotes (Bornona + anna-ganda)', map: () => PRO_NOTES_LAYOUT.map },
  { id: 'pronotes-split', bn: 'ProNotes Split (iPad-এ দুই ভাগ, মাঝে আনা-গণ্ডা)', en: 'ProNotes Split (iPad in two, anna-ganda between)', map: () => PRO_NOTES_LAYOUT.map, touch: { split: true, anna: true } },
  { id: 'bornona', bn: 'বর্ণনা', en: 'Bornona', map: () => old('bornona') },
  { id: 'national', bn: 'জাতীয় (বাংলাদেশ কম্পিউটার কাউন্সিল)', en: 'National (Bangladesh Computer Council)', map: () => old('national') },
  { id: 'probhat', bn: 'প্রভাত', en: 'Probhat', map: () => old('probhat') },
  { id: 'avroeasy', bn: 'অভ্র ইজি', en: 'Avro Easy', map: () => old('avroeasy') },
  { id: 'blank', bn: 'ফাঁকা (শুধু QWERTY)', en: 'Blank (QWERTY only)', map: qwerty },
];
const copy = (m: LayoutMap): LayoutMap => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, [...v]]));

// ---------------------------------------------------------------- drafts (this browser only)
type Draft = { id: string; meta: LayoutMeta; map: LayoutMap; updated: number; touch?: Touch };
const KEY = 'pn-layout-drafts';
let drafts: Draft[] = [];
try { drafts = JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { /* storage off */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(drafts)); } catch { say(T('এই ব্রাউজারে জমা রাখা গেল না', 'Could not keep it in this browser'), true); } };
const newDraft = (meta: LayoutMeta, map: LayoutMap): Draft => ({ id: Date.now().toString(36), meta, map: copy(map), updated: Date.now() });
let cur: Draft = drafts[0] ?? (drafts[0] = newDraft({ name: T('আমার লেআউট', 'My layout'), developer: '', version: '1.0', comment: '' }, PRO_NOTES_LAYOUT.map));
let layer = 0;
// the phone/iPad preview: which page
let page = 'default';
let sel: string | null = null;
// a sign chosen on the phone preview: "row-cell" of the page shown
let signSel: string | null = null;
const touch = () => { cur.updated = Date.now(); store(); };

// ---------------------------------------------------------------- the page
const LAYERS = [T('সাধারণ', 'Normal'), 'Shift', 'AltGr', 'Shift + AltGr'];
const ROWS = [
  ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'],
  ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', 'Backslash'],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'],
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'],
];
const NP_ROWS = [['Numpad7', 'Numpad8', 'Numpad9', 'NumpadDivide'], ['Numpad4', 'Numpad5', 'Numpad6', 'NumpadMultiply'], ['Numpad1', 'Numpad2', 'Numpad3', 'NumpadSubtract'], ['Numpad0', 'NumpadDecimal', 'NumpadAdd']];
const NP_LABEL: Record<string, string> = { NumpadDivide: '/', NumpadMultiply: '*', NumpadSubtract: '-', NumpadAdd: '+', NumpadDecimal: '.' };
const usLabel = (code: string) => (code.startsWith('Numpad') ? NP_LABEL[code] ?? code.slice(6) : US[code]);
const cell = (code: string, l: number) => cur.map[code]?.[l] ?? '';
/** A combining mark or an invisible joiner shows on a dotted circle / by name. */
const show = (s: string) => {
  if (s === '‌') return 'ZWNJ';
  if (s === '‍') return 'ZWJ';
  return /^\p{M}/u.test(s) ? '◌' + s : s;
};
const codepoints = (s: string) => [...s].map((c) => 'U+' + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join(' ');
/** "U+09CD" (or several) typed into a box become the characters. */
/** Numbers in the page's own digits. */
const N = (n: number | string) => (en ? String(n) : String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]));
const fromInput = (s: string) => s.replace(/U\+([0-9A-Fa-f]{4,6})\s?/g, (_, x) => String.fromCodePoint(parseInt(x, 16)));

const root = document.getElementById('lg')!;
const sayEl = h('p', { class: 'say', role: 'status', 'data-testid': 'lg-say' });
function say(text: string, warn = false) { sayEl.textContent = text; sayEl.className = 'say' + (warn ? ' warn' : ''); }

function draw() {
  root.replaceChildren(
    h('div', { class: 'lg-head' }, h('h1', {}, T('লেআউট বানান', 'Layout maker')), h('span', { class: 'lg-head-tools' }, themeButton(), langButton())),
    h('p', { class: 'lead' }, T('যেকোনো কী-তে, চার লেয়ারের যেকোনোটায়, কী বসবে ঠিক করুন; তারপর Avro, OpenBangla বা Keyman ফাইল নিন — কম্পিউটার, Mac, ফোন, iPad সবখানে চলবে। কাজ এই ব্রাউজারেই থাকে, কোথাও পাঠানো হয় না।',
      'Set what any key types on any of its four layers, then take it out as an Avro, OpenBangla or Keyman file, for computers, Macs, phones and iPads. Your work stays in this browser; nothing is sent anywhere.')),
    drawStart(), drawMeta(), drawKeys(), drawEdit(), drawTouch(), drawExport(), sayEl,
  );
}

function drawStart() {
  const pick = h('select', { 'data-testid': 'lg-draft', 'aria-label': T('খসড়া', 'Draft') }) as HTMLSelectElement;
  for (const d of drafts) pick.append(new Option(d.meta.name || T('নামহীন', 'Untitled'), d.id, false, d.id === cur.id));
  pick.onchange = () => { cur = drafts.find((d) => d.id === pick.value) ?? cur; sel = null; draw(); };
  const tpl = h('select', { 'data-testid': 'lg-template', 'aria-label': T('টেমপ্লেট', 'Template') }) as HTMLSelectElement;
  tpl.append(new Option(T('নতুন — টেমপ্লেট থেকে…', 'New, from a template…'), ''));
  for (const t of TEMPLATES) tpl.append(new Option(en ? t.en : t.bn, t.id));
  tpl.onchange = () => {
    const t = TEMPLATES.find((x) => x.id === tpl.value);
    if (!t) return;
    cur = newDraft({ name: (en ? t.en : t.bn).replace(/ \(.*\)$/, '') + T(' (নিজের)', ' (own)'), developer: '', version: '1.0', comment: T('ভিত্তি: ', 'Based on: ') + (en ? t.en : t.bn) }, t.map());
    cur.touch = { split: false, anna: false, ...(t.touch ?? {}) };
    drafts.unshift(cur); sel = null; touch(); draw();
    say(T('নতুন খসড়া: ', 'New draft: ') + cur.meta.name);
  };
  const file = h('input', { type: 'file', accept: '.avrolayout,.json,.kmx,.kmp', hidden: '', 'data-testid': 'lg-import-file' }) as HTMLInputElement;
  file.onchange = async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    try {
      const [l] = await readLayoutFile(f);
      cur = newDraft({ name: l.name + T(' (নিজের)', ' (own)'), developer: l.dev ?? '', version: '1.0', comment: T('ভিত্তি: ', 'Based on: ') + f.name }, l.map);
      drafts.unshift(cur); sel = null; touch(); draw();
      say(T('খোলা হলো: ', 'Opened: ') + f.name + (l.kmx ? T(' — এই Keyman কিবোর্ডের নিয়মগুলো (যেমন যুক্তাক্ষর) আসেনি, শুধু প্রতিটা কী-র অক্ষর', '. Only each key’s characters came in, not this Keyman keyboard’s rules (such as conjuncts)') : ''), Boolean(l.kmx));
    } catch (e) { say((e as Error).message, true); }
  };
  const open = h('button', { type: 'button', class: 'btn', 'data-testid': 'lg-import' }, T('ফাইল থেকে খুলুন…', 'Open a file…'));
  open.onclick = () => file.click();
  const del = h('button', { type: 'button', class: 'btn', 'data-testid': 'lg-delete' }, T('এই খসড়া মুছুন', 'Delete this draft'));
  del.onclick = () => {
    if (!confirm(T('“' + cur.meta.name + '” মুছবেন?', 'Delete “' + cur.meta.name + '”?'))) return;
    drafts = drafts.filter((d) => d.id !== cur.id);
    if (!drafts.length) drafts.push(newDraft({ name: T('আমার লেআউট', 'My layout'), developer: '', version: '1.0', comment: '' }, PRO_NOTES_LAYOUT.map));
    cur = drafts[0]; sel = null; store(); draw();
  };
  return h('section', { class: 'card bar' }, pick, tpl, open, file, del);
}

function drawMeta() {
  const field = (label: string, k: keyof LayoutMeta, wide = false) => {
    const box = (k === 'comment' ? h('textarea', { 'data-testid': 'lg-' + k }) : h('input', { type: 'text', 'data-testid': 'lg-' + k })) as HTMLInputElement;
    box.value = cur.meta[k];
    box.oninput = () => { cur.meta[k] = box.value; touch(); if (k === 'name') { const o = root.querySelector<HTMLSelectElement>('[data-testid=lg-draft]')?.selectedOptions[0]; if (o) o.text = box.value; } };
    return h('label', wide ? { class: 'wide' } : {}, label, box);
  };
  return h('section', { class: 'card meta' }, field(T('নাম', 'Name'), 'name'), field(T('নির্মাতা', 'Made by'), 'developer'), field(T('ভার্সন', 'Version'), 'version'), field(T('মন্তব্য', 'Comment'), 'comment', true));
}

function keyButton(code: string) {
  const v = cell(code, code.startsWith('Numpad') ? 0 : layer);
  const other = code.startsWith('Numpad') ? '' : layer % 2 === 0 ? cell(code, layer + 1) : '';
  const b = h('button', { type: 'button', class: 'lk' + (v ? '' : ' empty'), 'data-code': code, 'aria-pressed': String(sel === code), 'aria-label': (usLabel(code) ?? code) + ': ' + (v || T('ফাঁকা', 'empty')) },
    h('span', { class: 'm' + ([...v].length > 2 ? ' long' : '') }, v ? show(v) : '·'),
    h('span', { class: 'u' }, (usLabel(code) ?? '').slice(0, code.startsWith('Numpad') ? 1 : 2)),
    other ? h('span', { class: 'o' }, show(other)) : '');
  b.onclick = () => { sel = code; draw(); root.querySelector<HTMLInputElement>('[data-testid=lg-cell-' + (code.startsWith('Numpad') ? 0 : layer) + ']')?.focus(); };
  return b;
}

function drawKeys() {
  const tabs = h('div', { class: 'layers', role: 'tablist' });
  LAYERS.forEach((name, i) => {
    const b = h('button', { type: 'button', role: 'tab', 'aria-pressed': String(layer === i), 'data-testid': 'lg-layer-' + i }, name);
    b.onclick = () => { layer = i; draw(); };
    tabs.append(b);
  });
  const tc = cur.touch ?? { split: false, anna: false };
  // split (the iPad in Keyman): each row cut where ProNotes cuts its own split keyboard, the gap between
  const gapEl = (ri: number) => h('div', { class: 'gap' + (tc.anna ? ' anna' : ''), 'aria-hidden': 'true' }, ...(tc.anna ? SPLIT_ANNA[ri].map((s) => h('span', {}, s)) : []));
  const kbd = h('div', { class: 'kbd' + (tc.split ? ' split' : ''), 'data-testid': 'lg-keyboard' }, ...ROWS.map((r, i) => {
    if (!tc.split) return h('div', { class: 'r r' + i }, ...r.map(keyButton));
    const [l, rr] = splitRow(r, false);
    return h('div', { class: 'r r' + i }, ...l.map(keyButton), gapEl(i), ...rr.map(keyButton));
  }), ...(tc.split && tc.anna ? [h('div', { class: 'r r4' }, h('div', { class: 'sp' }, T('স্পেস', 'space')), gapEl(4), h('div', { class: 'sp' }, T('স্পেস', 'space')))] : []));
  const np = h('details', { class: 'card' }, h('summary', {}, T('নমপ্যাড', 'Numpad')), h('div', { class: 'np', 'data-testid': 'lg-numpad' }, ...NP_ROWS.flat().map(keyButton)));
  return h('section', { class: 'card', style: 'display:grid;gap:10px' }, tabs, kbd,
    tc.split ? h('p', { class: 'note' }, T('দুই ভাগ শুধু Keyman-এর iPad লেআউটে যায়, ProNotes-এর নিজের Split কিবোর্ডের মতো করে কাটা (৭, Y, H, B থেকে ডান হাত); ফোন পুরো কিবোর্ডই পায়। Avro আর OpenBangla কম্পিউটারের কিবোর্ড, সেখানে ভাগের প্রশ্ন নেই। নিচের সারিতে দুই হাতের কাছেই স্পেস।',
      'The split goes into Keyman’s iPad layout only, cut like ProNotes’ own split keyboard (the right hand from 7, Y, H, B); the phone keeps the whole keyboard. Avro and OpenBangla are computer keyboards, so they have no split. The bottom row has a space under each thumb.')) : '',
    h('p', { class: 'note' }, T('বড় অক্ষর = এই লেয়ারে কী বসবে; কোণের ছোটটা = তার Shift; ডানে নিচে = ইংরেজি কিবোর্ডে কী-টার ছাপা অক্ষর। কী চাপলে নিচে বদলানো যাবে।',
      'Big = what this layer types; the small one in the corner = its Shift; bottom right = the letter printed on an English keyboard. Tap a key to change it below.')), np);
}

function drawEdit() {
  if (!sel) return h('section', { class: 'card edit', 'data-testid': 'lg-edit' }, h('p', { class: 'note' }, T('একটা কী বাছুন।', 'Choose a key.')));
  const code = sel;
  const n = code.startsWith('Numpad') ? 1 : 4;
  const cells = h('div', { class: 'cells' });
  for (let i = 0; i < n; i++) {
    const box = h('input', { type: 'text', 'data-testid': 'lg-cell-' + i, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }) as HTMLInputElement;
    box.value = cell(code, i);
    const cp = h('span', { class: 'cp', 'data-testid': 'lg-cp-' + i }, codepoints(box.value));
    box.oninput = () => {
      const v = fromInput(box.value);
      if (v !== box.value) box.value = v;
      const row = (cur.map[code] ??= []);
      while (row.length <= i) row.push('');
      row[i] = v;
      while (row.length > 1 && !row[row.length - 1]) row.pop();
      cp.textContent = codepoints(v);
      touch();
      const k = root.querySelector<HTMLElement>(`.lk[data-code="${code}"]`);
      if (k) k.replaceWith(keyButton(code));
    };
    cells.append(h('label', { class: 'cell' }, n === 1 ? T('অক্ষর', 'Character') : LAYERS[i], box, cp));
  }
  const clear = h('button', { type: 'button', class: 'btn', 'data-testid': 'lg-clear' }, T('কী-টা খালি করুন', 'Empty this key'));
  // left off the phone and iPad keyboards (the computer keeps it)
  const hid = h('input', { type: 'checkbox', 'data-testid': 'lg-hide' }) as HTMLInputElement;
  const hiddenNow = new Set(cur.touch?.hidden ?? []);
  hid.checked = hiddenNow.has(code);
  hid.disabled = code.startsWith('Numpad');
  hid.onchange = () => {
    if (hid.checked) hiddenNow.add(code); else hiddenNow.delete(code);
    cur.touch = { ...(cur.touch ?? { split: false, anna: false }), hidden: [...hiddenNow] };
    touch(); draw();
  };
  clear.onclick = () => { delete cur.map[code]; touch(); draw(); };
  return h('section', { class: 'card edit', 'data-testid': 'lg-edit' },
    h('h2', {}, T('কী: ', 'Key: ') + (usLabel(code) ?? code)),
    cells,
    h('p', { class: 'note' }, T('এক কী-তে কয়েকটা অক্ষরও বসে (যেমন ক্ষ)। চোখে না দেখা অক্ষরের জন্য কোড লিখুন: U+200C (ZWNJ), U+200D (ZWJ), U+09CD (হসন্ত)।',
      'A key can type several characters (such as ক্ষ). For characters you cannot see, type the code: U+200C (ZWNJ), U+200D (ZWJ), U+09CD (hasanta).')),
    h('div', { class: 'bar' }, clear, h('label', { class: 'chk' }, hid, T('ফোন/iPad কিবোর্ডে দেখাবে না', 'Leave off the phone/iPad keyboard'))));
}

// ---------------------------------------------------------------- the phone and iPad (Keyman's touch keyboards)
/** Keyman's id for a key that types its own text. */
const uid = (s: string) => 'U_' + [...s].map((c) => c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join('_');
type PKey = { id: string; text: string; sp?: number; width?: number; nextlayer?: string; sk?: PKey[] };
type PLayer = { id: string; row: { key: PKey[] }[] };
const SPECIAL: Record<string, string> = { '*Shift*': '⇧', '*BkSp*': '⌫', '*Enter*': '↵', '*Menu*': '🌐' };
const PAGE_NAMES: Record<string, [string, string]> = {
  default: ['অক্ষর', 'Letters'], shift: ['Shift', 'Shift'], numeric: ['১২৩', '123'], symbol: ['#+=', '#+='], marks: ['চিহ্ন', 'Signs'],
  rightalt: ['AltGr', 'AltGr'], 'rightalt-shift': ['Shift + AltGr', 'Shift + AltGr'],
};
const touchOptions = (): TouchOptions => {
  const tc = cur.touch ?? { split: false, anna: false };
  return { split: tc.split, anna: tc.anna, phone: tc.phone ?? 'iphone', pages: tc.pages, hidden: tc.hidden, text: tc.text, rows: tc.rows };
};

function drawTouch() {
  const tc: Touch = cur.touch ?? { split: false, anna: false };
  const set = (patch: Partial<Touch>) => { cur.touch = { ...tc, ...patch }; touch(); draw(); };
  const check = (label: string, k: 'split' | 'anna', testid: string, disabled = false) => {
    const box = h('input', { type: 'checkbox', 'data-testid': testid }) as HTMLInputElement;
    box.checked = Boolean(tc[k]);
    box.disabled = disabled;
    box.onchange = () => set({ [k]: box.checked });
    return h('label', { class: 'chk' }, box, label);
  };
  const style = h('select', { 'data-testid': 'lg-phone-style', 'aria-label': T('ফোন লেআউট', 'Phone layout') }) as HTMLSelectElement;
  style.append(new Option(T('ফোন: iPhone-এর মতো (ProNotes)', 'Phone: like the iPhone (ProNotes)'), 'iphone'), new Option(T('ফোন: পুরো কিবোর্ড এক পাতায়', 'Phone: the whole keyboard on one page'), 'full'));
  style.value = tc.phone ?? 'iphone';
  style.onchange = () => { page = 'default'; set({ phone: style.value as 'iphone' | 'full' }); };

  // the preview is drawn from the very file the Keyman zip will hold
  const json = JSON.parse(writeKeymanTouchLayout(cur.map, touchOptions())) as { phone: { layer: PLayer[] }; tablet: { layer: PLayer[] } };
  const phoneLayers = json.phone.layer.filter((l) => !l.id.startsWith('rightalt') || (tc.phone ?? 'iphone') === 'full');
  const views: { id: string; dev: 'phone' | 'tablet'; layer: PLayer }[] = [
    ...phoneLayers.map((l) => ({ id: l.id, dev: 'phone' as const, layer: l })),
    { id: 'ipad', dev: 'tablet', layer: json.tablet.layer[0] },
  ];
  if (!views.some((v) => v.id === page)) page = 'default';
  const tabs = h('div', { class: 'layers', role: 'tablist', 'data-testid': 'lg-phone-pages' });
  for (const v of views) {
    const b = h('button', { type: 'button', role: 'tab', 'aria-pressed': String(v.id === page), 'data-testid': 'lg-page-' + v.id }, v.id === 'ipad' ? 'iPad' : en ? PAGE_NAMES[v.id]?.[1] ?? v.id : PAGE_NAMES[v.id]?.[0] ?? v.id);
    b.onclick = () => { page = v.id; draw(); };
    tabs.append(b);
  }
  const view = views.find((v) => v.id === page)!;
  const pages = tc.pages ?? defaultPhonePages(cur.map);
  const which = ({ numeric: 'sym1', symbol: 'sym2', marks: 'marks' } as const)[page as 'numeric'];
  const iphone = (tc.phone ?? 'iphone') === 'iphone';
  // which key a preview key is (decisions.md 112): a letter by its Keyman id, a sign by its place on its page
  const idToCode = new Map<string, string>(LAYOUT_KEYS.map((c) => [keymanKey(c), c]));
  for (const [c, v] of Object.entries(tc.text ?? {})) for (const t of v) if (t) idToCode.set(uid(t), c);
  const signAt = (ri: number, ki: number, n: number) => {
    if (!which || !iphone || view.dev !== 'phone' || ri > 2 || (ri === 2 && (ki === 0 || ki === n - 1))) return null;
    const filled = pages[which][ri].map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    const ci = filled[ri === 2 ? ki - 1 : ki];
    return ci === undefined ? null : `${ri}-${ci}`;
  };
  const LAYER_OF: Record<string, number> = { default: 0, shift: 1, rightalt: 2, 'rightalt-shift': 3, ipad: 0 };
  const preview = h('div', { class: 'phone ' + view.dev, 'data-testid': 'lg-phone' }, ...view.layer.row.map((r, ri) => h('div', { class: 'pr' },
    ...r.key.map((k, ki) => {
      const blank = k.sp === 10;
      const label = SPECIAL[k.text] ?? (k.id === 'K_SPACE' || k.id === 'U_0020' ? '' : show(k.text));
      const code = !which && !k.sp ? idToCode.get(k.id) : undefined;
      const sign = which && !k.sp ? signAt(ri, ki, r.key.length) : null;
      const picked = (code && code === sel) || (sign && sign === signSel);
      const el = h('span', { class: 'pk' + (k.sp === 1 || k.sp === 2 ? ' fn' : '') + (blank ? ' blank' : '') + (k.sk ? ' has-sk' : '') + (code || sign ? ' tap' : '') + (picked ? ' sel' : ''), style: `flex:${(k.width ?? 100) / 100} 1 0`, 'data-id': k.id }, label);
      if (k.sk) el.title = k.sk.map((s) => s.text).join(' ');
      if (code) {
        el.dataset.code = code;
        el.onclick = () => { sel = code; signSel = null; draw(); root.querySelector<HTMLInputElement>(`[data-testid=lg-tcell-${LAYER_OF[page] ?? 0}]`)?.focus({ preventScroll: true }); root.querySelector('[data-testid=lg-tedit]')?.scrollIntoView({ block: 'nearest' }); };
      } else if (sign) {
        el.dataset.cell = sign;
        el.onclick = () => { signSel = sign; draw(); const box = root.querySelector<HTMLInputElement>(`[data-testid=lg-sign-${sign}]`); box?.focus({ preventScroll: true }); box?.select(); box?.scrollIntoView({ block: 'nearest' }); };
      }
      return el;
    }))));

  // the sign pages: each cell can be changed, or emptied (no key)
  let grid: HTMLElement | string = '';
  if (iphone && which) {
    grid = h('div', { class: 'sgrid', 'data-testid': 'lg-sign-grid' }, ...pages[which].map((r, ri) => h('div', { class: 'sr' }, ...r.map((v, ci) => {
      const box = h('input', { type: 'text', value: v, 'data-testid': `lg-sign-${ri}-${ci}`, autocomplete: 'off', spellcheck: 'false', 'aria-label': T('ঘর', 'Cell') + ` ${ri + 1}.${ci + 1}` }) as HTMLInputElement;
      if (signSel === `${ri}-${ci}`) box.classList.add('sel');
      box.onchange = () => {
        const next: PhonePages = JSON.parse(JSON.stringify(pages));
        next[which][ri][ci] = fromInput(box.value.trim());
        set({ pages: next });
      };
      return box;
    }))));
  }
  const reset = h('button', { type: 'button', class: 'btn', 'data-testid': 'lg-pages-reset' }, T('চিহ্নের পাতা ProNotes-এর মতো ফিরিয়ে আনুন', 'Set the sign pages back to ProNotes’'));
  reset.onclick = () => set({ pages: undefined });
  const hiddenN = tc.hidden?.length ?? 0;
  return h('section', { class: 'card', style: 'display:grid;gap:10px', 'data-testid': 'lg-touch' },
    h('h2', {}, T('ফোন ও iPad (Keyman)', 'Phone and iPad (Keyman)')),
    h('div', { class: 'bar' }, style,
      check(T('iPad-এ দুই ভাগ (Split)', 'iPad in two (split)'), 'split', 'lg-split'),
      check(T('মাঝে আনা-গণ্ডা', 'Anna-ganda in the gap'), 'anna', 'lg-split-anna', !tc.split)),
    tabs, preview,
    h('p', { class: 'note' }, T('যেকোনো অক্ষর বা চিহ্নের কী-তে চাপ দিয়ে বদলান।', 'Tap any letter or sign key to change it.')),
    !which && sel && !sel.startsWith('Numpad') ? drawTouchKey(sel, tc, set) : '',
    grid ? h('p', { class: 'note' }, T('ঘরে লিখে চিহ্ন বদলান; ঘর খালি করলে কী-টা উঠে যায়। U+XXXX কোডও চলে।', 'Type in a cell to change its sign; an empty cell is no key. U+XXXX codes work too.')) : '',
    grid, grid ? h('div', { class: 'bar' }, reset) : '',
    h('p', { class: 'note' }, T(
      'iPhone-এর মতো লেআউটে অক্ষরের পাতায় সংখ্যা ১০ · Q সারি ১০ · A সারি ৯ · ⇧ ৭ ⌫; বাকি চিহ্ন ১২৩ আর #+= পাতায়; #+= চেপে ধরলে নিজের চিহ্নের পাতা। AltGr-এর অক্ষর পেতে অক্ষরটা চেপে ধরুন (দাগ দেওয়া কী)। ' + (hiddenN ? `${hiddenN}টা কী ফোন/iPad-এ দেখানো হচ্ছে না। ` : '') + 'এটা Keyman-এর ফাইল থেকেই আঁকা; Keyman অ্যাপে রং আর মাপ তার নিজের মতো।',
      'In the iPhone-like layout the letters page has digits 10 · Q row 10 · A row 9 · ⇧ 7 ⌫; the other signs are on the 123 and #+= pages; holding #+= opens your own signs page. For the AltGr letters, hold the letter (the marked keys). ' + (hiddenN ? `${hiddenN} keys are left off the phone/iPad. ` : '') + 'Drawn from the Keyman file itself; the Keyman app uses its own colours and sizes.')));
}

// ---------------------------------------------------------------- pictures of the layout (Avro and OpenBangla show them)
async function picture(layers: [number, number]): Promise<HTMLCanvasElement> {
  try { await document.fonts.load('20px Kalpurush'); } catch { /* the system font then */ }
  const W = 824, H = 303, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  const kw = (W - 16) / 13.6, kh = (H - 16) / 4;
  ROWS.forEach((r, ri) => r.forEach((code, i) => {
    const x = 8 + [0, 0.5, 0.8, 1.2][ri] * kw + i * kw, y = 8 + ri * kh;
    g.strokeStyle = '#999999'; g.lineWidth = 1; g.strokeRect(x + 2, y + 2, kw - 4, kh - 4);
    g.fillStyle = '#888888'; g.font = '11px sans-serif'; g.fillText(US[code] ?? '', x + kw - 22, y + kh - 8);
    g.fillStyle = '#000000'; g.font = '22px Kalpurush, "Noto Sans Bengali", sans-serif';
    g.fillText(show(cell(code, layers[0])), x + 8, y + kh - 12);
    g.fillStyle = '#1d3b8f'; g.font = '16px Kalpurush, "Noto Sans Bengali", sans-serif';
    g.fillText(show(cell(code, layers[1])), x + 8, y + 22);
  }));
  return c;
}
/** A canvas as a 24-bit BMP (Avro's pictures), base64. */
function bmp(c: HTMLCanvasElement): string {
  const { width: w, height: hgt } = c;
  const px = c.getContext('2d')!.getImageData(0, 0, w, hgt).data;
  const row = Math.ceil((w * 3) / 4) * 4, size = 54 + row * hgt;
  const b = new Uint8Array(size), v = new DataView(b.buffer);
  b[0] = 0x42; b[1] = 0x4d; v.setUint32(2, size, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true);
  v.setInt32(18, w, true); v.setInt32(22, hgt, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * hgt, true);
  for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
    const s = ((hgt - 1 - y) * w + x) * 4, d = 54 + y * row + x * 3;
    b[d] = px[s + 2]; b[d + 1] = px[s + 1]; b[d + 2] = px[s];
  }
  let bin = '';
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(bin);
}
const png = (c: HTMLCanvasElement) => c.toDataURL('image/png').split(',')[1];

/**
 * One key on the phone and iPad (decisions.md 112): what it types there if not what the computer types, and its
 * place in the phone's rows.
 */
function drawTouchKey(code: string, tc: Touch, set: (patch: Partial<Touch>) => void) {
  const names = [T('অক্ষর', 'Letter'), 'Shift', T('চেপে ধরলে', 'Held'), T('Shift-এ চেপে ধরলে', 'Held on Shift')];
  const own = tc.text?.[code] ?? [];
  const cells = h('div', { class: 'cells' });
  names.forEach((name, i) => {
    const box = h('input', { type: 'text', 'data-testid': 'lg-tcell-' + i, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: cell(code, i) ? show(cell(code, i)) : '—' }) as HTMLInputElement;
    box.value = own[i] ?? '';
    box.onchange = () => {
      const text = { ...(tc.text ?? {}) };
      const row = [...(text[code] ?? [])];
      while (row.length <= i) row.push('');
      row[i] = fromInput(box.value.trim());
      while (row.length && !row[row.length - 1]) row.pop();
      if (row.length) text[code] = row; else delete text[code];
      set({ text: Object.keys(text).length ? text : undefined });
    };
    cells.append(h('label', { class: 'cell' }, name, box));
  });
  const reset = h('button', { type: 'button', class: 'btn', 'data-testid': 'lg-tcell-reset' }, T('কম্পিউটারের মতোই রাখুন', 'Same as the computer'));
  reset.onclick = () => { const text = { ...(tc.text ?? {}) }; delete text[code]; set({ text: Object.keys(text).length ? text : undefined }); };

  // its place among the phone's rows (the iPhone-like layout only)
  let arrange: HTMLElement | string = '';
  if ((tc.phone ?? 'iphone') === 'iphone') {
    const rows = (tc.rows ?? PHONE_LETTER_ROWS).map((r) => [...r]);
    const ri = rows.findIndex((r) => r.includes(code));
    const put = (next: string[][]) => set({ rows: next });
    const btn = (label: string, testid: string, title: string, fn: () => void, off = false) => {
      const b = h('button', { type: 'button', class: 'btn', 'data-testid': testid, title, 'aria-label': title }, label) as HTMLButtonElement;
      b.disabled = off; b.onclick = fn; return b;
    };
    let tools: HTMLElement;
    if (ri >= 0) {
      const ci = rows[ri].indexOf(code);
      const swap = (d: number) => { const r = rows[ri]; [r[ci], r[ci + d]] = [r[ci + d], r[ci]]; put(rows); };
      const shift = (d: number) => { rows[ri].splice(ci, 1); rows[ri + d].splice(Math.min(ci, rows[ri + d].length), 0, code); put(rows); };
      tools = h('div', { class: 'bar' },
        h('span', { class: 'note', 'data-testid': 'lg-place' }, T(`সারি ${N(ri + 1)}, ঘর ${N(ci + 1)}`, `Row ${ri + 1}, place ${ci + 1}`)),
        btn('◀', 'lg-move-left', T('বাঁয়ে', 'Left'), () => swap(-1), ci === 0),
        btn('▶', 'lg-move-right', T('ডানে', 'Right'), () => swap(1), ci === rows[ri].length - 1),
        btn('▲', 'lg-move-up', T('উপরের সারিতে', 'To the row above'), () => shift(-1), ri === 0),
        btn('▼', 'lg-move-down', T('নিচের সারিতে', 'To the row below'), () => shift(1), ri === rows.length - 1),
        btn('✕', 'lg-move-out', T('ফোন থেকে সরান', 'Off the phone'), () => { rows[ri].splice(ci, 1); put(rows); }));
    } else {
      const to = h('select', { 'data-testid': 'lg-move-row', 'aria-label': T('কোন সারিতে', 'Which row') }) as HTMLSelectElement;
      rows.forEach((_, i) => to.append(new Option(T(`সারি ${N(i + 1)}`, `Row ${i + 1}`), String(i))));
      tools = h('div', { class: 'bar' },
        h('span', { class: 'note', 'data-testid': 'lg-place' }, T('ফোনের সারিতে নেই।', 'Not on the phone’s rows.')),
        to, btn(T('যোগ করুন', 'Add'), 'lg-move-in', T('সারির শেষে যোগ করুন', 'Add at the end of the row'), () => { rows[Number(to.value)].push(code); put(rows); }));
    }
    const counts = rows.map((r) => r.length);
    const back = btn(T('সারিগুলো ProNotes-এর মতো', 'Rows as ProNotes’'), 'lg-rows-reset', T('সারিগুলো ProNotes-এর মতো', 'Rows as ProNotes’'), () => set({ rows: undefined }), !tc.rows);
    arrange = h('div', { style: 'display:grid;gap:6px' },
      h('h3', {}, T('ফোনে জায়গা', 'Place on the phone')), tools,
      h('div', { class: 'bar' }, h('span', { class: 'note', 'data-testid': 'lg-row-counts' },
        T('সারিতে কী: ', 'Keys per row: ') + counts.map(N).join(' · ') + T(' (চতুর্থটা ⇧ আর ⌫-এর মাঝে)', ' (the fourth between ⇧ and ⌫)') + (counts.some((n) => n > 11) ? T(' — ১১টার বেশি হলে ফোনে কী খুব সরু হয়।', ' — more than 11 makes the keys very narrow on a phone.') : '')), back));
  }
  return h('section', { class: 'tedit', 'data-testid': 'lg-tedit' },
    h('h3', {}, T('ফোন/iPad-এ কী: ', 'Key on the phone/iPad: ') + [...(usLabel(code) ?? code)].join(' ')),
    cells,
    h('div', { class: 'bar' }, h('span', { class: 'note' }, T('খালি ঘরে কম্পিউটারের অক্ষরটাই (ধূসর লেখা)। এখানে লিখলে শুধু ফোন আর iPad-এ বদলায়।', 'An empty box types what the computer types (the grey text). What you type here changes the phone and iPad only.')), reset),
    arrange);
}

// ---------------------------------------------------------------- export
const fileBase = () => (cur.meta.name.trim() || 'layout').replace(/[\\/:*?"<>|]+/g, ' ').trim();
function download(name: string, data: Blob) {
  const a = h('a', { href: URL.createObjectURL(data), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  say(T('নামানো হলো: ', 'Downloaded: ') + name);
}
const filled = () => LAYOUT_KEYS.filter((c) => cell(c, 0) || cell(c, 1)).length;

function drawExport() {
  const avro = h('button', { type: 'button', class: 'btn primary', 'data-testid': 'lg-out-avro' }, 'Avro (.avrolayout)');
  avro.onclick = async () => {
    const xml = writeAvroLayout(cur.map, cur.meta, { normalShift: bmp(await picture([0, 1])), altGr: bmp(await picture([2, 3])) });
    download(fileBase() + '.avrolayout', new Blob([xml], { type: 'application/xml' }));
  };
  const ob = h('button', { type: 'button', class: 'btn primary', 'data-testid': 'lg-out-openbangla' }, 'OpenBangla (.json)');
  ob.onclick = async () => {
    const json = writeOpenBanglaLayout(cur.map, cur.meta, { image0: png(await picture([0, 1])), image1: png(await picture([2, 3])) });
    download(fileBase() + '.json', new Blob([json], { type: 'application/json' }));
  };
  // the .kmp is made here by Keyman's own compiler, loaded on the first press (decisions.md 111)
  const kmp = h('button', { type: 'button', class: 'btn primary', 'data-testid': 'lg-out-kmp' }, 'Keyman (.kmp)');
  kmp.onclick = async () => {
    const id = keymanId(cur.meta.name), label = kmp.textContent;
    kmp.disabled = true; kmp.textContent = T('তৈরি হচ্ছে…', 'Making…');
    say(T('Keyman-এর compiler চলছে (প্রথমবার কয়েক সেকেন্ড লাগে)…', 'Running Keyman’s compiler (the first time takes a few seconds)…'));
    try {
      const { buildKmp } = await import('./kmp');
      const r = await buildKmp(id, { kmn: writeKeymanSource(cur.map, cur.meta, id), touch: writeKeymanTouchLayout(cur.map, touchOptions()), kps: writeKeymanPackage(cur.meta, id) });
      if (r.ok) download(id + '.kmp', new Blob([r.kmp as BlobPart], { type: 'application/octet-stream' }));
      else say(T('.kmp তৈরি হলো না। Keyman বলছে: ', 'The .kmp was not made. Keyman says: ') + (r.messages.map((m) => (m.line ? `(${T('লাইন', 'line')} ${m.line}) ` : '') + m.text).join(' · ') || '—'), true);
    } catch (e) {
      say(T('Keyman-এর compiler খোলা গেল না। প্রথমবার ইন্টারনেট লাগে; পরে আবার চেষ্টা করুন। ', 'Keyman’s compiler could not be loaded. The first time needs the internet; try again. ') + String((e as Error)?.message ?? e), true);
    } finally { kmp.disabled = false; kmp.textContent = label; }
  };
  const km = h('button', { type: 'button', class: 'btn', 'data-testid': 'lg-out-keyman' }, T('Keyman সোর্স (zip)', 'Keyman source (zip)'));
  km.onclick = async () => {
    const id = keymanId(cur.meta.name);
    const zip = new JSZip();
    zip.file(id + '.kmn', writeKeymanSource(cur.map, cur.meta, id));
    zip.file(id + '.keyman-touch-layout', writeKeymanTouchLayout(cur.map, touchOptions()));
    zip.file(id + '.kps', writeKeymanPackage(cur.meta, id));
    zip.file('README.txt', [
      cur.meta.name + ' — Keyman',
      '',
      'এই ফোল্ডারে (zip খুলে) চালান / In this folder (unzipped), run:',
      '  ' + keymanBuildCommand(id),
      '',
      'Codespace-এ: zip-টা টেনে এনে `unzip` করুন, তারপর উপরের কমান্ড। Node থাকা যেকোনো কম্পিউটারেও চলে।',
      `${id}.kmp তৈরি হবে। Keyman (keyman.com) বসিয়ে সেটা খুললে Windows, Mac, Linux, Android, iPhone, iPad-এ চলবে।`,
      `ProNotes-এও: Settings → কিবোর্ড লেআউট → লেআউট যোগ করুন → ${id}.kmp।`,
      ...(cur.touch?.split ? ['iPad-এ কিবোর্ড দুই ভাগে' + (cur.touch.anna ? ', মাঝে আনা-গণ্ডা' : '') + ' (Keyman 15 বা পরের)। / On the iPad the keyboard comes in two halves' + (cur.touch.anna ? ' with the anna-ganda signs between' : '') + ' (Keyman 15 or later).'] : []),
      '',
      `${id}.kmp is made. Open it in Keyman (keyman.com) on Windows, Mac, Linux, Android, iPhone or iPad,`,
      `or in ProNotes: Settings → Keyboard layout → Add a layout.`,
      '',
    ].join('\n'));
    download(id + '-keyman.zip', await zip.generateAsync({ type: 'blob' }));
  };
  return h('section', { class: 'card', style: 'display:grid;gap:10px' },
    h('h2', {}, T('নিন', 'Take it out')),
    h('div', { class: 'bar' }, avro, ob, kmp, km),
    h('p', { class: 'note', 'data-testid': 'lg-filled' }, T(`${filled()}টা কী-তে অক্ষর আছে।`, `${filled()} keys have characters.`)),
    h('p', { class: 'note' }, T('Avro (Windows) আর OpenBangla (Linux) ফাইল সরাসরি খোলে, ProNotes-এও “লেআউট যোগ করুন”-এ চলে। Keyman (.kmp) ফাইলটা Keyman অ্যাপে খুললে ফোন, iPad, Mac, Windows আর Linux-এ বসে।',
      'Avro (Windows) and OpenBangla (Linux) files open directly, and in ProNotes under “Add a layout”. Open the Keyman (.kmp) file in the Keyman app to install it on phones, iPads, Macs, Windows and Linux.')),
    h('details', { class: 'note', 'data-testid': 'lg-kmp-info' },
      h('summary', {}, T('i — .kmp কিভাবে তৈরি হয়, আর zip কেন', 'i — how the .kmp is made, and why the zip')),
      h('p', {}, T('.kmp বানায় Keyman-এর নিজের compiler; সেটা এই পাতাতেই চলে, ফাইল কোথাও পাঠানো হয় না। প্রথমবার চাপলে compiler নামে (প্রায় ২ MB), পরে আর লাগে না। Codespace-এ kmc চালালে যা হয়, ফাইল হুবহু সেটাই।',
        'Keyman’s own compiler makes the .kmp, right in this page: nothing is sent anywhere. The first press loads the compiler (about 2 MB); after that it is not needed again. The file is exactly what kmc makes in a Codespace.')),
      h('p', {}, T('zip-এ সোর্স ফাইলগুলো আছে, নিজে বদলে বানাতে চাইলে। zip খুলে এই কমান্ড চালান:', 'The zip holds the source files, for changing them yourself. Unzip it and run:')),
      h('p', {}, h('code', {}, keymanBuildCommand(keymanId(cur.meta.name))))));
}

draw();
