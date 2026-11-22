/**
 * The inheritance calculator (decisions.md 96) on apps.mahbuburrahman.bd: tabs for classical Hanafi law,
 * Bangladesh Muslim law (with MFLO s. 4), Hindu (Dayabhaga / Mitakshara) and Christian succession. The
 * result: each heir's share as a fraction, a percentage and in আনা-গণ্ডা (signs too), and the land each
 * gets when the total is given. Nothing leaves the device.
 */
import { drawTabs } from '../law/nav';
import { currentLang } from '../law/lang';
import { islamic, bangladesh, type MuslimHeirs, type SiblingRoot, type Result, type HeirShare } from '../../src/inheritance/islamic';
import { hindu, christian, type HinduHeirs, type ChristianHeirs } from '../../src/inheritance/others';
import { Frac } from '../../src/inheritance/fraction';
import { annaText, annaSigns } from '../../src/chart/model';

const params = new URLSearchParams(location.search);
const en = currentLang() === 'en';
const T = (bn: string, eng: string) => (en ? eng : bn);
const tab = (['quran', 'bd', 'hindu', 'christian'].includes(params.get('tab') ?? '') ? params.get('tab') : 'quran') as 'quran' | 'bd' | 'hindu' | 'christian';
document.documentElement.lang = en ? 'en' : 'bn';
drawTabs(tab);

const BN = '০১২৩৪৫৬৭৮৯';
const digits = (s: string) => (en ? s : s.replace(/[0-9]/g, (d) => BN[+d]));
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};

// ---------------------------------------------------------------- the form's state (kept for this tab)
type Branch = { root?: SiblingRoot; sex?: 'm' | 'f'; sons: number; daughters: number; widow?: boolean; descendants?: number };
interface State { sex: 'm' | 'f'; spouse: number; counts: Record<string, number>; school: 'dayabhaga' | 'mitakshara'; pre: Branch[]; sib: Branch[]; hinduBranches: Branch[]; childBranches: Branch[]; sibBranches: Branch[]; land: string; unit: string }
const KEY = 'pn-inheritance-' + tab;
const fresh = (): State => ({ sex: 'm', spouse: 0, counts: {}, school: 'dayabhaga', pre: [], sib: [], hinduBranches: [], childBranches: [], sibBranches: [], land: '', unit: 'শতক' });
let st: State = fresh();
try { st = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* storage off */ }
const saveState = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* storage off */ } };
const cnt = (k: string) => st.counts[k] ?? 0;

// ---------------------------------------------------------------- English names
const EN: Record<string, string> = {
  husband: 'Husband', wife: 'Wife', father: 'Father', mother: 'Mother', grandfather: "Father's father", grandmotherF: "Father's mother", grandmotherM: "Mother's mother",
  son: 'Son', daughter: 'Daughter', sonSon: "Son's son", sonDaughter: "Son's daughter",
  fullBrother: 'Full brother', fullSister: 'Full sister', consBrother: 'Consanguine brother', consSister: 'Consanguine sister', utBrother: 'Uterine brother', utSister: 'Uterine sister',
  fullNephew: "Full brother's son", consNephew: "Consanguine brother's son", fullNephewSon: "Full brother's son's son", consNephewSon: "Consanguine brother's son's son",
  fullUncle: 'Full paternal uncle', consUncle: 'Consanguine paternal uncle', fullCousin: "Full paternal uncle's son", consCousin: "Consanguine paternal uncle's son", fullCousinSon: "Full paternal uncle's son's son", consCousinSon: "Consanguine paternal uncle's son's son",
  daughterSon: "Daughter's son", daughterDaughter: "Daughter's daughter", sonDaughterSon: "Son's daughter's son", sonDaughterDaughter: "Son's daughter's daughter",
  maternalGrandfather: "Mother's father", paternalAunt: "Father's sister", paternalUtUncle: "Father's uterine brother", maternalUncle: "Mother's brother", maternalAunt: "Mother's sister",
  sibSon: "Sibling's son", sibDaughter: "Sibling's daughter", s4Son: "Predeceased child's son", s4Daughter: "Predeceased child's daughter",
  widow: 'Widow', widows: 'Widow(s)', sonWidow: "Predeceased son's widow", maidenDaughter: 'Maiden daughter', maidenDaughters: 'Maiden daughters', marriedDaughter: 'Married daughter (with or able to have a son)', marriedDaughters: 'Married daughters (with or able to have a son)', sonlessDaughter: 'Barren / sonless widowed daughter', sonlessDaughters: 'Barren / sonless widowed daughters',
  daughterSons: "Daughter's sons", fullBrothers: 'Full brothers', halfBrothers: 'Half brothers (same father)', brotherSons: "Brother's sons", brotherSonSons: "Brother's son's sons", sisterSons: "Sister's sons", sonDaughters: "Son's daughters", daughterDaughters: "Daughter's daughters", sisters: 'Sisters', fatherFather: "Father's father", fatherMother: "Father's mother", fatherBrothers: "Father's brothers",
  widower: 'Widower', child: 'Child (son or daughter)', grandchild: 'Grandchild', siblings: 'Brothers and sisters', siblingChild: "Dead sibling's child", nearestKindred: 'Nearest kindred',
};
const ROOT: Record<SiblingRoot, [string, string]> = {
  fullBrother: ['আপন ভাই', 'Full brother'], fullSister: ['আপন বোন', 'Full sister'], consBrother: ['বৈমাত্রেয় ভাই', 'Consanguine brother'], consSister: ['বৈমাত্রেয় বোন', 'Consanguine sister'], utBrother: ['বৈপিত্রেয় ভাই', 'Uterine brother'], utSister: ['বৈপিত্রেয় বোন', 'Uterine sister'],
};

