/**
 * Writing a layout out (decisions.md 107): the Custom Layout Generator's export, the opposite of the readers in
 * avro.ts, openbangla.ts and kmx.ts. A layout's map gives each physical key [Normal, Shift, AltGr, Shift+AltGr];
 * numpad keys have one entry.
 *  - Avro Keyboard (.avrolayout): the same XML the Avro reader reads, with the two pictures Avro shows (optional).
 *  - OpenBangla Keyboard (.json): a "fixed" layout, version 2; keys named by the US character they sit on.
 *  - Keyman: the keyboard source (.kmn), a touch layout for phones and tablets (.keyman-touch-layout) and the
 *    package source (.kps). Keyman's own compiler (kmc) turns these into .kmx, .js and the .kmp package that
 *    installs on Windows, Mac, Linux, Android, iPhone and iPad; a browser cannot run it.
 */
import type { LayoutMap } from './layouts';
import { US, splitRow, PHONE_ROWS, PHONE_SYMBOL_ROWS, PHONE_SYMBOL2_ROWS, PHONE_MARK_ROWS } from './keys';
import { ANNA_SIGNS, ANNA_ALT } from './layouts';

/** The keys a layout may fill, in keyboard order. */
export const LAYOUT_KEYS = Object.keys(US);
export const NUMPAD_KEYS = ['Numpad7', 'Numpad8', 'Numpad9', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad0',
  'NumpadDecimal', 'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide'];
export const LAYER_NAMES = ['Normal', 'Shift', 'AltGr', 'ShiftAltGr'] as const;

export interface LayoutMeta {
  name: string;
  developer: string;
  version: string;
  comment: string;
}

const cell = (map: LayoutMap, code: string, layer: number) => map[code]?.[layer] ?? '';
const cdata = (s: string) => '<![CDATA[' + s.replace(/]]>/g, ']]]]><![CDATA[>') + ']]>';

// ---------- Avro ----------
const CODE2AVRO: Record<string, string> = {
  Backquote: 'OEM3', Minus: 'MINUS', Equal: 'PLUS', BracketLeft: 'OEM4', BracketRight: 'OEM6', Backslash: 'OEM5',
  Semicolon: 'OEM1', Quote: 'OEM7', Comma: 'COMMA', Period: 'PERIOD', Slash: 'OEM2',
};
const avroKey = (code: string) => CODE2AVRO[code] ?? code.replace(/^Digit|^Key/, '');
const AVRO_NUM: Record<string, string> = { NumpadAdd: 'NumAdd', NumpadSubtract: 'NumSubtract', NumpadMultiply: 'NumMultiply', NumpadDivide: 'NumDivide', NumpadDecimal: 'NumDecimal' };

/** images: base64 BMP pictures of the Normal/Shift and AltGr/Shift+AltGr layers (Avro's layout viewer). */
export function writeAvroLayout(map: LayoutMap, meta: LayoutMeta, images: { normalShift?: string; altGr?: string } = {}): string {
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<Layout>', '  <AvroKeyboardVersion>5</AvroKeyboardVersion>'];
  const tag = (t: string, v: string) => out.push(`  <${t}>`, `    ${cdata(v)}`, `  </${t}>`);
  tag('LayoutName', meta.name);
  tag('LayoutVersion', meta.version);
  tag('DeveloperName', meta.developer);
  tag('DeveloperComment', meta.comment);
  out.push(`  <ImageNormalShift>${images.normalShift ?? ''}</ImageNormalShift>`, `  <ImageAltGrShift>${images.altGr ?? ''}</ImageAltGrShift>`, '  <KeyData>');
  for (const code of LAYOUT_KEYS) {
    LAYER_NAMES.forEach((l, i) => {
      const t = `Key_${avroKey(code)}_${l}`;
      out.push(`    <${t}>`, `      ${cdata(cell(map, code, i))}`, `    </${t}>`);
    });
  }
  for (const code of NUMPAD_KEYS) {
    const v = cell(map, code, 0);
    if (!v) continue;
    const t = AVRO_NUM[code] ?? 'Num' + code.slice(6);
    out.push(`    <${t}>`, `      ${cdata(v)}`, `    </${t}>`);
  }
  out.push('  </KeyData>', '</Layout>', '');
  return out.join('\r\n');
}

