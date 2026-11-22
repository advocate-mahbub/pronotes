/**
 * The Custom Layout Generator (decisions.md 107) on apps.mahbuburrahman.bd/layout/: start from a template or
 * any layout file, set what each key types on each of its four layers (and the numpad), and take it out as
 * Avro (.avrolayout), OpenBangla (.json) or Keyman (.kmn + touch layout + .kps, built into an installable
 * .kmp by Keyman's own compiler). Drafts stay in this browser; nothing leaves the device.
 */
import JSZip from 'jszip';
import legacy from '../../src/bornona-engine/builtin-layouts.json';
import {
  PRO_NOTES_LAYOUT, US, LAYOUT_KEYS, SPLIT_ANNA, splitRow, keymanId, keymanBuildCommand, writeAvroLayout, writeOpenBanglaLayout,
  writeKeymanSource, writeKeymanTouchLayout, writeKeymanPackage, type LayoutMap, type LayoutMeta,
} from '../../src/bornona-engine';
import { readLayoutFile } from '../../src/app/layout-files';

const params = new URLSearchParams(location.search);
const en = params.get('lang') === 'en';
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
type Touch = { split: boolean; anna: boolean };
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
let sel: string | null = null;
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
const fromInput = (s: string) => s.replace(/U\+([0-9A-Fa-f]{4,6})\s?/g, (_, x) => String.fromCodePoint(parseInt(x, 16)));

const root = document.getElementById('lg')!;
const sayEl = h('p', { class: 'say', role: 'status', 'data-testid': 'lg-say' });
function say(text: string, warn = false) { sayEl.textContent = text; sayEl.className = 'say' + (warn ? ' warn' : ''); }

function draw() {
  root.replaceChildren(
    h('h1', {}, T('লেআউট বানান', 'Layout maker')),
    h('p', { class: 'lead' }, T('যেকোনো কী-তে, চার লেয়ারের যেকোনোটায়, কী বসবে ঠিক করুন; তারপর Avro, OpenBangla বা Keyman ফাইল নিন — কম্পিউটার, Mac, ফোন, iPad সবখানে চলবে। কাজ এই ব্রাউজারেই থাকে, কোথাও পাঠানো হয় না।',
      'Set what any key types on any of its four layers, then take it out as an Avro, OpenBangla or Keyman file, for computers, Macs, phones and iPads. Your work stays in this browser; nothing is sent anywhere.')),
    drawStart(), drawMeta(), drawKeys(), drawEdit(), drawExport(), sayEl,
  );
}

