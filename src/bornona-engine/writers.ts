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
import { US, splitRow } from './keys';
import { ANNA_SIGNS } from './layouts';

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
    }
  }
  return lines.join('\n') + '\n';
}

type TouchKey = { id: string; text: string; sp?: number; width?: number; nextlayer?: string };
/**
 * The iPad's split keyboard, as ProNotes draws its own (decisions.md 89, 108): each row cut where the right hand
 * starts (7, Y, H, B), a gap between the halves, and in the gap, if wanted, the anna-ganda signs ProNotes puts there
 * (1–4, 5–8, 9–12, 13–16 annas, then ৻ ৹). The phone keeps the whole keyboard.
 */
export interface TouchOptions { split?: boolean; anna?: boolean }
export const SPLIT_ANNA: string[][] = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]].map((r) => r.map((n) => ANNA_SIGNS[n])).concat([['\u09FB', '\u09F9']]);
/** A touch key that types its own text: Keyman's U_xxxx id (several characters: U_xxxx_yyyy). */
const textKey = (s: string): TouchKey => ({ id: 'U_' + [...s].map((c) => c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join('_'), text: s });

/** Phone and tablet: the number row, the three letter rows (with the keys beside them), then the bottom row. */
export function writeKeymanTouchLayout(map: LayoutMap, o: TouchOptions = {}): string {
  const rows = [
    ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'],
    ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', 'Backslash'],
    ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'],
    ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'],
  ];
  const ids = ['default', 'shift', 'rightalt', 'rightalt-shift'];
  const layer = (li: number) => {
    const shiftTo = li === 0 ? 'shift' : li === 1 ? 'default' : li === 2 ? 'rightalt-shift' : 'rightalt';
    const altTo = li < 2 ? 'rightalt' : 'default';
    const k = (code: string): TouchKey => ({ id: keymanKey(code), text: cell(map, code, li) });
    const row = (keys: TouchKey[], id: number) => ({ id, key: keys });
    return {
      id: ids[li],
      row: [
        row(rows[0].map(k), 1),
        row(rows[1].map(k), 2),
        row(rows[2].map(k), 3),
        row([{ id: 'K_SHIFT', text: '*Shift*', sp: li % 2 ? 2 : 1, width: 140, nextlayer: shiftTo }, ...rows[3].map(k), { id: 'K_BKSP', text: '*BkSp*', sp: 1, width: 140 }], 4),
        row([
          { id: 'T_ALTGR', text: li < 2 ? 'AltGr' : 'অআ', sp: li >= 2 ? 2 : 1, width: 140, nextlayer: altTo },
          { id: 'K_LOPT', text: '*Menu*', sp: 1, width: 120 },
          { id: 'K_SPACE', text: '', width: 560 },
          { id: 'K_ENTER', text: '*Enter*', sp: 1, width: 160 },
        ], 5),
      ],
    };
  };
  const platform = { font: 'Tahoma', layer: [0, 1, 2, 3].map(layer) };
  if (!o.split) return JSON.stringify({ tablet: platform, phone: platform }, null, 2) + '\n';
  // the iPad: each row in two, the gap between (blank, or the anna-ganda signs)
  let gapN = 0;
  const gap = (ri: number): TouchKey[] => (o.anna ? SPLIT_ANNA[ri].map(textKey) : [{ id: 'T_GAP' + gapN++, text: '', sp: 10, width: 400 }]);
  const tablet = {
    font: 'Tahoma',
    layer: platform.layer.map((L) => ({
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
        const codes = rows[ri];
        const [left] = splitRow(codes, false);
        return { id: r.id, key: [...head, ...mid.slice(0, left.length), ...gap(ri), ...mid.slice(left.length), ...tail] };
      }),
    })),
  };
  return JSON.stringify({ tablet, phone: platform }, null, 2) + '\n';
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