// ---------------------------------------------------------------- inputs
const root = document.getElementById('inh')!;
let rerun = () => {};

function num(key: string, bn: string, max = 99, onChange?: () => void): HTMLElement {
  const v = cnt(key);
  const input = h('input', { type: 'text', inputmode: 'numeric', value: String(v), 'aria-label': T(bn, EN[key] ?? key), 'data-testid': 'inh-' + key }) as HTMLInputElement;
  const set = (x: number) => { st.counts[key] = Math.max(0, Math.min(max, x | 0)); input.value = String(st.counts[key]); wrap.classList.toggle('on', st.counts[key] > 0); saveState(); if (onChange) onChange(); else rerun(); };
  input.onchange = () => set(parseInt(input.value.replace(/[০-৯]/g, (d) => String(BN.indexOf(d))), 10) || 0);
  const minus = h('button', { type: 'button', 'aria-label': '−' }, '−'); minus.onclick = () => set(cnt(key) - 1);
  const plus = h('button', { type: 'button', 'aria-label': '+' }, '+'); plus.onclick = () => set(cnt(key) + 1);
  const wrap = h('label', { class: 'num' + (v ? ' on' : '') }, h('span', {}, T(bn, EN[key] ?? key)), h('span', { class: 'step' }, minus, input, plus));
  return wrap;
}
const card = (title: string, ...kids: Node[]) => h('section', { class: 'card' }, h('h2', {}, title), ...kids);
const more = (title: string, open: boolean, ...kids: Node[]) => { const d = h('details', { class: 'card' }, h('summary', {}, title), ...kids); if (open) d.setAttribute('open', ''); return d; };
const fields = (...kids: Node[]) => h('div', { class: 'fields' }, ...kids);
const anyOf = (keys: string[]) => keys.some((k) => cnt(k) > 0);

function seg<V extends string>(name: string, value: V, options: [V, string][], onPick: (v: V) => void): HTMLElement {
  return h('div', { class: 'seg', role: 'radiogroup' }, ...options.map(([v, label]) => {
    const r = h('input', { type: 'radio', name, value: v }) as HTMLInputElement;
    r.checked = v === value;
    r.onchange = () => { onPick(v); saveState(); draw(); };
    return h('label', { 'data-testid': `inh-${name}-${v}` }, r, label);
  }));
}
function smallNum(value: number, label: string, set: (v: number) => void): HTMLElement {
  const i = h('input', { type: 'number', min: '0', max: '30', value: String(value), style: 'width:56px', 'aria-label': label }) as HTMLInputElement;
  i.onchange = () => { set(Math.max(0, Math.min(30, i.valueAsNumber || 0))); saveState(); rerun(); };
  return h('label', {}, label + ' ', i);
}
function branchList(list: Branch[], render: (b: Branch, i: number) => Node[], add: () => Branch, addLabel: string, testid: string): HTMLElement {
  const box = h('div', { 'data-testid': testid });
  list.forEach((b, i) => {
    const del = h('button', { type: 'button', class: 'btn small', 'aria-label': T('মুছুন', 'Remove') }, '×');
    del.onclick = () => { list.splice(i, 1); saveState(); draw(); };
    box.append(h('div', { class: 'branch' }, ...render(b, i), del));
  });
  const btn = h('button', { type: 'button', class: 'btn small', 'data-testid': testid + '-add' }, '+ ' + addLabel);
  btn.onclick = () => { list.push(add()); saveState(); draw(); };
  box.append(btn);
  return box;
}

