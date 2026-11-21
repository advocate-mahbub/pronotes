/**
 * Muslim inheritance, Hanafi school (decisions.md 96): sharers (আসহাবুল ফুরুজ), residuaries (আসাবা),
 * আউল and রদ্দ, then distant kindred (যাবিল আরহাম) classes I–IV by Imam Muhammad's method, the one
 * Mulla's Principles of Mahomedan Law gives as followed in the subcontinent.
 *
 * Two uses:
 * - "কোরআনিক" (classical fiqh: Quran, Hadith, Ijma, Qiyas): `islamic(heirs)`.
 * - "বাংলাদেশের আইন": the same, plus section 4 of the Muslim Family Laws Ordinance 1961 — the children of
 *   a son or daughter who died before the deceased take, per stirpes, the share that son or daughter
 *   would have had (`bangladesh(heirs, predeceased)`).
 *
 * Choices where the schools differ (all the Hanafi fatwa positions):
 * - the paternal grandfather excludes full and consanguine brothers and sisters (Abu Hanifa);
 * - two or more brothers/sisters reduce the mother to 1/6 even when the father excludes them;
 * - "মুশতারাকা" (husband, mother, uterine and full brothers): full brothers get nothing;
 * - return (রদ্দ) never goes to a husband or wife while any other sharer or distant kindred is there.
 */
import { Frac, sum } from './fraction';

export type Sex = 'm' | 'f';

/** How many of each relation are alive (0 when absent). */
export interface MuslimHeirs {
  husband?: number; wife?: number;
  father?: number; mother?: number; grandfather?: number; grandmotherF?: number; grandmotherM?: number;
  son?: number; daughter?: number; sonSon?: number; sonDaughter?: number;
  fullBrother?: number; fullSister?: number; consBrother?: number; consSister?: number; utBrother?: number; utSister?: number;
  fullNephew?: number; consNephew?: number; fullNephewSon?: number; consNephewSon?: number;
  fullUncle?: number; consUncle?: number; fullCousin?: number; consCousin?: number; fullCousinSon?: number; consCousinSon?: number;
  /** distant kindred, class I */
  daughterSon?: number; daughterDaughter?: number; sonDaughterSon?: number; sonDaughterDaughter?: number;
  /** class II */
  maternalGrandfather?: number;
  /** class III: the children of brothers and sisters, by the brother or sister they come through */
  siblingBranches?: SiblingBranch[];
  /** class IV (whole-blood aunts and uncles; father's uterine brothers) */
  paternalAunt?: number; paternalUtUncle?: number; maternalUncle?: number; maternalAunt?: number;
}
export type SiblingRoot = 'fullBrother' | 'fullSister' | 'consBrother' | 'consSister' | 'utBrother' | 'utSister';
/** One dead brother or sister and their living children (class III takes through them). */
export interface SiblingBranch { root: SiblingRoot; sons: number; daughters: number }
/** A son or daughter who died before the deceased, and their living children (MFLO s. 4). */
export interface PredeceasedChild { sex: Sex; sons: number; daughters: number }

export type ShareKind = 'fard' | 'asaba' | 'fard+asaba' | 'radd' | 'dk' | 'excluded' | 's4';
export interface HeirShare {
  key: string;
  /** Bangla label (the page translates) */
  label: string;
  count: number;
  /** each one's share of the whole estate */
  each: Frac;
  total: Frac;
  kind: ShareKind;
  /** why, in a few Bangla words */
  basis: string;
  /** index of the branch, for class III and s. 4 rows */
  branch?: number;
}
export interface Result {
  shares: HeirShare[];
  /** what was done to the whole: আউল (shares cut down) or রদ্দ (rest returned) */
  notes: string[];
  /** nothing for anyone (no heir given) */
  escheat: boolean;
}