// ---------- OpenBangla ----------
const OB_NAME: Record<string, string> = {
  '`': 'Grave', '~': 'Tilde', '!': 'Exclaim', '@': 'At', '#': 'Hash', $: 'Dollar', '%': 'Percent', '^': 'Circum', '&': 'Ampersand',
  '*': 'Asterisk', '(': 'ParenLeft', ')': 'ParenRight', '-': 'Minus', _: 'UnderScore', '=': 'Equals', '+': 'Plus',
  '[': 'BracketLeft', ']': 'BracketRight', '{': 'BraceLeft', '}': 'BraceRight', '\\': 'BackSlash', '|': 'Bar',
  ';': 'Semicolon', ':': 'Colon', "'": 'Apostrophe', '"': 'Quote', ',': 'Comma', '<': 'Less', '.': 'Period', '>': 'Greater',
  '/': 'Slash', '?': 'Question',
};
const obKey = (ch: string) => OB_NAME[ch] ?? ch;
const OB_NUM: Record<string, string> = { NumpadAdd: 'NumAdd', NumpadSubtract: 'NumSubtract', NumpadMultiply: 'NumMultiply', NumpadDivide: 'NumDivide', NumpadDecimal: 'NumDecimal' };

/** images: base64 PNG pictures (Normal/Shift, AltGr) for OpenBangla's layout viewer. */
export function writeOpenBanglaLayout(map: LayoutMap, meta: LayoutMeta, images: { image0?: string; image1?: string } = {}): string {
  const layout: Record<string, string> = {};
  for (const code of LAYOUT_KEYS) {
    const [lo, hi] = [...US[code]];
    layout[`Key_${obKey(lo)}_Normal`] = cell(map, code, 0);
    layout[`Key_${obKey(hi)}_Normal`] = cell(map, code, 1);
    layout[`Key_${obKey(lo)}_AltGr`] = cell(map, code, 2);
    layout[`Key_${obKey(hi)}_AltGr`] = cell(map, code, 3);
  }
  for (const code of NUMPAD_KEYS) {
    const v = cell(map, code, 0);
    if (v) layout[OB_NUM[code] ?? 'Num' + code.slice(6)] = v;
  }
  const info = {
    layout: { name: meta.name, version: meta.version, developer: { name: meta.developer, comment: meta.comment }, ...images },
    type: 'fixed', version: '2',
  };
  return JSON.stringify({ info, layout }, null, 2) + '\n';
}