function muslimForm(bd: boolean): Node[] {
  const sex = card(T('মৃত ব্যক্তি', 'The deceased'), h('div', { class: 'row' },
    seg('sex', st.sex, [['m', T('পুরুষ', 'Male')], ['f', T('নারী', 'Female')]], (v) => { st.sex = v; }),
    st.sex === 'm' ? num('wife', 'স্ত্রী', 4) : num('husband', 'স্বামী', 1)));
  const kids = card(T('সন্তান', 'Children'), fields(num('son', 'পুত্র'), num('daughter', 'কন্যা'), ...(bd ? [] : [num('sonSon', 'পুত্রের পুত্র'), num('sonDaughter', 'পুত্রের কন্যা')])));
  if (bd) kids.append(
    h('h2', { style: 'margin-top:10px' }, T('আগে মৃত পুত্র/কন্যার সন্তান (৪ ধারা)', 'Children of a predeceased son or daughter (s. 4)')),
    branchList(st.pre, (b) => [
      seg('pre-sex-' + st.pre.indexOf(b), b.sex ?? 'm', [['m', T('মৃত পুত্র', 'Dead son')], ['f', T('মৃত কন্যা', 'Dead daughter')]], (v) => { b.sex = v; }),
      smallNum(b.sons, T('পুত্র', 'sons'), (v) => { b.sons = v; }), smallNum(b.daughters, T('কন্যা', 'daughters'), (v) => { b.daughters = v; }),
    ], () => ({ sex: 'm', sons: 1, daughters: 0 }), T('আগে মৃত সন্তান', 'Predeceased child'), 'inh-pre'),
    h('p', { class: 'hint' }, T('মৃত ব্যক্তির আগে মারা যাওয়া পুত্র বা কন্যার জীবিত সন্তানেরা তাঁর অংশ পান (মুসলিম পারিবারিক আইন অধ্যাদেশ ১৯৬১, ধারা ৪)।', 'Living children of a son or daughter who died before the deceased take that son\'s or daughter\'s share (MFLO 1961, s. 4).')));
  const parents = card(T('পিতা-মাতা, দাদা-দাদী, নানী', 'Parents and grandparents'), fields(num('father', 'পিতা', 1), num('mother', 'মাতা', 1), num('grandfather', 'দাদা', 1), num('grandmotherF', 'দাদী', 1), num('grandmotherM', 'নানী', 1)));
  const sibs = card(T('ভাই-বোন', 'Brothers and sisters'), fields(num('fullBrother', 'আপন ভাই'), num('fullSister', 'আপন বোন'), num('consBrother', 'বৈমাত্রেয় ভাই'), num('consSister', 'বৈমাত্রেয় বোন'), num('utBrother', 'বৈপিত্রেয় ভাই'), num('utSister', 'বৈপিত্রেয় বোন')),
    h('p', { class: 'hint' }, T('বৈমাত্রেয় = একই পিতা, ভিন্ন মাতা। বৈপিত্রেয় = একই মাতা, ভিন্ন পিতা।', 'Consanguine = same father; uterine = same mother.')));
  const far = ['fullNephew', 'consNephew', 'fullNephewSon', 'consNephewSon', 'fullUncle', 'consUncle', 'fullCousin', 'consCousin', 'fullCousinSon', 'consCousinSon'];
  const farBn = ['আপন ভাইয়ের পুত্র', 'বৈমাত্রেয় ভাইয়ের পুত্র', 'আপন ভাইয়ের পুত্রের পুত্র', 'বৈমাত্রেয় ভাইয়ের পুত্রের পুত্র', 'আপন চাচা', 'বৈমাত্রেয় চাচা', 'আপন চাচার পুত্র', 'বৈমাত্রেয় চাচার পুত্র', 'আপন চাচাতো ভাইয়ের পুত্র', 'বৈমাত্রেয় চাচাতো ভাইয়ের পুত্র'];
  const asaba = more(T('ভাতিজা, চাচা, চাচাতো ভাই (আসাবা)', "Nephews, uncles, cousins (residuaries)"), anyOf(far), fields(...far.map((k, i) => num(k, farBn[i]))));
  const dk1 = bd ? ['sonDaughterSon', 'sonDaughterDaughter'] : ['daughterSon', 'daughterDaughter', 'sonDaughterSon', 'sonDaughterDaughter'];
  const dk1Bn = bd ? ['পুত্রের কন্যার পুত্র', 'পুত্রের কন্যার কন্যা'] : ['কন্যার পুত্র', 'কন্যার কন্যা', 'পুত্রের কন্যার পুত্র', 'পুত্রের কন্যার কন্যা'];
  const dk4 = ['paternalAunt', 'paternalUtUncle', 'maternalUncle', 'maternalAunt'];
  const dk = more(T('দূরের আত্মীয় (যাবিল আরহাম)', 'Distant kindred'), anyOf([...dk1, 'maternalGrandfather', ...dk4]) || st.sib.length > 0,
    h('p', { class: 'hint' }, T('অংশীদার ও আসাবা কেউ না থাকলেই এঁরা পান (স্বামী/স্ত্রীর অংশের পর)।', 'They inherit only when there is no sharer or residuary (after the spouse).')),
    fields(...dk1.map((k, i) => num(k, dk1Bn[i])), num('maternalGrandfather', 'নানা', 1), num('paternalAunt', 'ফুফু'), num('paternalUtUncle', 'পিতার বৈপিত্রেয় ভাই'), num('maternalUncle', 'মামা'), num('maternalAunt', 'খালা')),
    h('h2', { style: 'margin-top:10px' }, T('মৃত ভাই/বোনের সন্তান (ভাতিজি, ভাগ্নে, ভাগ্নি)', "Dead siblings' children (nieces, sister's children)")),
    branchList(st.sib, (b, i) => {
      const sel = h('select', { 'aria-label': T('কার সন্তান', 'Whose children') }) as HTMLSelectElement;
      for (const r of Object.keys(ROOT) as SiblingRoot[]) { const o = h('option', { value: r }, T(...ROOT[r])); if (r === b.root) o.setAttribute('selected', ''); sel.append(o); }
      sel.onchange = () => { b.root = sel.value as SiblingRoot; saveState(); rerun(); };
      return [sel, smallNum(b.sons, T('পুত্র', 'sons'), (v) => { b.sons = v; }), smallNum(b.daughters, T('কন্যা', 'daughters'), (v) => { b.daughters = v; }), h('span', { class: 'hint' }, '#' + digits(String(i + 1)))];
    }, () => ({ root: 'fullSister', sons: 1, daughters: 0 }), T('ভাই/বোনের শাখা', 'Sibling branch'), 'inh-sib'),
    h('p', { class: 'hint' }, T('আপন ভাইয়ের পুত্র উপরের "আসাবা" অংশে; এখানে শুধু যাঁরা আসাবা নন। প্রতিটি মৃত ভাই/বোনের জন্য আলাদা শাখা।', "A full brother's son is a residuary (above); here only the others. One branch for each dead brother or sister.")));
  return [sex, kids, parents, sibs, asaba, dk];
}