export const LABEL: Record<string, string> = {
  husband: 'স্বামী', wife: 'স্ত্রী', father: 'পিতা', mother: 'মাতা', grandfather: 'দাদা', grandmotherF: 'দাদী', grandmotherM: 'নানী',
  son: 'পুত্র', daughter: 'কন্যা', sonSon: 'পুত্রের পুত্র', sonDaughter: 'পুত্রের কন্যা',
  fullBrother: 'আপন ভাই', fullSister: 'আপন বোন', consBrother: 'বৈমাত্রেয় ভাই', consSister: 'বৈমাত্রেয় বোন', utBrother: 'বৈপিত্রেয় ভাই', utSister: 'বৈপিত্রেয় বোন',
  fullNephew: 'আপন ভাইয়ের পুত্র', consNephew: 'বৈমাত্রেয় ভাইয়ের পুত্র', fullNephewSon: 'আপন ভাইয়ের পুত্রের পুত্র', consNephewSon: 'বৈমাত্রেয় ভাইয়ের পুত্রের পুত্র',
  fullUncle: 'আপন চাচা', consUncle: 'বৈমাত্রেয় চাচা', fullCousin: 'আপন চাচার পুত্র', consCousin: 'বৈমাত্রেয় চাচার পুত্র', fullCousinSon: 'আপন চাচাতো ভাইয়ের পুত্র', consCousinSon: 'বৈমাত্রেয় চাচাতো ভাইয়ের পুত্র',
  daughterSon: 'কন্যার পুত্র', daughterDaughter: 'কন্যার কন্যা', sonDaughterSon: 'পুত্রের কন্যার পুত্র', sonDaughterDaughter: 'পুত্রের কন্যার কন্যা',
  maternalGrandfather: 'নানা',
  paternalAunt: 'ফুফু', paternalUtUncle: 'পিতার বৈপিত্রেয় ভাই', maternalUncle: 'মামা', maternalAunt: 'খালা',
};
const ROOT_LABEL: Record<SiblingRoot, string> = {
  fullBrother: 'আপন ভাই', fullSister: 'আপন বোন', consBrother: 'বৈমাত্রেয় ভাই', consSister: 'বৈমাত্রেয় বোন', utBrother: 'বৈপিত্রেয় ভাই', utSister: 'বৈপিত্রেয় বোন',
};

/** The agnatic residuaries after the father and grandfather, nearest first. */
const COLLATERAL: (keyof MuslimHeirs)[] = ['fullNephew', 'consNephew', 'fullNephewSon', 'consNephewSon', 'fullUncle', 'consUncle', 'fullCousin', 'consCousin', 'fullCousinSon', 'consCousinSon'];

const n = (v: number | undefined) => Math.max(0, Math.floor(v ?? 0));

interface Line { key: string; count: number; total: Frac; kind: ShareKind; basis: string; weightM?: number; branch?: number; labelOverride?: string }

/**
 * Sharers and residuaries only. Returns the lines and the part left over (0 if a residuary took it,
 * negative never: আউল scales the shares down first).
 */
