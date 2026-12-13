/** The AI summaries' prompts and their check (decisions.md 208; used by tools/build-summaries.mjs). */
// ── the prompts: our own words, nothing copied, JSON back ─────────────────────────────────────────────────────
const RULES = `Write for Bangladeshi lawyers, in your own words: never copy sentences from the text. Be exact: only what the text says; if something is not in it, leave that field empty. Keep legal terms in English where Bangladeshi lawyers use them (writ, Rule, appeal, revision, section, decree). The Bangla must be standard Bangladeshi Bangla. Answer JSON only, in this shape, the same fields once in Bangla ("bn") and once in plain English ("en").`;
/** `ed`: the SCOB editors' own summary and key ratio, when the volume has them (decisions.md 212) — a guide to what
 *  the case turned on; the summary is still written from the judgment, in our own words */
/** a judgment summary's fields (decisions.md 208, 222): with the questions of law, the ratio and any obiter dicta */
export const JUDG_SHAPE = '{"facts": "", "history": [""], "questions": [{"q": "", "a": ""}], "held": "", "ratio": "", "obiter": [""], "cited": [{"case": "", "how": "", "point": ""}], "dissent": "", "proof": "", "threshold": "", "interpret": [""], "lessons": [""], "result": "", "laws": [""]}';
export const JUDG_FIELDS = `facts: what the case was about — the parties' dispute and the cause of action, in 2–3 sentences.
history: the case's path before this court, oldest first, one line each — the court and what it decided (e.g. "Joint District Judge, 2nd Court, Dhaka: suit decreed"); [] if not said.
questions: each question of LAW the court was asked to decide (not a mere question of fact), at most 4, with "q" the question in one line and "a" the court's answer to it in one or two lines; [] if the judgment raises no question of law.
held: what the court decided and its main reason, in 2–3 sentences.
ratio: the ratio decidendi — the principle of law the decision rests on and that binds later courts, in one or two sentences ("" if the judgment lays down none, e.g. it turns only on facts).
obiter: obiter dicta — the court's remarks on law that were not needed for the decision (said by the way, a view on a point not before it), one line each; [] if there are none — never present the ratio as obiter, and leave it empty when unsure.
cited: the earlier judgments this court itself discussed, at most 8, the most important first: "case" as the judgment names it (the parties and the citation, in English, exactly as written — never make up or complete a citation), "how" one of followed, applied, distinguished, overruled, doubted, referred, and "point" in one line, what it was used for; [] if none is named.
dissent: a separate opinion — a judge who dissented or concurred for other reasons, who and its gist in one or two lines; "" if the judgment is unanimous or does not say.
proof: who bore the burden of proof and the standard the court applied (e.g. preponderance of probability, beyond reasonable doubt), only where the court discusses it; "" otherwise.
threshold: a preliminary point — limitation, jurisdiction, maintainability, locus standi, res judicata, bar of suit — raised and how the court decided it, in one or two lines; "" if none was raised.
interpret: the rules of interpretation the court applied to a provision (e.g. literal rule, purposive construction, ejusdem generis, beneficial construction, harmonious construction), one line each with the provision; [] if none.
lessons: at most 3 practical lessons for a lawyer drafting or arguing a case like this — what must be pleaded, proved or avoided — drawn only from what this court found decisive or missing; [] if none can be drawn. These are advice, so keep them modest and specific.
result: one line (e.g. appeal allowed, Rule made absolute, conviction upheld).
laws: the laws and sections the decision rests on, short (e.g. "CPC s. 11", "Specific Relief Act s. 42").
In "bn" keep the case names and citations in "cited" in English as written, and legal terms in English where Bangladeshi lawyers use them (ratio decidendi, obiter dicta, res judicata, locus standi).`;
export function judgmentPrompt(c, text, ed) {
  const body = text.replace(/\s+/g, ' ');
  return `${RULES}
{"bn": ${JUDG_SHAPE}, "en": ${JUDG_SHAPE}}
${JUDG_FIELDS}

Case: ${c.cite} — ${c.title}. Court: ${c.div === 'AD' ? 'Appellate Division' : 'High Court Division'}. Bench: ${c.bench.join(', ') || c.judge}. Key words: ${c.kw.join('; ')}.
${ed?.s || ed?.r ? `\nTHE LAW REPORT'S OWN SUMMARY (a guide; do not copy it): ${String(ed.s ?? '').slice(0, 3000)}\nITS KEY RATIO: ${String(ed.r ?? '').slice(0, 2000)}\n` : ''}
JUDGMENT (beginning): ${body.slice(0, 14000)}

JUDGMENT (end): ${body.length > 14000 ? body.slice(-5000) : ''}`;
}
export function lawPrompt(title, text) {
  return `${RULES}
{"bn": {"purpose": "", "applies": "", "key": [{"s": "", "t": ""}], "penalty": "", "authority": ""}, "en": {"purpose": "", "applies": "", "key": [{"s": "", "t": ""}], "penalty": "", "authority": ""}}
purpose: why the law was made, 1–2 sentences. applies: to whom or what it applies, one line. key: its main provisions, at most 8, each with its section number alone in "s" (the number as written in the law, e.g. "৩" or "12A" — not "ধারা ৩" or "section 12A") and one line in "t". penalty: the punishments or remedies it sets, short (empty if none). authority: the authority, court or procedure it sets up, short (empty if none).

LAW: ${title}

TEXT: ${text}`;
}

/** a summary is kept only when both languages have their main field, and the English one has no Bangla letters */
export function usable(kind, out) {
  const main = kind === 'scob' ? 'held' : 'purpose';
  return !!(out?.bn?.[main] && out?.en?.[main] && !/[ঀ-৿]/.test(JSON.stringify(out.en)));
}


/**
 * The precedents a summary names, kept only where the judgment's own text names them too (decisions.md 223): a
 * citation's numbers and report, or a party's distinctive name, must be found in it — an invented case is dropped.
 */
const COMMON = new Set(['state', 'versus', 'another', 'others', 'government', 'bangladesh', 'people', 'republic', 'secretary', 'ministry', 'limited', 'company', 'india', 'pakistan', 'union', 'commissioner', 'deputy', 'officer', 'chairman', 'appellant', 'respondent', 'petitioner']);
export function checkCited(sum, text) {
  const t = String(text ?? '').toLowerCase().replace(/\s+/g, ' ');
  if (t.length < 500 || !sum) return sum;
  const found = (c) => {
    const s = String(c?.case ?? '').toLowerCase();
    const cite = s.match(/\d{1,4}\s*\(?[a-z]{2,6}\)?\s*(?:\([a-z]{2,4}\)\s*)?\d{0,5}/g) ?? [];
    if (cite.some((x) => x.replace(/\s+/g, ' ').trim().length > 5 && t.includes(x.replace(/\s+/g, ' ').trim()))) return true;
    const names = (s.match(/[a-z]{5,}/g) ?? []).filter((x) => !COMMON.has(x));
    return names.some((x) => t.includes(x));
  };
  for (const lang of ['bn', 'en']) if (Array.isArray(sum[lang]?.cited)) sum[lang].cited = sum[lang].cited.filter(found);
  return sum;
}