function hinduForm(): Node[] {
  const mit = st.school === 'mitakshara';
  return [
    card(T('শাখা', 'School'), seg('school', st.school, [['dayabhaga', T('দায়ভাগ', 'Dayabhaga')], ['mitakshara', T('মিতাক্ষরা', 'Mitakshara')]], (v) => { st.school = v; }),
      h('p', { class: mit ? 'warn' : 'hint' }, mit ? T('মিতাক্ষরা শুধু তুলনার জন্য — বাংলাদেশে সাধারণত দায়ভাগ প্রযোজ্য। যৌথ পরিবারের (coparcenary) সম্পত্তি এখানে ধরা হয়নি, শুধু নিজস্ব সম্পত্তি।', 'Mitakshara is for comparison: Bangladesh generally applies the Dayabhaga. Only separate property, not coparcenary property.') : T('বাংলাদেশে হিন্দু উত্তরাধিকারে দায়ভাগ প্রযোজ্য; বিধবার অংশ হিন্দু নারীর সম্পত্তির অধিকার আইন ১৯৩৭ অনুযায়ী।', "Bangladesh applies the Dayabhaga; the widow's share follows the Hindu Women's Rights to Property Act 1937."))),
    card(T('স্ত্রী ও সন্তান', 'Widow and children'), fields(num('widows', 'বিধবা স্ত্রী', 4), num('sons', 'পুত্র')),
      h('h2', { style: 'margin-top:10px' }, T('আগে মৃত পুত্রের শাখা', "A predeceased son's line")),
      branchList(st.hinduBranches, (b) => {
        const w = h('input', { type: 'checkbox' }) as HTMLInputElement; w.checked = !!b.widow;
        w.onchange = () => { b.widow = w.checked; saveState(); rerun(); };
        return [smallNum(b.sons, T('তাঁর পুত্র', 'his sons'), (v) => { b.sons = v; }), h('label', {}, w, ' ' + T('তাঁর বিধবা স্ত্রী', 'his widow'))];
      }, () => ({ sons: 1, daughters: 0, widow: false }), T('মৃত পুত্রের শাখা', 'Predeceased son'), 'inh-hbranch'),
      fields(num('maidenDaughters', 'অবিবাহিত কন্যা'), num('marriedDaughters', 'পুত্রবতী বা পুত্রসম্ভবা কন্যা'), num('sonlessDaughters', 'বন্ধ্যা / অপুত্রক বিধবা কন্যা'), num('daughterSons', 'কন্যার পুত্র'))),
    card(T('পিতা-মাতা ও অন্যরা', 'Parents and others'), fields(num('father', 'পিতা', 1), num('mother', 'মাতা', 1), num('fullBrothers', 'আপন ভাই'), num('halfBrothers', 'বৈমাত্রেয় ভাই'), num('brotherSons', 'ভাইয়ের পুত্র'), num('brotherSonSons', 'ভাইয়ের পুত্রের পুত্র'), num('sisterSons', 'বোনের পুত্র'), num('fatherFather', 'দাদা', 1), num('fatherMother', 'দাদী', 1), num('fatherBrothers', 'চাচা'),
      ...(mit ? [num('sonDaughters', 'পুত্রের কন্যা'), num('daughterDaughters', 'কন্যার কন্যা'), num('sisters', 'বোন')] : []))),
  ];
}