function sharersAndResiduaries(h: MuslimHeirs): { lines: Line[]; left: Frac; aul: boolean; spouseTotal: Frac } {
  const c = (k: keyof MuslimHeirs) => n(h[k] as number | undefined);
  const lines: Line[] = [];
  const out = (key: string, count: number, total: Frac, kind: ShareKind, basis: string) => lines.push({ key, count, total, kind, basis });
  const ex = (key: string, count: number, by: string) => { if (count) out(key, count, Frac.ZERO, 'excluded', by + ' থাকায় বঞ্চিত'); };

  const son = c('son'), daughter = c('daughter');
  const sonSon = son ? 0 : c('sonSon');
  const sonDaughter = son ? 0 : c('sonDaughter');
  if (son) { ex('sonSon', c('sonSon'), 'পুত্র'); ex('sonDaughter', c('sonDaughter'), 'পুত্র'); }
  const desc = son + daughter + sonSon + sonDaughter > 0; // a child or a son's child
  const maleDesc = son + sonSon > 0;
  const father = c('father');
  const grandfather = father ? 0 : c('grandfather');
  if (father) ex('grandfather', c('grandfather'), 'পিতা');
  const sibsAll = c('fullBrother') + c('fullSister') + c('consBrother') + c('consSister') + c('utBrother') + c('utSister');

  // ---- spouse
  let spouseTotal = Frac.ZERO;
  if (c('husband')) { spouseTotal = desc ? Frac.of(1, 4) : Frac.of(1, 2); out('husband', 1, spouseTotal, 'fard', desc ? 'সন্তান থাকায় ১/৪' : 'সন্তান না থাকায় ১/২'); }
  else if (c('wife')) { spouseTotal = desc ? Frac.of(1, 8) : Frac.of(1, 4); out('wife', c('wife'), spouseTotal, 'fard', (desc ? 'সন্তান থাকায় ১/৮' : 'সন্তান না থাকায় ১/৪') + (c('wife') > 1 ? ', সব স্ত্রী মিলে' : '')); }

  // ---- mother (with the two "উমারিয়্যাতাইন" cases)
  const mother = c('mother');
  if (mother) {
    if (desc || sibsAll >= 2) out('mother', 1, Frac.of(1, 6), 'fard', desc ? 'সন্তান থাকায় ১/৬' : 'একাধিক ভাই-বোন থাকায় ১/৬');
    else if (spouseTotal.n > 0n && father) {
      out('mother', 1, Frac.ONE.sub(spouseTotal).div(3), 'fard', 'স্বামী/স্ত্রী ও পিতা থাকায় বাকির ১/৩ (উমারিয়্যাতাইন)');
    } else out('mother', 1, Frac.of(1, 3), 'fard', '১/৩');
  }

  // ---- grandmothers (true): 1/6 together; the mother excludes both, the father the father's mother
  const gmF = mother || father ? 0 : c('grandmotherF');
  const gmM = mother ? 0 : c('grandmotherM');
  if (mother) { ex('grandmotherF', c('grandmotherF'), 'মাতা'); ex('grandmotherM', c('grandmotherM'), 'মাতা'); }
  else if (father) ex('grandmotherF', c('grandmotherF'), 'পিতা');
  if (gmF + gmM) {
    const each = Frac.of(1, 6).div(gmF + gmM);
    if (gmF) out('grandmotherF', gmF, each.mul(gmF), 'fard', '১/৬' + (gmM ? ', নানীর সাথে সমান ভাগে' : ''));
    if (gmM) out('grandmotherM', gmM, each.mul(gmM), 'fard', '১/৬' + (gmF ? ', দাদীর সাথে সমান ভাগে' : ''));
  }

  // ---- father / grandfather: 1/6 with a male descendant; 1/6 + rest with only female ones; else rest
  const pater = father ? 'father' : grandfather ? 'grandfather' : '';
  if (pater && maleDesc) out(pater, 1, Frac.of(1, 6), 'fard', 'পুত্রসন্তান থাকায় ১/৬');
  else if (pater && desc) out(pater, 1, Frac.of(1, 6), 'fard+asaba', 'কন্যাসন্তান থাকায় ১/৬ ও বাকি অংশ');

  // ---- daughters
  if (daughter && !son) out('daughter', daughter, daughter === 1 ? Frac.of(1, 2) : Frac.of(2, 3), 'fard', daughter === 1 ? 'একমাত্র কন্যা ১/২' : 'একাধিক কন্যা মিলে ২/৩');
  // ---- son's daughters
  if (sonDaughter && !sonSon) {
    if (daughter >= 2) ex('sonDaughter', sonDaughter, 'দুই বা ততোধিক কন্যা');
    else if (daughter === 1) out('sonDaughter', sonDaughter, Frac.of(1, 6), 'fard', 'এক কন্যার সাথে ১/৬ (২/৩ পূরণ)');
    else out('sonDaughter', sonDaughter, sonDaughter === 1 ? Frac.of(1, 2) : Frac.of(2, 3), 'fard', sonDaughter === 1 ? '১/২' : 'মিলে ২/৩');
  }

  // ---- uterine brothers and sisters
  const ut = c('utBrother') + c('utSister');
  const utBlock = desc ? 'সন্তান' : father ? 'পিতা' : grandfather ? 'দাদা' : '';
  if (ut && utBlock) { ex('utBrother', c('utBrother'), utBlock); ex('utSister', c('utSister'), utBlock); }
  else if (ut) {
    const t = ut === 1 ? Frac.of(1, 6) : Frac.of(1, 3);
    const each = t.div(ut);
    if (c('utBrother')) out('utBrother', c('utBrother'), each.mul(c('utBrother')), 'fard', ut === 1 ? '১/৬' : 'বৈপিত্রেয় ভাই-বোন মিলে ১/৩, নারী-পুরুষ সমান');
    if (c('utSister')) out('utSister', c('utSister'), each.mul(c('utSister')), 'fard', ut === 1 ? '১/৬' : 'বৈপিত্রেয় ভাই-বোন মিলে ১/৩, নারী-পুরুষ সমান');
  }

  // ---- full and consanguine siblings (excluded by a male descendant, father, grandfather)
  const sibBlock = maleDesc ? 'পুত্রসন্তান' : father ? 'পিতা' : grandfather ? 'দাদা' : '';
  const fB = c('fullBrother'), fS = c('fullSister'), cB = c('consBrother'), cS = c('consSister');
  const femaleDesc = daughter + sonDaughter > 0;
  let fullSisterResiduary = false;
  let consSisterResiduary = false;
  if (sibBlock) { ex('fullBrother', fB, sibBlock); ex('fullSister', fS, sibBlock); ex('consBrother', cB, sibBlock); ex('consSister', cS, sibBlock); }
  else {
    if (fS && !fB) {
      if (femaleDesc) fullSisterResiduary = true; // residuary with the daughters (আসাবা মাআল গায়র)
      else out('fullSister', fS, fS === 1 ? Frac.of(1, 2) : Frac.of(2, 3), 'fard', fS === 1 ? '১/২' : 'মিলে ২/৩');
    }
    // consanguine: out when a full brother, or a full sister who is residuary, is there
    const consBlock = fB ? 'আপন ভাই' : fullSisterResiduary ? 'কন্যার সাথে আসাবা আপন বোন' : '';
    if (consBlock) { ex('consBrother', cB, consBlock); ex('consSister', cS, consBlock); }
    else if (cS && !cB) {
      if (fS >= 2) ex('consSister', cS, 'দুই বা ততোধিক আপন বোন');
      else if (femaleDesc) consSisterResiduary = true;
      else if (fS === 1) out('consSister', cS, Frac.of(1, 6), 'fard', 'এক আপন বোনের সাথে ১/৬ (২/৩ পূরণ)');
      else out('consSister', cS, cS === 1 ? Frac.of(1, 2) : Frac.of(2, 3), 'fard', cS === 1 ? '১/২' : 'মিলে ২/৩');
    }
  }

  // ---- আউল: the shares add up to more than the whole
  let fixed = sum(lines.map((l) => l.total));
  let aul = false;
  if (fixed.cmp(Frac.ONE) > 0) {
    aul = true;
    for (const l of lines) l.total = l.total.div(fixed);
    spouseTotal = spouseTotal.div(fixed);
    fixed = Frac.ONE;
  }
  let left = Frac.ONE.sub(fixed);

  // ---- the residuary (আসাবা): the nearest takes all that is left
  const give = (parts: { key: string; count: number; w: number }[], basis: string) => {
    const units = parts.reduce((s, p) => s + p.count * p.w, 0);
    const none = left.isZero();
    for (const p of parts) if (p.count) {
      const total = left.mul(p.count * p.w).div(units);
      if (none && !lines.some((l) => l.key === p.key)) { lines.push({ key: p.key, count: p.count, total, kind: 'asaba', basis: 'আসাবা, কিন্তু অবশিষ্ট কিছু নেই' }); continue; }
      const had = lines.find((l) => l.key === p.key && l.kind === 'fard+asaba');
      if (had) { had.total = had.total.add(total); } else lines.push({ key: p.key, count: p.count, total, kind: 'asaba', basis });
    }
    left = Frac.ZERO;
  };
  const takers: [boolean, () => void][] = [
    [son > 0, () => give([{ key: 'son', count: son, w: 2 }, { key: 'daughter', count: daughter, w: 1 }], 'অবশিষ্টাংশ, পুত্র কন্যার দ্বিগুণ')],
    [sonSon > 0, () => give([{ key: 'sonSon', count: sonSon, w: 2 }, { key: 'sonDaughter', count: sonDaughter, w: 1 }], 'অবশিষ্টাংশ, পুরুষ নারীর দ্বিগুণ')],
    [!!pater, () => give([{ key: pater, count: 1, w: 1 }], 'অবশিষ্টাংশ (আসাবা)')],
    [!sibBlock && fB > 0, () => give([{ key: 'fullBrother', count: fB, w: 2 }, { key: 'fullSister', count: fS, w: 1 }], 'অবশিষ্টাংশ, ভাই বোনের দ্বিগুণ')],
    [fullSisterResiduary, () => give([{ key: 'fullSister', count: fS, w: 1 }], 'কন্যার সাথে আসাবা হিসেবে অবশিষ্টাংশ')],
    [!sibBlock && !fB && !fullSisterResiduary && cB > 0, () => give([{ key: 'consBrother', count: cB, w: 2 }, { key: 'consSister', count: cS, w: 1 }], 'অবশিষ্টাংশ, ভাই বোনের দ্বিগুণ')],
    [consSisterResiduary, () => give([{ key: 'consSister', count: cS, w: 1 }], 'কন্যার সাথে আসাবা হিসেবে অবশিষ্টাংশ')],
  ];
  let taken = false;
  for (const [has, act] of takers) if (has && !taken) { taken = true; act(); }
  // farther agnates, only with nobody nearer (a male descendant, father/grandfather, brothers, or a residuary sister)
  const nearer = taken;
  let farthestBy = nearer ? 'নিকটতর আসাবা' : '';
  for (const k of COLLATERAL) {
    const cnt = c(k);
    if (!cnt) continue;
    if (farthestBy) { ex(k, cnt, farthestBy); continue; }
    give([{ key: k, count: cnt, w: 1 }], 'অবশিষ্টাংশ (আসাবা)');
    farthestBy = 'নিকটতর আসাবা';
    taken = true;
  }
  if (!taken) for (const l of lines) if (l.kind === 'fard+asaba') l.basis = '১/৬'; // nothing left over after all
  return { lines, left, aul, spouseTotal };
}