function drawStart() {
  const pick = h('select', { 'data-testid': 'lg-draft', 'aria-label': T('খসড়া', 'Draft') }) as HTMLSelectElement;
  for (const d of drafts) pick.append(new Option(d.meta.name || T('নামহীন', 'Untitled'), d.id, false, d.id === cur.id));
  pick.onchange = () => { cur = drafts.find((d) => d.id === pick.value) ?? cur; sel = null; draw(); };
  const tpl = h('select', { 'data-testid': 'lg-template', 'aria-label': T('টেমপ্লেট', 'Template') }) as HTMLSelectElement;
  tpl.append(new Option(T('নতুন — টেমপ্লেট থেকে…', 'New, from a template…'), ''));
  for (const t of TEMPLATES) tpl.append(new Option(en ? t.en : t.bn, t.id));
  tpl.onchange = () => {
    const t = TEMPLATES.find((x) => x.id === tpl.value);
    if (!t) return;
    cur = newDraft({ name: (en ? t.en : t.bn).replace(/ \(.*\)$/, '') + T(' (নিজের)', ' (own)'), developer: '', version: '1.0', comment: T('ভিত্তি: ', 'Based on: ') + (en ? t.en : t.bn) }, t.map());
    if (t.touch) cur.touch = { ...t.touch };
    drafts.unshift(cur); sel = null; touch(); draw();
    say(T('নতুন খসড়া: ', 'New draft: ') + cur.meta.name);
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
  const del = h('button', { type: 'button', class: 'btn', 'data-testid': 'lg-delete' }, T('এই খসড়া মুছুন', 'Delete this draft'));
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
  const check = (label: string, k: keyof Touch, testid: string, disabled = false) => {
    const box = h('input', { type: 'checkbox', 'data-testid': testid }) as HTMLInputElement;
    box.checked = tc[k];
    box.disabled = disabled;
    box.onchange = () => { cur.touch = { ...tc, [k]: box.checked }; touch(); draw(); };
    return h('label', { class: 'chk' }, box, label);
  };
  const touchOpts = h('div', { class: 'bar' },
    check(T('iPad-এ দুই ভাগ (Split)', 'iPad in two (split)'), 'split', 'lg-split'),
    check(T('মাঝে আনা-গণ্ডা', 'Anna-ganda in the gap'), 'anna', 'lg-split-anna', !tc.split));
  const np = h('details', { class: 'card' }, h('summary', {}, T('নমপ্যাড', 'Numpad')), h('div', { class: 'np', 'data-testid': 'lg-numpad' }, ...NP_ROWS.flat().map(keyButton)));
  return h('section', { class: 'card', style: 'display:grid;gap:10px' }, tabs, touchOpts, kbd,
    tc.split ? h('p', { class: 'note' }, T('দুই ভাগ শুধু Keyman-এর iPad লেআউটে যায়, ProNotes-এর নিজের Split কিবোর্ডের মতো করে কাটা (৭, Y, H, B থেকে ডান হাত); ফোন পুরো কিবোর্ডই পায়। Avro আর OpenBangla কম্পিউটারের কিবোর্ড, সেখানে ভাগের প্রশ্ন নেই। নিচের সারিতে দুই হাতের কাছেই স্পেস।',
      'The split goes into Keyman’s iPad layout only, cut like ProNotes’ own split keyboard (the right hand from 7, Y, H, B); the phone keeps the whole keyboard. Avro and OpenBangla are computer keyboards, so they have no split. The bottom row has a space under each thumb.')) : '',
    h('p', { class: 'note' }, T('বড় অক্ষর = এই লেয়ারে কী বসবে; কোণের ছোটটা = তার Shift; ডানে নিচে = ইংরেজি কিবোর্ডে কী-টার ছাপা অক্ষর। কী চাপলে নিচে বদলানো যাবে।',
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
  clear.onclick = () => { delete cur.map[code]; touch(); draw(); };
  return h('section', { class: 'card edit', 'data-testid': 'lg-edit' },
    h('h2', {}, T('কী: ', 'Key: ') + (usLabel(code) ?? code)),
    cells,
    h('p', { class: 'note' }, T('এক কী-তে কয়েকটা অক্ষরও বসে (যেমন ক্ষ)। চোখে না দেখা অক্ষরের জন্য কোড লিখুন: U+200C (ZWNJ), U+200D (ZWJ), U+09CD (হসন্ত)।',
      'A key can type several characters (such as ক্ষ). For characters you cannot see, type the code: U+200C (ZWNJ), U+200D (ZWJ), U+09CD (hasanta).')),
    h('div', { class: 'bar' }, clear));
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
  const km = h('button', { type: 'button', class: 'btn primary', 'data-testid': 'lg-out-keyman' }, T('Keyman (zip, .kmp বানানোর জন্য)', 'Keyman (zip, to build a .kmp)'));
  km.onclick = async () => {
    const id = keymanId(cur.meta.name);
    const zip = new JSZip();
    zip.file(id + '.kmn', writeKeymanSource(cur.map, cur.meta, id));
    zip.file(id + '.keyman-touch-layout', writeKeymanTouchLayout(cur.map, cur.touch));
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
    h('div', { class: 'bar' }, avro, ob, km),
    h('p', { class: 'note', 'data-testid': 'lg-filled' }, T(`${filled()}টা কী-তে অক্ষর আছে।`, `${filled()} keys have characters.`)),
    h('p', { class: 'note' }, T('Avro (Windows) আর OpenBangla (Linux) ফাইল সরাসরি খোলে, ProNotes-এও “লেআউট যোগ করুন”-এ চলে। Keyman-এর zip-এ ফাইল আর একটা কমান্ড আছে; সেটা চালালে (Codespace-এ বা Node থাকা কম্পিউটারে) .kmp তৈরি হয় — সেটাই ফোন, iPad, Mac আর Windows-এ Keyman দিয়ে বসে। ব্রাউজারে .kmp বানানো যায় না, কারণ সেটা Keyman-এর নিজের compiler বানায়।',
      'Avro (Windows) and OpenBangla (Linux) files open directly, and in ProNotes under “Add a layout”. The Keyman zip holds the files and one command; run it (in a Codespace or on any computer with Node) to make the .kmp, which installs with Keyman on phones, iPads, Macs and Windows. A browser cannot make the .kmp: Keyman’s own compiler does.')),
    h('p', { class: 'note' }, h('code', {}, keymanBuildCommand(keymanId(cur.meta.name)))));
}

draw();