function christianForm(): Node[] {
  return [
    card(T('মৃত ব্যক্তি', 'The deceased'), h('div', { class: 'row' },
      seg('sex', st.sex, [['m', T('পুরুষ', 'Male')], ['f', T('নারী', 'Female')]], (v) => { st.sex = v; }),
      num('spouse', st.sex === 'm' ? 'বিধবা স্ত্রী' : 'বিপত্নীক স্বামী', 1))),
    card(T('বংশধর', 'Descendants'), fields(num('children', 'জীবিত সন্তান (পুত্র/কন্যা)')),
      h('h2', { style: 'margin-top:10px' }, T('আগে মৃত সন্তানের শাখা', "A predeceased child's line")),
      branchList(st.childBranches, (b) => [smallNum(b.descendants ?? 0, T('তাঁর জীবিত সন্তান', 'his/her living children'), (v) => { b.descendants = v; })], () => ({ sons: 0, daughters: 0, descendants: 1 }), T('মৃত সন্তানের শাখা', 'Predeceased child'), 'inh-cbranch'),
      h('p', { class: 'hint' }, T('পুত্র-কন্যা সমান অংশ পান (উত্তরাধিকার আইন ১৯২৫)।', 'Sons and daughters take alike (Succession Act 1925).'))),
    card(T('বংশধর না থাকলে', 'With no descendants'), fields(num('father', 'পিতা', 1), num('mother', 'মাতা', 1), num('siblings', 'জীবিত ভাই-বোন')),
      h('h2', { style: 'margin-top:10px' }, T('মৃত ভাই/বোনের শাখা', "A dead brother's or sister's line")),
      branchList(st.sibBranches, (b) => [smallNum(b.descendants ?? 0, T('তাঁর জীবিত সন্তান', 'his/her living children'), (v) => { b.descendants = v; })], () => ({ sons: 0, daughters: 0, descendants: 1 }), T('মৃত ভাই/বোনের শাখা', 'Dead sibling'), 'inh-sbranch'),
      fields(num('nearestKindred', 'নিকটতম আত্মীয় (৪৮ ধারা)'))),
  ];
}

