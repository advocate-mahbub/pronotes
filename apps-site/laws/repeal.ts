/**
 * Which law is in force now in place of a repealed one (decisions.md 130). bdlaws names the law that repealed it;
 * that law may itself have been repealed since (a chain: Act → Ordinance → Act), or may not be in the index at all
 * (a lapsed ordinance). So: follow the chain to the law that is in force; where the chain breaks, a `now` written
 * by hand in laws-repeal.json names the law in force — checked against the later law's own repeal section.
 */
export interface Repeal { by?: number; note?: string; now?: number }
export interface LawRef { id: number; r: boolean }
export function nowInForce<T extends LawRef>(id: number, repeal: Record<string, Repeal>, byId: Map<number, T>): T | undefined {
  const seen = new Set<number>([id]);
  let cur = repeal[String(id)];
  for (let i = 0; cur && i < 12; i++) {
    const next = cur.now ?? cur.by;
    if (next == null || seen.has(next)) return undefined;
    seen.add(next);
    const law = byId.get(next);
    if (!law) return undefined;
    if (!law.r) return law;
    cur = repeal[String(next)];
  }
  return undefined;
}
