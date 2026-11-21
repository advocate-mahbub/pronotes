/**
 * Hindu (Dayabhaga, with the Mitakshara as an option to compare) and Christian intestate succession
 * (decisions.md 96). Same result shape as the Muslim calculator.
 *
 * Hindu: the Dayabhaga order of heirs as the Bangladesh courts apply it, with the Hindu Women's Rights
 * to Property Act 1937 s. 3 (a widow, all widows together, take a son's share; a predeceased son's
 * widow takes like a son, or like a son's son where his sons survive). A woman heir's estate is a
 * limited one (she enjoys it for life; it then goes to her husband's or father's heirs). The Hindu Law
 * of Inheritance (Amendment) Act 1929 is applied in the Mitakshara option only, as its s. 1(2) says.
 * The Mitakshara option counts separate property only, not a joint family's (coparcenary) property.
 *
 * Christian: the Succession Act 1925, ss. 32–48 (s. 33A's Tk 5,000 does not apply to Bangladeshi Christians).
 */
import { Frac } from './fraction';
import type { HeirShare, Result } from './islamic';

const n = (v: number | undefined) => Math.max(0, Math.floor(v ?? 0));
const share = (key: string, label: string, count: number, total: Frac, basis: string, kind: HeirShare['kind'] = 'fard', branch?: number): HeirShare =>
  ({ key, label, count, total, each: count ? total.div(count) : Frac.ZERO, kind, basis, branch });
const none = (key: string, label: string, count: number, by: string, branch?: number): HeirShare => share(key, label, count, Frac.ZERO, by + ' থাকায় বঞ্চিত', 'excluded', branch);

// ---------------------------------------------------------------- Hindu

/** A son who died before the deceased: his living sons and his widow (HWRPA 1937 s. 3, proviso). */
export interface HinduSonBranch { sons: number; widow: boolean }
export interface HinduHeirs {
  school: 'dayabhaga' | 'mitakshara';
  widows?: number; sons?: number; sonBranches?: HinduSonBranch[];
  /** maiden daughters; married daughters who have, or may yet have, a son; daughters who cannot (barren, sonless widow) */
  maidenDaughters?: number; marriedDaughters?: number; sonlessDaughters?: number;
  daughterSons?: number; father?: number; mother?: number;
  fullBrothers?: number; halfBrothers?: number; brotherSons?: number; brotherSonSons?: number; sisterSons?: number;
  /** Mitakshara (1929 Act): son's daughters, daughter's daughters, sisters */
  sonDaughters?: number; daughterDaughters?: number; sisters?: number;
  fatherFather?: number; fatherMother?: number; fatherBrothers?: number;
}