// ---------------------------------------------------------------- the calculation
function compute(): Result | null {
  if (tab === 'quran' || tab === 'bd') {
    const hm: MuslimHeirs = { ...st.counts };
    if (st.sex === 'm') hm.husband = 0; else hm.wife = 0;
    hm.siblingBranches = st.sib.map((b) => ({ root: b.root ?? 'fullSister', sons: b.sons, daughters: b.daughters }));
    if (tab === 'bd') { hm.sonSon = 0; hm.sonDaughter = 0; hm.daughterSon = 0; hm.daughterDaughter = 0; return bangladesh(hm, st.pre.map((b) => ({ sex: b.sex ?? 'm', sons: b.sons, daughters: b.daughters }))); }
    return islamic(hm);
  }
  if (tab === 'hindu') {
    const hh: HinduHeirs = { school: st.school, ...st.counts, sonBranches: st.hinduBranches.map((b) => ({ sons: b.sons, widow: !!b.widow })) };
    if (st.school !== 'mitakshara') { hh.sonDaughters = 0; hh.daughterDaughters = 0; hh.sisters = 0; }
    return hindu(hh);
  }
  const hc: ChristianHeirs = { ...st.counts, spouse: cnt('spouse') ? (st.sex === 'm' ? 'widow' : 'widower') : '', childBranches: st.childBranches.map((b) => ({ descendants: b.descendants ?? 0 })), siblingBranches: st.sibBranches.map((b) => ({ descendants: b.descendants ?? 0 })) };
  return christian(hc);
}

/**
 * A share in whole তিল (decisions.md 113): a তিল is not broken; half a তিল or more goes up to the next, less stays.
 * 16 annas = 76800 তিল.
 */
const TIL = 76800n;
const roundTil = (f: Frac) => { const t = (2n * f.n * TIL + f.d) / (2n * f.d); return new Frac(t, TIL); };
const rounded = (f: Frac) => !roundTil(f).eq(f);
const pct = (f: Frac) => { const v = f.toNumber() * 100; return digits((Math.round(v * 1000) / 1000).toString()) + '%'; };
const fracText = (f: Frac) => digits(f.toString());
function landOf(f: Frac): string {
  const t = parseFloat(st.land.replace(/[০-৯]/g, (d) => String(BN.indexOf(d))));
  if (!(t > 0)) return '';
  const v = f.toNumber() * t;
  return digits((Math.round(v * 10000) / 10000).toString()) + ' ' + (en ? st.unit.replace('শতক', 'decimal').replace('একর', 'acre').replace('বিঘা', 'bigha').replace('কাঠা', 'katha').replace('বর্গফুট', 'sq ft') : st.unit);
}
const labelOf = (s: HeirShare) => (en ? (EN[s.key] ?? s.key) + (s.branch !== undefined ? ` #${s.branch + 1}` : '') : s.label + (s.branch !== undefined ? ` (${digits(String(s.branch + 1))})` : ''));