/** Class III: the brothers and sisters the children come through are treated as the heirs (Imam Muhammad). */
function siblingRootShares(branches: SiblingBranch[]): Map<number, Frac> {
  const roots = branches.map((b, i) => ({ ...b, i }));
  const by = (r: SiblingRoot) => roots.filter((b) => b.root === r);
  const res = new Map<number, Frac>();
  const put = (list: typeof roots, total: Frac, w: (r: SiblingRoot) => number) => {
    const units = list.reduce((s, b) => s + w(b.root), 0);
    for (const b of list) res.set(b.i, (res.get(b.i) ?? Frac.ZERO).add(total.mul(w(b.root)).div(units)));
  };
  const ut = [...by('utBrother'), ...by('utSister')];
  const fB = by('fullBrother'), fS = by('fullSister'), cB = by('consBrother'), cS = by('consSister');
  let fixed = Frac.ZERO;
  const shares: [typeof roots, Frac][] = [];
  if (ut.length) { const t = ut.length === 1 ? Frac.of(1, 6) : Frac.of(1, 3); shares.push([ut, t]); fixed = fixed.add(t); }
  let residuary: typeof roots = [];
  if (fB.length) residuary = [...fB, ...fS];
  else {
    if (fS.length) { const t = fS.length === 1 ? Frac.of(1, 2) : Frac.of(2, 3); shares.push([fS, t]); fixed = fixed.add(t); }
    if (cB.length) residuary = [...cB, ...cS];
    else if (cS.length && fS.length < 2) { const t = fS.length === 1 ? Frac.of(1, 6) : cS.length === 1 ? Frac.of(1, 2) : Frac.of(2, 3); shares.push([cS, t]); fixed = fixed.add(t); }
  }
  const left = Frac.ONE.sub(fixed);
  if (residuary.length && left.n > 0n) {
    for (const [list, t] of shares) put(list, t, () => 1);
    put(residuary, left, (r) => (r.endsWith('Brother') ? 2 : 1));
  } else {
    // nobody takes the rest: it returns to all in proportion (রদ্দ)
    for (const [list, t] of shares) put(list, t.div(fixed), () => 1);
  }
  return res;
}