export function hindu(h: HinduHeirs): Result {
  const shares: HeirShare[] = [];
  const notes: string[] = [];
  const mit = h.school === 'mitakshara';
  const branches = (h.sonBranches ?? []).filter((b) => n(b.sons) || b.widow);
  const sons = n(h.sons), widows = n(h.widows);

  // 1. sons, and the lines of sons who died before (per stirpes); widows together take one son's share
  if (sons || branches.length) {
    const units = sons + branches.length + (widows ? 1 : 0);
    const unit = Frac.ONE.div(units);
    if (sons) shares.push(share('son', 'পুত্র', sons, unit.mul(sons), 'পুত্রেরা সমান ভাগে'));
    if (widows) shares.push(share('widow', 'বিধবা স্ত্রী', widows, unit, '১৯৩৭ সালের আইনের ৩ ধারা: পুত্রের সমান অংশ' + (widows > 1 ? ', সব বিধবা মিলে' : ''), 'fard'));
    branches.forEach((b, i) => {
      const s = n(b.sons);
      if (s) {
        const inner = s + (b.widow ? 1 : 0);
        shares.push(share('sonSon', 'মৃত পুত্রের পুত্র', s, unit.mul(s).div(inner), 'মৃত পুত্রের অংশ তাঁর পুত্রদের (per stirpes)', 'fard', i));
        if (b.widow) shares.push(share('sonWidow', 'মৃত পুত্রের বিধবা স্ত্রী', 1, unit.div(inner), '৩ ধারার শর্ত: পৌত্রের সমান অংশ', 'fard', i));
      } else shares.push(share('sonWidow', 'মৃত পুত্রের বিধবা স্ত্রী', 1, unit, '৩ ধারার শর্ত: পুত্রের সমান অংশ', 'fard', i));
    });
    notes.push('বিধবা ও মৃত পুত্রের বিধবার অংশ সীমিত স্বত্ব (জীবনস্বত্ব): বিক্রি/হস্তান্তর সাধারণত করা যায় না, মৃত্যুর পর তা স্বামীর উত্তরাধিকারীদের কাছে যায়।');
    exRest(h, shares, 'পুত্র/পৌত্র', ['widows']);
    return { shares, notes, escheat: false };
  }
  // 2. the widow (alone now) takes all
  if (widows) {
    shares.push(share('widow', 'বিধবা স্ত্রী', widows, Frac.ONE, 'পুত্র/পৌত্র না থাকায় সম্পূর্ণ সম্পত্তি (সীমিত স্বত্বে)' + (widows > 1 ? ', সবাই মিলে' : '')));
    notes.push('বিধবার স্বত্ব সীমিত: তাঁর মৃত্যুর পর সম্পত্তি স্বামীর তখনকার নিকটতম উত্তরাধিকারীর কাছে যায় (reversioner)।');
    exRest(h, shares, 'বিধবা স্ত্রী', ['widows']);
    return { shares, notes, escheat: false };
  }
  // 3. daughters: maiden first; then those who have or may have a son (Dayabhaga). Mitakshara: all daughters (unmarried first).
  const maiden = n(h.maidenDaughters), married = n(h.marriedDaughters), sonless = n(h.sonlessDaughters);
  const daughterGroup: [string, string, number][] = mit
    ? (maiden ? [['maidenDaughter', 'অবিবাহিত কন্যা', maiden]] : married + sonless ? [['marriedDaughter', 'বিবাহিত কন্যা', married], ['sonlessDaughter', 'অপুত্রক/বন্ধ্যা কন্যা', sonless]] : [])
    : (maiden ? [['maidenDaughter', 'অবিবাহিত কন্যা', maiden]] : married ? [['marriedDaughter', 'পুত্রবতী বা পুত্রসম্ভবা কন্যা', married]] : []);
  const dCount = daughterGroup.reduce((s, g) => s + g[2], 0);
  if (dCount) {
    for (const [key, label, cnt] of daughterGroup) if (cnt) shares.push(share(key, label, cnt, Frac.ONE.mul(cnt).div(dCount), 'কন্যারা সমান ভাগে (সীমিত স্বত্বে)'));
    if (!mit) { if (maiden && married) shares.push(none('marriedDaughter', 'পুত্রবতী বা পুত্রসম্ভবা কন্যা', married, 'অবিবাহিত কন্যা')); if (sonless) shares.push(none('sonlessDaughter', 'অপুত্রক বিধবা/বন্ধ্যা কন্যা', sonless, 'দায়ভাগে উত্তরাধিকারী নন; অন্য কন্যা')); }
    else if (maiden && married + sonless) shares.push(none('marriedDaughter', 'বিবাহিত কন্যা', married + sonless, 'অবিবাহিত কন্যা'));
    notes.push('কন্যার স্বত্ব সীমিত: তাঁর মৃত্যুর পর সম্পত্তি পিতার তখনকার নিকটতম উত্তরাধিকারীর কাছে যায়।');
    exRest(h, shares, 'কন্যা', ['maidenDaughters', 'marriedDaughters', 'sonlessDaughters']);
    return { shares, notes, escheat: false };
  }
  if (!mit && sonless) shares.push(none('sonlessDaughter', 'অপুত্রক বিধবা/বন্ধ্যা কন্যা', sonless, 'দায়ভাগে উত্তরাধিকারী নন;'));
  // 4. onwards: one class at a time, the first present takes all, shared equally
  const order: [keyof HinduHeirs, string][] = mit
    ? [['daughterSons', 'কন্যার পুত্র'], ['mother', 'মাতা'], ['father', 'পিতা'], ['fullBrothers', 'আপন ভাই'], ['halfBrothers', 'বৈমাত্রেয় ভাই'], ['brotherSons', 'ভাইয়ের পুত্র'], ['brotherSonSons', 'ভাইয়ের পুত্রের পুত্র'], ['fatherMother', 'দাদী'], ['fatherFather', 'দাদা'],
      ['sonDaughters', 'পুত্রের কন্যা'], ['daughterDaughters', 'কন্যার কন্যা'], ['sisters', 'বোন'], ['sisterSons', 'বোনের পুত্র'], ['fatherBrothers', 'চাচা']]
    : [['daughterSons', 'কন্যার পুত্র'], ['father', 'পিতা'], ['mother', 'মাতা'], ['fullBrothers', 'আপন ভাই'], ['halfBrothers', 'বৈমাত্রেয় ভাই'], ['brotherSons', 'ভাইয়ের পুত্র'], ['brotherSonSons', 'ভাইয়ের পুত্রের পুত্র'], ['sisterSons', 'বোনের পুত্র'], ['fatherFather', 'দাদা'], ['fatherMother', 'দাদী'], ['fatherBrothers', 'চাচা']];
  let taker = '';
  for (const [k, label] of order) {
    const cnt = n(h[k] as number);
    if (!cnt) continue;
    if (taker) { shares.push(none(k, label, cnt, taker)); continue; }
    shares.push(share(k, label, cnt, Frac.ONE, (cnt > 1 ? 'সমান ভাগে ' : '') + 'সম্পূর্ণ সম্পত্তি' + (k === 'mother' || k === 'fatherMother' || k === 'sonDaughters' || k === 'daughterDaughters' || k === 'sisters' ? ' (সীমিত স্বত্বে)' : '')));
    taker = label;
  }
  if (!mit) for (const k of ['sonDaughters', 'daughterDaughters', 'sisters'] as const) if (n(h[k])) shares.push(none(k, ({ sonDaughters: 'পুত্রের কন্যা', daughterDaughters: 'কন্যার কন্যা', sisters: 'বোন' })[k], n(h[k]), 'দায়ভাগের তালিকায় নেই (১৯২৯ সালের আইন শুধু মিতাক্ষরায়);'));
  if (!taker) notes.push('তালিকার কেউ নেই: আরও দূরের সপিণ্ড, সকুল্য, সমানোদক আত্মীয়দের হিসাব এই ক্যালকুলেটরে নেই — আইনজীবীর পরামর্শ নিন।');
  return { shares, notes, escheat: !taker };
}
/** everybody after the class that took: shown as left out */
function exRest(h: HinduHeirs, shares: HeirShare[], by: string, skip: string[]) {
  const all: [keyof HinduHeirs, string][] = [['widows', 'বিধবা স্ত্রী'], ['maidenDaughters', 'অবিবাহিত কন্যা'], ['marriedDaughters', 'বিবাহিত কন্যা'], ['sonlessDaughters', 'অপুত্রক/বন্ধ্যা কন্যা'], ['daughterSons', 'কন্যার পুত্র'], ['father', 'পিতা'], ['mother', 'মাতা'], ['fullBrothers', 'আপন ভাই'], ['halfBrothers', 'বৈমাত্রেয় ভাই'], ['brotherSons', 'ভাইয়ের পুত্র'], ['brotherSonSons', 'ভাইয়ের পুত্রের পুত্র'], ['sisterSons', 'বোনের পুত্র'], ['sonDaughters', 'পুত্রের কন্যা'], ['daughterDaughters', 'কন্যার কন্যা'], ['sisters', 'বোন'], ['fatherFather', 'দাদা'], ['fatherMother', 'দাদী'], ['fatherBrothers', 'চাচা']];
  for (const [k, label] of all) if (!skip.includes(k) && n(h[k] as number)) shares.push(none(k, label, n(h[k] as number), by));
}