function resultCard(r: Result | null): HTMLElement {
  const out = h('section', { class: 'card out', 'data-testid': 'inh-result' }, h('h2', {}, T('ফলাফল', 'Result')));
  const unit = h('select', { 'aria-label': T('একক', 'Unit') }) as HTMLSelectElement;
  for (const u of ['শতক', 'একর', 'বিঘা', 'কাঠা', 'বর্গফুট']) { const o = h('option', { value: u }, en ? ({ শতক: 'decimal', একর: 'acre', বিঘা: 'bigha', কাঠা: 'katha', বর্গফুট: 'sq ft' } as Record<string, string>)[u] : u); if (u === st.unit) o.setAttribute('selected', ''); unit.append(o); }
  unit.onchange = () => { st.unit = unit.value; saveState(); rerun(); };
  const land = h('input', { type: 'text', inputmode: 'decimal', placeholder: T('মোট জমি (ঐচ্ছিক)', 'Total land (optional)'), value: st.land, 'data-testid': 'inh-land' }) as HTMLInputElement;
  land.onchange = () => { st.land = land.value.trim(); saveState(); rerun(); };
  out.append(h('div', { class: 'land' }, land, unit));
  const shares = r?.shares ?? [];
  if (!shares.length) { out.append(h('p', { class: 'empty', 'data-testid': 'inh-empty' }, T('উত্তরাধিকারীদের সংখ্যা দিন — ফল এখানে আসবে।', 'Enter the heirs — the result appears here.'))); return out; }
  const showLand = !!landOf(Frac.ONE);
  const table = h('table', { class: 'res' },
    h('thead', {}, h('tr', {}, h('th', {}, T('উত্তরাধিকারী', 'Heir')), h('th', {}, T('প্রত্যেকে', 'Each')), h('th', { class: 'hide-s' }, '%'), h('th', {}, T('আনা-গণ্ডা', 'Anna-ganda')), ...(showLand ? [h('th', {}, T('জমি (প্রত্যেকে)', 'Land (each)'))] : []))));
  const body = h('tbody');
  for (const s of shares) {
    const ex = s.total.isZero();
    const name = h('td', {}, labelOf(s) + (s.count > 1 ? ' × ' + digits(String(s.count)) : ''));
    if (!en) name.append(h('span', { class: 'why' }, s.basis));
    const each = roundTil(s.each);
    const approx = !ex && rounded(s.each) ? '≈ ' : '';
    const signs = ex ? null : annaSigns(each);
    const anna = h('td', {}, ex ? '—' : en ? '' : approx + annaText(each));
    if (signs && !en) anna.append(h('span', { class: 'why sign' }, signs));
    if (en && !ex) anna.textContent = approx + annaText(each).replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).replace('আনা', 'anna').replace('গণ্ডা', 'ganda').replace('কড়া', 'kara').replace('কড়া', 'kara').replace('ক্রান্তি', 'kranti').replace('তিল', 'til');
    body.append(h('tr', { class: ex ? 'ex' : '', 'data-testid': 'inh-row-' + s.key + (s.branch !== undefined ? '-' + s.branch : '') },
      name, h('td', { class: 'n' }, ex ? '0' : fracText(s.each)), h('td', { class: 'n hide-s' }, ex ? '0' : pct(s.each)), anna, ...(showLand ? [h('td', { class: 'n' }, ex ? '—' : landOf(s.each))] : [])));
  }
  table.append(body);
  out.append(table);
  const total = shares.reduce((a, s) => a.add(s.total), Frac.ZERO);
  out.append(h('p', { class: total.eq(Frac.ONE) ? 'check' : 'warn', 'data-testid': 'inh-total' }, total.eq(Frac.ONE) ? T('✓ সবার অংশ মিলে পুরো সম্পত্তি (১৬ আনা)', '✓ All shares add up to the whole estate') : T('মোট: ', 'Total: ') + fracText(total)));
  if (!en && r?.notes.length) out.append(h('ul', { class: 'notes' }, ...r.notes.map((x) => h('li', {}, x))));
  if (r?.escheat) out.append(h('p', { class: 'warn' }, T('কোনো উত্তরাধিকারী পাওয়া যায়নি।', 'No heir found.')));
  out.append(h('p', { class: 'hint' }, T('এটা হিসাবের সহায়ক, আইনি মতামত নয়। ঋণ, দাফন-কাফন/সৎকারের খরচ ও অসিয়ত (মুসলিম আইনে সর্বোচ্চ ১/৩) বাদ দিয়ে যা থাকে, তার ভাগ।', 'A calculating aid, not legal advice. Shares of what is left after debts, funeral costs and any will.')));

  const actions = h('div', { class: 'actions' });
  const copy = h('button', { type: 'button', class: 'btn', 'data-testid': 'inh-copy' }, T('লেখা কপি করুন', 'Copy as text'));
  copy.onclick = async () => {
    const lines = shares.filter((s) => !s.total.isZero()).map((s) => `${labelOf(s)}${s.count > 1 ? ' × ' + digits(String(s.count)) : ''}: ${T('প্রত্যেকে', 'each')} ${fracText(s.each)} (${en ? '' : (rounded(s.each) ? '≈ ' : '') + annaText(roundTil(s.each))}${annaSigns(roundTil(s.each)) && !en ? ' = ' + annaSigns(roundTil(s.each)) : ''})${landOf(s.each) ? ', ' + landOf(s.each) : ''}`);
    try { await navigator.clipboard.writeText(lines.join('\n')); copy.textContent = T('কপি হয়েছে ✓', 'Copied ✓'); } catch { copy.textContent = T('কপি করা গেল না', 'Could not copy'); }
  };
  actions.append(copy);
  // to the hissa calculator: every share in whole তিল (decisions.md 113); it shares the land in their proportion
  const rows = shares.filter((s) => !s.total.isZero()).flatMap((s) => Array.from({ length: s.count }, (_, k) => ({ s, k })));
  if (rows.length) {
    const go = h('button', { type: 'button', class: 'btn primary', 'data-testid': 'inh-to-hissa' }, T('হিস্যা ভাগে নিন →', 'Take to Hissa →'));
    go.onclick = () => {
      const handoff = { totalLand: st.land, landUnit: st.unit, rows: rows.map(({ s, k }) => {
        let t = roundTil(s.each).n * (TIL / roundTil(s.each).d);
        const anna = t / 4800n; t %= 4800n; const gonda = t / 240n; t %= 240n; const kora = t / 60n; t %= 60n; const kranti = t / 20n; const til = t % 20n;
        return { name: labelOf(s) + (s.count > 1 ? ` ${k + 1}` : ''), anna: String(anna), gonda: String(gonda), kora: String(kora), kranti: String(kranti), til: String(til) };
      }) };
      try { sessionStorage.setItem('pn-hissa-handoff', JSON.stringify(handoff)); } catch { /* storage off */ }
      location.href = (document.querySelector('[data-testid="law-tab-hissa"]') as HTMLAnchorElement | null)?.href ?? '/hissa/';
    };
    actions.append(go);
    if (rows.some(({ s }) => rounded(s.each))) actions.append(h('span', { class: 'hint', 'data-testid': 'inh-til-note' }, T('≈ = তিল ভাঙা হয়নি: আধা তিল বা বেশি হলে পরের তিলে, কম হলে আগের তিলে। ঠিক ভাগ “প্রত্যেকে” ঘরে।', '≈ = rounded to a whole til (half a til or more goes up). The exact share is in “Each”.')));
  }
  out.append(actions);
  return out;
}