/** Distant kindred (যাবিল আরহাম), the first class that has anyone takes `estate`. */
function distantKindred(h: MuslimHeirs, estate: Frac): { lines: Line[]; any: boolean } {
  const c = (k: keyof MuslimHeirs) => n(h[k] as number | undefined);
  const lines: Line[] = [];
  const split = (parts: { key: string; count: number; w: number }[], total: Frac, basis: string) => {
    const units = parts.reduce((s, p) => s + p.count * p.w, 0);
    if (!units) return false;
    for (const p of parts) if (p.count) lines.push({ key: p.key, count: p.count, total: total.mul(p.count * p.w).div(units), kind: 'dk', basis });
    return true;
  };
  const exAll = (keys: (keyof MuslimHeirs)[], by: string) => { for (const k of keys) if (c(k)) lines.push({ key: k, count: c(k), total: Frac.ZERO, kind: 'excluded', basis: by + ' থাকায় বঞ্চিত' }); };
  const branches = (h.siblingBranches ?? []).filter((b) => n(b.sons) + n(b.daughters) > 0);
  const c3 = branches.length > 0;
  const c4: (keyof MuslimHeirs)[] = ['paternalAunt', 'paternalUtUncle', 'maternalUncle', 'maternalAunt'];
  const exBranches = (by: string) => branches.forEach((b, i) => {
    if (n(b.sons)) lines.push({ key: 'sibSon', count: n(b.sons), total: Frac.ZERO, kind: 'excluded', basis: by + ' থাকায় বঞ্চিত', branch: i, labelOverride: ROOT_LABEL[b.root] + 'ের পুত্র' });
    if (n(b.daughters)) lines.push({ key: 'sibDaughter', count: n(b.daughters), total: Frac.ZERO, kind: 'excluded', basis: by + ' থাকায় বঞ্চিত', branch: i, labelOverride: ROOT_LABEL[b.root] + 'ের কন্যা' });
  });

  // class I: daughter's children before son's daughter's children; males double
  if (c('daughterSon') + c('daughterDaughter')) {
    split([{ key: 'daughterSon', count: c('daughterSon'), w: 2 }, { key: 'daughterDaughter', count: c('daughterDaughter'), w: 1 }], estate, 'যাবিল আরহাম ১ম শ্রেণি, পুরুষ নারীর দ্বিগুণ');
    exAll(['sonDaughterSon', 'sonDaughterDaughter', 'maternalGrandfather', ...c4], 'কন্যার সন্তান'); exBranches('কন্যার সন্তান');
    return { lines, any: true };
  }
  if (c('sonDaughterSon') + c('sonDaughterDaughter')) {
    split([{ key: 'sonDaughterSon', count: c('sonDaughterSon'), w: 2 }, { key: 'sonDaughterDaughter', count: c('sonDaughterDaughter'), w: 1 }], estate, 'যাবিল আরহাম ১ম শ্রেণি, পুরুষ নারীর দ্বিগুণ');
    exAll(['maternalGrandfather', ...c4], 'পুত্রের কন্যার সন্তান'); exBranches('পুত্রের কন্যার সন্তান');
    return { lines, any: true };
  }
  // class II
  if (c('maternalGrandfather')) {
    split([{ key: 'maternalGrandfather', count: 1, w: 1 }], estate, 'যাবিল আরহাম ২য় শ্রেণি');
    exAll(c4, 'নানা'); exBranches('নানা');
    return { lines, any: true };
  }
  // class III: through the brothers and sisters, each one's part to their children (males double, uterine equal)
  if (c3) {
    const rootShare = siblingRootShares(branches);
    branches.forEach((b, i) => {
      const part = estate.mul(rootShare.get(i) ?? Frac.ZERO);
      const ut = b.root.startsWith('ut');
      const w = ut ? 1 : 2;
      const units = n(b.sons) * w + n(b.daughters);
      const basis = `যাবিল আরহাম ৩য় শ্রেণি: ${ROOT_LABEL[b.root]}ের অংশ তাঁর সন্তানদের` + (ut ? ', নারী-পুরুষ সমান' : ', পুত্র কন্যার দ্বিগুণ');
      const zero = part.isZero();
      if (n(b.sons)) lines.push({ key: 'sibSon', count: n(b.sons), total: zero ? Frac.ZERO : part.mul(n(b.sons) * w).div(units), kind: zero ? 'excluded' : 'dk', basis: zero ? 'নিকটতর শাখা থাকায় বঞ্চিত' : basis, branch: i, labelOverride: ROOT_LABEL[b.root] + 'ের পুত্র' });
      if (n(b.daughters)) lines.push({ key: 'sibDaughter', count: n(b.daughters), total: zero ? Frac.ZERO : part.mul(n(b.daughters)).div(units), kind: zero ? 'excluded' : 'dk', basis: zero ? 'নিকটতর শাখা থাকায় বঞ্চিত' : basis, branch: i, labelOverride: ROOT_LABEL[b.root] + 'ের কন্যা' });
    });
    exAll(c4, 'ভাই-বোনের সন্তান');
    return { lines, any: true };
  }
  // class IV: father's side 2/3, mother's side 1/3; whole blood before uterine; males double
  const pat = c('paternalAunt') ? [{ key: 'paternalAunt', count: c('paternalAunt'), w: 1 }] : c('paternalUtUncle') ? [{ key: 'paternalUtUncle', count: c('paternalUtUncle'), w: 2 }] : [];
  if (c('paternalAunt') && c('paternalUtUncle')) exAll(['paternalUtUncle'], 'আপন ফুফু');
  const mat = [{ key: 'maternalUncle', count: c('maternalUncle'), w: 2 }, { key: 'maternalAunt', count: c('maternalAunt'), w: 1 }].filter((p) => p.count);
  if (pat.length || mat.length) {
    const pT = pat.length && mat.length ? estate.mul(Frac.of(2, 3)) : pat.length ? estate : Frac.ZERO;
    const mT = estate.sub(pT);
    if (pat.length) split(pat, pT, 'যাবিল আরহাম ৪র্থ শ্রেণি: পিতার দিক' + (mat.length ? ' ২/৩' : ''));
    if (mat.length) split(mat, mT, 'যাবিল আরহাম ৪র্থ শ্রেণি: মাতার দিক' + (pat.length ? ' ১/৩' : '') + (mat.length > 1 ? ', পুরুষ নারীর দ্বিগুণ' : ''));
    return { lines, any: true };
  }
  return { lines, any: false };
}

