/** The AI summaries' prompts and their check (decisions.md 208; used by tools/build-summaries.mjs). */
// ── the prompts: our own words, nothing copied, JSON back ─────────────────────────────────────────────────────
const RULES = `Write for Bangladeshi lawyers, in your own words: never copy sentences from the text. Be exact: only what the text says; if something is not in it, leave that field empty. Keep legal terms in English where Bangladeshi lawyers use them (writ, Rule, appeal, revision, section, decree). The Bangla must be standard Bangladeshi Bangla. Answer JSON only, in this shape, the same fields once in Bangla ("bn") and once in plain English ("en").`;
export function judgmentPrompt(c, text) {
  const body = text.replace(/\s+/g, ' ');
  return `${RULES}
{"bn": {"facts": "", "issues": [""], "held": "", "result": "", "laws": [""]}, "en": {"facts": "", "issues": [""], "held": "", "result": "", "laws": [""]}}
facts: what the case was about — the parties' dispute and the cause of action, in 2–3 sentences. issues: the questions the court decided, one line each (at most 4). held: what the court decided and its main reason, in 2–3 sentences. result: one line (e.g. appeal allowed, Rule made absolute, conviction upheld). laws: the laws and sections the decision rests on, short (e.g. "CPC s. 11", "Specific Relief Act s. 42").

Case: ${c.cite} — ${c.title}. Court: ${c.div === 'AD' ? 'Appellate Division' : 'High Court Division'}. Bench: ${c.bench.join(', ') || c.judge}. Key words: ${c.kw.join('; ')}.

JUDGMENT (beginning): ${body.slice(0, 14000)}

JUDGMENT (end): ${body.length > 14000 ? body.slice(-5000) : ''}`;
}
export function lawPrompt(title, text) {
  return `${RULES}
{"bn": {"purpose": "", "applies": "", "key": [{"s": "", "t": ""}], "penalty": "", "authority": ""}, "en": {"purpose": "", "applies": "", "key": [{"s": "", "t": ""}], "penalty": "", "authority": ""}}
purpose: why the law was made, 1–2 sentences. applies: to whom or what it applies, one line. key: its main provisions, at most 8, each with its section number in "s" (as written in the law) and one line in "t". penalty: the punishments or remedies it sets, short (empty if none). authority: the authority, court or procedure it sets up, short (empty if none).

LAW: ${title}

TEXT: ${text}`;
}

/** a summary is kept only when both languages have their main field, and the English one has no Bangla letters */
export function usable(kind, out) {
  const main = kind === 'scob' ? 'held' : 'purpose';
  return !!(out?.bn?.[main] && out?.en?.[main] && !/[ঀ-৿]/.test(JSON.stringify(out.en)));
}