// ---------------------------------------------------------------- the page
const TITLE: Record<typeof tab, [string, string, string, string]> = {
  quran: ['মুসলিম উত্তরাধিকার — কোরআনিক (হানাফি ফিকহ)', 'Muslim inheritance — classical Hanafi', 'কোরআন, হাদিস, ইজমা ও কিয়াসের ভিত্তিতে হানাফি মাজহাবের হিসাব: অংশীদার, আসাবা, আউল, রদ্দ ও যাবিল আরহাম।', 'Hanafi rules from the Quran, Hadith, Ijma and Qiyas: sharers, residuaries, aul, radd and distant kindred.'],
  bd: ['মুসলিম উত্তরাধিকার — বাংলাদেশের আইন', 'Muslim inheritance — Bangladesh law', 'বাংলাদেশের আদালতে প্রযোজ্য হানাফি আইন, সাথে মুসলিম পারিবারিক আইন অধ্যাদেশ ১৯৬১-র ৪ ধারা (আগে মৃত সন্তানের সন্তান)।', 'Hanafi law as Bangladesh courts apply it, with s. 4 of the Muslim Family Laws Ordinance 1961 (children of a predeceased child).'],
  hindu: ['হিন্দু উত্তরাধিকার', 'Hindu inheritance', 'দায়ভাগ (বাংলাদেশে প্রযোজ্য), তুলনার জন্য মিতাক্ষরা।', 'Dayabhaga (applies in Bangladesh), Mitakshara to compare.'],
  christian: ['খ্রিস্টান উত্তরাধিকার', 'Christian inheritance', 'উত্তরাধিকার আইন ১৯২৫, ধারা ৩২–৪৮।', 'Succession Act 1925, ss. 32–48.'],
};
function draw() {
  const form = tab === 'hindu' ? hinduForm() : tab === 'christian' ? christianForm() : muslimForm(tab === 'bd');
  const t = TITLE[tab];
  const reset = h('button', { type: 'button', class: 'btn small', 'data-testid': 'inh-reset' }, T('সব মুছে নতুন', 'Clear all'));
  reset.onclick = () => { st = fresh(); saveState(); draw(); };
  const inBox = h('div', { class: 'in' }, ...form, h('div', { class: 'actions' }, reset));
  let out = resultCard(compute());
  rerun = () => { const fresh2 = resultCard(compute()); out.replaceWith(fresh2); out = fresh2; };
  root.replaceChildren(h('h1', {}, T(t[0], t[1])), h('p', { class: 'lead' }, T(t[2], t[3])), inBox, out);
}
draw();