const DK_KEYS: (keyof MuslimHeirs)[] = ['daughterSon', 'daughterDaughter', 'sonDaughterSon', 'sonDaughterDaughter', 'maternalGrandfather', 'paternalAunt', 'paternalUtUncle', 'maternalUncle', 'maternalAunt'];

/** Classical Hanafi distribution ("কোরআনিক"). */
export function islamic(h: MuslimHeirs): Result {
  const { lines, left, aul } = sharersAndResiduaries(h);
  const notes: string[] = [];
  if (aul) notes.push('আউল: নির্ধারিত অংশের যোগফল ১-এর বেশি হওয়ায় সবার অংশ একই অনুপাতে কমানো হয়েছে।');
  let rest = left;
  const blood = lines.filter((l) => l.total.n > 0n && l.key !== 'husband' && l.key !== 'wife');
  const spouse = lines.filter((l) => l.total.n > 0n && (l.key === 'husband' || l.key === 'wife'));
  const dkLines: Line[] = [];
  if (rest.n > 0n && blood.length) {
    // রদ্দ: the rest back to the blood sharers in proportion (never to a spouse while they are there)
    const base = sum(blood.map((l) => l.total));
    for (const l of blood) { l.total = l.total.add(rest.mul(l.total).div(base)); if (l.kind === 'fard') l.kind = 'radd'; }
    notes.push('রদ্দ: অবশিষ্টাংশ নেওয়ার কেউ না থাকায় বাকিটা স্বামী/স্ত্রী ছাড়া অন্য অংশীদারদের মধ্যে তাদের অংশের অনুপাতে ফেরত গেছে।');
    rest = Frac.ZERO;
  }
  if (rest.n > 0n) {
    const dk = distantKindred(h, rest);
    dkLines.push(...dk.lines);
    if (dk.any) { rest = Frac.ZERO; notes.push('যাবিল আরহাম: অংশীদার ও আসাবা না থাকায় ' + (spouse.length ? 'স্বামী/স্ত্রীর অংশের পর ' : '') + 'বাকিটা দূরবর্তী আত্মীয়রা পেয়েছেন।'); }
    else if (spouse.length) {
      for (const l of spouse) { l.total = l.total.add(rest); l.kind = 'radd'; }
      notes.push('রদ্দ: আর কোনো উত্তরাধিকারী না থাকায় বাকিটাও স্বামী/স্ত্রী পেয়েছেন।');
      rest = Frac.ZERO;
    }
  } else {
    // distant kindred get nothing while a sharer or residuary is there
    for (const k of DK_KEYS) if (n(h[k] as number)) dkLines.push({ key: k, count: n(h[k] as number), total: Frac.ZERO, kind: 'excluded', basis: 'অংশীদার/আসাবা থাকায় বঞ্চিত (যাবিল আরহাম)' });
    (h.siblingBranches ?? []).forEach((b, i) => {
      if (n(b.sons)) dkLines.push({ key: 'sibSon', count: n(b.sons), total: Frac.ZERO, kind: 'excluded', basis: 'অংশীদার/আসাবা থাকায় বঞ্চিত (যাবিল আরহাম)', branch: i, labelOverride: ROOT_LABEL[b.root] + 'ের পুত্র' });
      if (n(b.daughters)) dkLines.push({ key: 'sibDaughter', count: n(b.daughters), total: Frac.ZERO, kind: 'excluded', basis: 'অংশীদার/আসাবা থাকায় বঞ্চিত (যাবিল আরহাম)', branch: i, labelOverride: ROOT_LABEL[b.root] + 'ের কন্যা' });
    });
  }
  const all = [...lines, ...dkLines];
  const shares: HeirShare[] = all.map((l) => ({
    key: l.key, label: l.labelOverride ?? LABEL[l.key] ?? l.key, count: l.count, total: l.total, each: l.count ? l.total.div(l.count) : Frac.ZERO, kind: l.kind, basis: l.basis, branch: l.branch,
  }));
  return { shares, notes, escheat: rest.n > 0n && !shares.some((s) => s.total.n > 0n) };
}

