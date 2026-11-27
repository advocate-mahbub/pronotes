/**
 * The case diary's admin key, kept in ProNotes too (decisions.md 148). ProNotes opens the diary in a new tab; on an
 * iPad that tab (from the Home Screen app) does not share Safari's storage, so a key given in Safari is not there and
 * the diary's Advocates tab does not show. With the key here, ProNotes hands it to the diary when it opens it, in
 * the address's # part (which the browser never sends to a server); the diary keeps it and takes it out of the
 * address at once. The key stays on this device: not in the settings backup (no `pronotes.` prefix), not on Drive,
 * not on GitHub.
 */
const KEY = 'pn-diary-admin-key';
export const diaryKey = (): string => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const setDiaryKey = (k: string): void => { try { if (k.trim()) localStorage.setItem(KEY, k.trim()); else localStorage.removeItem(KEY); } catch { /* storage off */ } };
/** the diary's address from ProNotes: the key, if kept, in the # part */
export const diaryUrl = (origin: string, lang: string): string => {
  const k = diaryKey();
  return `${origin}/diary/?lang=${lang}` + (k ? '#wk=' + encodeURIComponent(k) : '');
};