// ---------- Keyman ----------
const KM_ID: Record<string, string> = {
  Backquote: 'K_BKQUOTE', Minus: 'K_HYPHEN', Equal: 'K_EQUAL', BracketLeft: 'K_LBRKT', BracketRight: 'K_RBRKT', Backslash: 'K_BKSLASH',
  Semicolon: 'K_COLON', Quote: 'K_QUOTE', Comma: 'K_COMMA', Period: 'K_PERIOD', Slash: 'K_SLASH',
  NumpadAdd: 'K_NPPLUS', NumpadSubtract: 'K_NPMINUS', NumpadMultiply: 'K_NPSTAR', NumpadDivide: 'K_NPSLASH', NumpadDecimal: 'K_NPDOT',
};
export const keymanKey = (code: string) => KM_ID[code] ?? (code.startsWith('Numpad') ? 'K_NP' + code.slice(6) : 'K_' + code.replace(/^Digit|^Key/, ''));
const MODS = ['', 'SHIFT ', 'RALT ', 'SHIFT RALT '];
/** Each character as U+XXXX: no quoting trouble, and ZWJ/ZWNJ stay visible in the source. */
const uplus = (s: string) => [...s].map((c) => 'U+' + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join(' ');
const q = (s: string) => "'" + s.replace(/'/g, '’') + "'";
/** A Keyman keyboard id: lower-case letters, digits and _, starting with a letter. */
export const keymanId = (name: string) => {
  const id = name.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  return /^[a-z]/.test(id) ? id : 'kb_' + (id || 'layout');
};

export function writeKeymanSource(map: LayoutMap, meta: LayoutMeta, id = keymanId(meta.name)): string {
  const year = new Date().getFullYear();
  const lines = [
    'c Made with the ProNotes Custom Layout Generator (apps.mahbuburrahman.bd/layout/)',
    "store(&VERSION) '15.0'", // 15: touch keys that type several characters (U_xxxx_yyyy)
    `store(&NAME) ${q(meta.name)}`,
    `store(&COPYRIGHT) ${q('© ' + year + ' ' + (meta.developer || meta.name))}`,
    `store(&KEYBOARDVERSION) ${q(meta.version || '1.0')}`,
    "store(&TARGETS) 'any'",
    `store(&LAYOUTFILE) ${q(id + '.keyman-touch-layout')}`,
    "store(&MESSAGE) " + q(meta.comment.replace(/\s+/g, ' ').slice(0, 200)),
    '',
    'begin Unicode > use(main)',
    '',
    'group(main) using keys',
    '',
  ];
  for (const code of [...LAYOUT_KEYS, ...NUMPAD_KEYS]) {
    const layers = code.startsWith('Numpad') ? 1 : 4;
    for (let i = 0; i < layers; i++) {
      const v = cell(map, code, i);
      if (v) lines.push(`+ [${MODS[i]}${keymanKey(code)}] > ${uplus(v)}`);
      // an empty key types nothing: without this rule Keyman would pass the English letter through (decisions.md 109)
      else if (i < 2 && !code.startsWith('Numpad')) lines.push(`+ [${MODS[i]}${keymanKey(code)}] > nul`);
    }
  }
  return lines.join('\n') + '\n';
}

type TouchKey = { id: string; text: string; sp?: number; width?: number; nextlayer?: string; layer?: string; sk?: TouchKey[] };

/**
 * The phone's three pages of signs, the iPhone's way (decisions.md 106, 109): ১২৩ (two rows of ten, then five beside
 * #+= and ⌫), #+= (the same) and the owner's own signs (#+= held). Each cell is the text the key types; an empty
 * cell is no key.
 */
export interface PhonePages { sym1: string[][]; sym2: string[][]; marks: string[][] }
/**
 * Keyman's touch keyboards (decisions.md 108, 109). phone: 'iphone' = ProNotes' own phone keyboard (letters 10 · 10 ·
 * 9 · ⇧ 7 ⌫, then ১২৩ 🌐 space ↵; the AltGr letters on a long press; the signs on their own pages), 'full' = every key
 * on one page. The iPad: the whole keyboard, or split like ProNotes' (decisions.md 89) with the anna-ganda signs
 * between, if wanted. hidden: keys left off the touch keyboards (the computer keyboard keeps them).
 */
export interface TouchOptions {
  split?: boolean; anna?: boolean; phone?: 'iphone' | 'full'; pages?: PhonePages; hidden?: string[];
  /** what a key types on the phone and iPad only, per layer (empty = the computer's); decisions.md 112 */
  text?: Record<string, string[]>;
  /** the phone's four letter rows (the fourth between ⇧ and ⌫), as key codes; decisions.md 112 */
  rows?: string[][];
}
export const SPLIT_ANNA: string[][] = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]].map((r) => r.map((n) => ANNA_SIGNS[n])).concat([['৻', '৹']]);
/** A touch key that types its own text: Keyman's U_xxxx id (several characters: U_xxxx_yyyy). */
const textKey = (s: string): TouchKey => ({ id: 'U_' + [...s].map((c) => c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join('_'), text: s });

/** ProNotes' own phone pages, the "Alt+" cells filled from this layout's AltGr (or the anna-ganda signs). */
export function defaultPhonePages(map: LayoutMap): PhonePages {
  const text = (c: string) => (c.startsWith('Txt:') ? c.slice(4) : c.startsWith('Alt+') ? map[c.slice(4)]?.[2] || ANNA_ALT[c.slice(4)] || '' : '');
  const page = (rows: string[][]) => rows.slice(0, 3).map((r) => r.filter((c) => !c.startsWith('#')).map(text));
  return { sym1: page(PHONE_SYMBOL_ROWS), sym2: page(PHONE_SYMBOL2_ROWS), marks: page(PHONE_MARK_ROWS) };
}

const FULL_ROWS = [
  ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'],
  ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', 'Backslash'],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'],
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'],
];
const LETTER_ROWS = PHONE_ROWS.slice(0, 4).map((r) => r.filter((c) => !c.startsWith('#')));
/** ProNotes' own phone letter rows: digits 10 · Q 10 · A 9 · Z 7 (between ⇧ and ⌫). */
export const PHONE_LETTER_ROWS: string[][] = LETTER_ROWS.map((r) => [...r]);