// ---------------------------------------------------------------- Christian

/** A child (or brother/sister) who died before, with how many of their own descendants are alive. */
export interface ChristianBranch { descendants: number }
export interface ChristianHeirs {
  /** 'widow' | 'widower' | '' */
  spouse?: '' | 'widow' | 'widower';
  children?: number; childBranches?: ChristianBranch[]; grandchildrenOnly?: number;
  father?: number; mother?: number; siblings?: number; siblingBranches?: ChristianBranch[];
  /** s. 48: relatives in the nearest degree of kindred, when none of the above */
  nearestKindred?: number;
}

export function christian(h: ChristianHeirs): Result {
  const shares: HeirShare[] = [];
  const notes: string[] = [];
  const childBranches = (h.childBranches ?? []).filter((b) => n(b.descendants));
  const sibBranches = (h.siblingBranches ?? []).filter((b) => n(b.descendants));
  const children = n(h.children), gOnly = n(h.grandchildrenOnly);
  const lineal = children + childBranches.length + gOnly > 0;
  const kindred = n(h.father) + n(h.mother) + n(h.siblings) + sibBranches.length + n(h.nearestKindred) > 0;
  const sp = h.spouse === 'widow' ? 'বিধবা স্ত্রী' : h.spouse === 'widower' ? 'বিপত্নীক স্বামী' : '';
  let rest = Frac.ONE;
  if (sp) {
    const t = lineal ? Frac.of(1, 3) : kindred ? Frac.of(1, 2) : Frac.ONE;
    shares.push(share(h.spouse!, sp, 1, t, lineal ? '৩৩(ক) ধারা: বংশধর থাকায় ১/৩' : kindred ? '৩৩(খ) ধারা: বংশধর না থাকায় ১/২' : '৩৩(গ) ধারা: আর কেউ না থাকায় সম্পূর্ণ'));
    if (h.spouse === 'widower') notes.push('৩৫ ধারা: স্ত্রীর সম্পত্তিতে স্বামীর অধিকার বিধবার মতোই।');
    rest = Frac.ONE.sub(t);
  }
  if (lineal) {
    if (children) {
      // ss. 37, 40: living children and each dead child's line get a share each
      const units = children + childBranches.length;
      shares.push(share('child', 'সন্তান (পুত্র/কন্যা)', children, rest.mul(children).div(units), childBranches.length ? '৪০ ধারা: প্রত্যেক সন্তান ও মৃত সন্তানের শাখা সমান' : '৩৭ ধারা: সন্তানেরা সমান (পুত্র-কন্যা সমান)'));
      childBranches.forEach((b, i) => shares.push(share('grandchild', 'মৃত সন্তানের সন্তান', n(b.descendants), rest.div(units), '৪০ ধারা: মৃত সন্তানের অংশ তাঁর সন্তানদের সমান ভাগে', 'fard', i)));
    } else {
      // s. 38: only grandchildren — equal per head
      const all = gOnly + childBranches.reduce((s, b) => s + n(b.descendants), 0);
      shares.push(share('grandchild', 'নাতি-নাতনি', all, rest, '৩৮ ধারা: শুধু নাতি-নাতনি থাকলে সবাই সমান'));
    }
    for (const [k, label] of [['father', 'পিতা'], ['mother', 'মাতা'], ['siblings', 'ভাই-বোন'], ['nearestKindred', 'নিকটতম আত্মীয়']] as const) if (n(h[k])) shares.push(none(k, label, n(h[k]), 'বংশধর'));
    return { shares, notes, escheat: false };
  }
  if (!kindred) return { shares, notes: sp ? notes : ['কোনো উত্তরাধিকারী নেই: ৩৪ ধারায় সম্পত্তি সরকারের।'], escheat: !sp };
  if (n(h.father)) {
    shares.push(share('father', 'পিতা', 1, rest, '৪২ ধারা: পিতা জীবিত থাকলে বাকি সব পিতার'));
    for (const [k, label] of [['mother', 'মাতা'], ['siblings', 'ভাই-বোন'], ['nearestKindred', 'নিকটতম আত্মীয়']] as const) if (n(h[k])) shares.push(none(k, label, n(h[k]), 'পিতা'));
    return { shares, notes, escheat: false };
  }
  // ss. 43–47: mother, each living brother/sister, and each dead one's children (their parent's share) — all equal
  const units = n(h.mother) + n(h.siblings) + sibBranches.length;
  if (units) {
    const sec = n(h.mother) ? (n(h.siblings) || sibBranches.length ? (sibBranches.length ? (n(h.siblings) ? '৪৪' : '৪৫') : '৪৩') : '৪৬') : '৪৭';
    const unit = rest.div(units);
    if (n(h.mother)) shares.push(share('mother', 'মাতা', 1, unit, `${sec} ধারা`));
    if (n(h.siblings)) shares.push(share('siblings', 'ভাই-বোন', n(h.siblings), unit.mul(n(h.siblings)), `${sec} ধারা: প্রত্যেকে সমান (আপন/সৎ ও ভাই/বোনে পার্থক্য নেই)`));
    sibBranches.forEach((b, i) => shares.push(share('siblingChild', 'মৃত ভাই/বোনের সন্তান', n(b.descendants), unit, `${sec} ধারা: মৃত ভাই/বোনের অংশ তাঁর সন্তানদের সমান ভাগে`, 'fard', i)));
    if (n(h.nearestKindred)) shares.push(none('nearestKindred', 'নিকটতম আত্মীয়', n(h.nearestKindred), 'মাতা/ভাই-বোন'));
    return { shares, notes, escheat: false };
  }
  shares.push(share('nearestKindred', 'নিকটতম আত্মীয়', n(h.nearestKindred), rest, '৪৮ ধারা: নিকটতম সম্পর্কের আত্মীয়রা সমান ভাগে'));
  notes.push('নিকটতম সম্পর্ক গোনা হয় ২৫–২৮ ধারা অনুযায়ী (সাধারণ পূর্বপুরুষ পর্যন্ত উঠে আবার নামা) — কারা নিকটতম, তা নিশ্চিত হয়ে সংখ্যা দিন।');
  return { shares, notes, escheat: false };
}
