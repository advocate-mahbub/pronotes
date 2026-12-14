// types for tools/scob-text.mjs, used by the law book too (apps-site/laws/ref-parse.ts, decisions.md 233)
export function tidyJudgment(raw: string): string;
export function textsOf(pdfText: string, vol: { v: number; year: number; url: string }): Record<string, string>;
export function wholeText(all: unknown[], i: number): string;