/** The touch layout's JSON: Keyman's .keyman-touch-layout. */
export function writeKeymanTouchLayout(map: LayoutMap, o: TouchOptions = {}): string {
  const hidden = new Set(o.hidden ?? []);
  const shown = (codes: string[]) => codes.filter((c) => !hidden.has(c));
  // a key the phone and iPad type differently from the computer types its own text (a U_ key, decisions.md 112)
  const own = (code: string, li: number) => o.text?.[code]?.[li] ?? '';
  const tkey = (code: string, li: number): TouchKey => (own(code, li) ? textKey(own(code, li)) : { id: keymanKey(code), text: cell(map, code, li) });
  const row = (keys: TouchKey[], id: number) => ({ id, key: keys });
  const bangla = /[ঀ-৿]/.test(LAYOUT_KEYS.map((c) => cell(map, c, 0)).join(''));

  // ---- the whole keyboard on one page (the iPad; the phone when asked): four layers
  const ids = ['default', 'shift', 'rightalt', 'rightalt-shift'];
  const rows = FULL_ROWS.map(shown);
  const fullLayer = (li: number) => {
    const shiftTo = li === 0 ? 'shift' : li === 1 ? 'default' : li === 2 ? 'rightalt-shift' : 'rightalt';
    const altTo = li < 2 ? 'rightalt' : 'default';
    const k = (code: string): TouchKey => tkey(code, li);
    return {
      id: ids[li],
      row: [
        row(rows[0].map(k), 1),
        row(rows[1].map(k), 2),
        row(rows[2].map(k), 3),
        row([{ id: 'K_SHIFT', text: '*Shift*', sp: li % 2 ? 2 : 1, width: 140, nextlayer: shiftTo }, ...rows[3].map(k), { id: 'K_BKSP', text: '*BkSp*', sp: 1, width: 140 }], 4),
        row([
          { id: 'T_ALTGR', text: li < 2 ? 'AltGr' : bangla ? 'অআ' : 'ABC', sp: li >= 2 ? 2 : 1, width: 140, nextlayer: altTo },
          { id: 'K_LOPT', text: '*Menu*', sp: 1, width: 120 },
          { id: 'K_SPACE', text: '', width: 560 },
          { id: 'K_ENTER', text: '*Enter*', sp: 1, width: 160 },
        ], 5),
      ],
    };
  };
  const full = { font: 'Tahoma', layer: [0, 1, 2, 3].map(fullLayer) };

  // ---- the iPad split in two (decisions.md 108)
  let tablet: typeof full = full;
  if (o.split) {
    let gapN = 0;
    const gap = (ri: number): TouchKey[] => (o.anna ? SPLIT_ANNA[ri].map(textKey) : [{ id: 'T_GAP' + gapN++, text: '', sp: 10, width: 400 }]);
    tablet = {
      font: 'Tahoma',
      layer: full.layer.map((L) => ({
        id: L.id,
        row: L.row.map((r, ri) => {
          const keys = r.key as TouchKey[];
          if (ri === 4) {
            // bottom: AltGr · menu · space | gap | space · enter — a space under each thumb
            const [alt, menu, space, enter] = keys;
            return { id: r.id, key: [alt, menu, { ...space, width: 360 }, ...gap(4), { id: 'U_0020', text: '', width: 360 }, enter] };
          }
          // the coded keys of this row, cut as ProNotes cuts them; Shift and ⌫ stay at the ends
          const head = keys[0]?.id === 'K_SHIFT' ? [keys[0]] : [];
          const tail = keys[keys.length - 1]?.id === 'K_BKSP' ? [keys[keys.length - 1]] : [];
          const mid = keys.slice(head.length, keys.length - tail.length);
          const [left] = splitRow(rows[ri], false);
          return { id: r.id, key: [...head, ...mid.slice(0, left.length), ...gap(ri), ...mid.slice(left.length), ...tail] };
        }),
      })),
    };
  }
  if (o.phone === 'full') return JSON.stringify({ tablet, phone: full }, null, 2) + '\n';
  void tablet;

  // ---- the phone, ProNotes' way (decisions.md 109); its rows may be the owner's own (decisions.md 112)
  const letterCodes = [0, 1, 2, 3].map((i) => shown((o.rows ?? LETTER_ROWS)[i] ?? []));
  const pages = o.pages ?? defaultPhonePages(map);
  const num = bangla ? '১২৩' : '123', abc = bangla ? 'অআ' : 'ABC';
  const bottom = (left: TouchKey) => row([left, { id: 'K_LOPT', text: '*Menu*', sp: 1, width: 110 }, { id: 'K_SPACE', text: '', width: 480 }, { id: 'K_ENTER', text: '*Enter*', sp: 1, width: 160 }], 5);
  const letter = (li: 0 | 1) => (code: string): TouchKey => {
    const k: TouchKey = tkey(code, li);
    // a long press: the AltGr letters (Shift + AltGr too), as the iPhone's accents
    const sk = [2, 3].filter((l) => own(code, l) || cell(map, code, l))
      .map((l) => (own(code, l) ? textKey(own(code, l)) : { id: keymanKey(code), text: cell(map, code, l), layer: l === 2 ? 'rightalt' : 'rightalt-shift' }));
    if (sk.length) k.sk = sk;
    return k;
  };
  const letters = (li: 0 | 1) => {
    const [r1, r2, r3, r4] = letterCodes;
    // a row the owner emptied keeps its place with a blank (Keyman wants keys in every row)
    const keys = (codes: string[], ri: number): TouchKey[] => (codes.length ? codes.map(letter(li)) : [{ id: `T_EMPTY${ri}`, text: '', sp: 10 }]);
    return {
      id: li ? 'shift' : 'default',
      row: [
        row(keys(r1, 1), 1),
        row(keys(r2, 2), 2),
        row(keys(r3, 3), 3),
        row([{ id: 'K_SHIFT', text: '*Shift*', sp: li ? 2 : 1, width: 140, nextlayer: li ? 'default' : 'shift' }, ...r4.map(letter(li)), { id: 'K_BKSP', text: '*BkSp*', sp: 1, width: 140 }], 4),
        bottom({ id: 'T_NUM', text: num, sp: 1, width: 150, nextlayer: 'numeric' }),
      ],
    };
  };
  const signs = (id: string, cells: string[][], left: TouchKey) => ({
    id,
    row: [
      row(cells[0].filter(Boolean).map(textKey), 1),
      row(cells[1].filter(Boolean).map(textKey), 2),
      row([left, ...cells[2].filter(Boolean).map(textKey), { id: 'K_BKSP', text: '*BkSp*', sp: 1, width: 150 }], 3),
      bottom({ id: 'T_ABC', text: abc, sp: 1, width: 150, nextlayer: 'default' }),
    ],
  });
  const back = (id: string): TouchKey => ({ id, text: num, sp: 1, width: 150, nextlayer: 'numeric' });
  const phone = {
    font: 'Tahoma',
    layer: [
      letters(0), letters(1),
      // #+= opens the second page; held, the owner's signs
      signs('numeric', pages.sym1, { id: 'T_SYM', text: '#+=', sp: 1, width: 150, nextlayer: 'symbol', sk: [{ id: 'T_MARKS', text: '✓☐→', sp: 1, nextlayer: 'marks' }] }),
      signs('symbol', pages.sym2, back('T_NUM2')),
      signs('marks', pages.marks, back('T_NUM3')),
      // the AltGr letters the long presses type: Keyman needs these layers to exist
      ...[2, 3].map((li) => fullLayer(li)),
    ],
  };
  if (!o.split) return JSON.stringify({ tablet: full, phone }, null, 2) + '\n';
  // the iPad split from these same pages, exactly ProNotes' split keyboard (decisions.md 109): 1–5 | 6–0, Q–T | Y–P,
  // A–F | G–L, ⇧ Z X C | V B N M ⌫, the sign pages halved, the anna-ganda signs (or a blank) between
  let gapN = 0;
  // the signs stand apart from both halves, as in ProNotes (a blank either side)
  const pad = (): TouchKey => ({ id: 'T_GAP' + gapN++, text: '', sp: 10, width: 60 });
  const gap = (gi: number): TouchKey[] => (o.anna && SPLIT_ANNA[gi] ? [pad(), ...SPLIT_ANNA[gi].map(textKey), pad()] : [{ id: 'T_GAP' + gapN++, text: '', sp: 10, width: 520 }]);
  const split = (L: { id: string; row: { id: number; key: TouchKey[] }[] }) => {
    if (L.id.startsWith('rightalt')) return L; // reached only by a long press
    const isLetters = L.id === 'default' || L.id === 'shift';
    return {
      id: L.id,
      row: L.row.map((r, ri) => {
        const last = ri === L.row.length - 1;
        const gi = last && isLetters ? 4 : ri;
        if (last) {
          const [left, menu, space, enter] = r.key;
          return { id: r.id, key: [left, menu, { ...space, width: 300 }, ...gap(gi), { id: 'U_0020', text: '', width: 300 }, enter] };
        }
        const keys = r.key;
        const head = keys[0]?.sp ? [keys[0]] : [];
        const tail = keys[keys.length - 1]?.id === 'K_BKSP' ? [keys[keys.length - 1]] : [];
        const mid = keys.slice(head.length, keys.length - tail.length);
        const cut = isLetters ? splitRow(letterCodes[ri], true)[0].length : Math.ceil(mid.length / 2);
        return { id: r.id, key: [...head, ...mid.slice(0, cut), ...gap(gi), ...mid.slice(cut), ...tail] };
      }),
    };
  };
  return JSON.stringify({ tablet: { font: 'Tahoma', layer: phone.layer.map(split) }, phone }, null, 2) + '\n';
}