/**
 * Bangladesh: classical Hanafi plus MFLO 1961 s. 4. Each son or daughter who died before the deceased is
 * counted as if alive; the share that would have been theirs goes to their children, sons twice daughters
 * (the Ordinance says per stirpes; inside the branch the ordinary Muslim rule).
 */
export function bangladesh(h: MuslimHeirs, pre: PredeceasedChild[]): Result {
  const branches = pre.filter((p) => n(p.sons) + n(p.daughters) > 0);
  const preSons = branches.filter((p) => p.sex === 'm').length;
  const preDaughters = branches.filter((p) => p.sex === 'f').length;
  const r = islamic({ ...h, son: n(h.son) + preSons, daughter: n(h.daughter) + preDaughters });
  const out: HeirShare[] = [];
  const notes = [...r.notes];
  if (branches.length) notes.unshift('মুসলিম পারিবারিক আইন অধ্যাদেশ ১৯৬১-র ৪ ধারা: আগে মৃত পুত্র/কন্যাকে জীবিত ধরে তাঁর অংশ তাঁর সন্তানেরা পেয়েছেন।');
  for (const s of r.shares) {
    if ((s.key === 'son' && preSons) || (s.key === 'daughter' && preDaughters)) {
      const pre0 = s.key === 'son' ? preSons : preDaughters;
      const alive = s.count - pre0;
      if (alive > 0) out.push({ ...s, count: alive, total: s.each.mul(alive) });
      branches.forEach((b, i) => {
        if ((b.sex === 'm') !== (s.key === 'son')) return;
        const part = s.each;
        const units = n(b.sons) * 2 + n(b.daughters);
        // genitive: পুত্র → পুত্রের, কন্যা → কন্যার
        const who = b.sex === 'm' ? 'মৃত পুত্রের' : 'মৃত কন্যার';
        const basis = `৪ ধারা: ${who} অংশ (${s.kind === 'excluded' ? '—' : 'জীবিত ধরে'}), পুত্র কন্যার দ্বিগুণ`;
        if (n(b.sons)) out.push({ key: 's4Son', label: `${who} পুত্র`, count: n(b.sons), total: part.mul(n(b.sons) * 2).div(units), each: part.mul(2).div(units), kind: part.isZero() ? 'excluded' : 's4', basis, branch: i });
        if (n(b.daughters)) out.push({ key: 's4Daughter', label: `${who} কন্যা`, count: n(b.daughters), total: part.mul(n(b.daughters)).div(units), each: part.div(units), kind: part.isZero() ? 'excluded' : 's4', basis, branch: i });
      });
    } else out.push(s);
  }
  return { ...r, shares: out, notes };
}