export function writeKeymanPackage(meta: LayoutMeta, id = keymanId(meta.name)): string {
  const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<?xml version="1.0" encoding="utf-8"?>
<Package>
  <System>
    <KeymanDeveloperVersion>18.0</KeymanDeveloperVersion>
    <FileVersion>7.0</FileVersion>
  </System>
  <Options/>
  <Info>
    <Name URL="">${x(meta.name)}</Name>
    <Version URL="">${x(meta.version || '1.0')}</Version>
    <Author URL="">${x(meta.developer)}</Author>
    <Copyright URL="">${x('© ' + new Date().getFullYear() + ' ' + (meta.developer || meta.name))}</Copyright>
  </Info>
  <Files>
    <File>
      <Name>${id}.kmx</Name>
      <Description>Keyboard ${x(meta.name)}</Description>
      <CopyLocation>0</CopyLocation>
      <FileType>.kmx</FileType>
    </File>
    <File>
      <Name>${id}.js</Name>
      <Description>Keyboard ${x(meta.name)} (phones and tablets)</Description>
      <CopyLocation>0</CopyLocation>
      <FileType>.js</FileType>
    </File>
  </Files>
  <Keyboards>
    <Keyboard>
      <Name>${x(meta.name)}</Name>
      <ID>${id}</ID>
      <Version>${x(meta.version || '1.0')}</Version>
      <Languages>
        <Language ID="bn">Bangla</Language>
      </Languages>
    </Keyboard>
  </Keyboards>
</Package>
`;
}

/** The two commands that make the installable package from the three files (Codespace, or any computer with Node). */
export const keymanBuildCommand = (id: string) => `npx -y @keymanapp/kmc build ${id}.kmn && npx -y @keymanapp/kmc build ${id}.kps`;
