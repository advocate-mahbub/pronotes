/**
 * The owner's Cloudflare D1 database through Cloudflare's API, for the nightly tools (decisions.md 206, 208).
 * Needs CLOUDFLARE_API_TOKEN (with D1 edit), CLOUDFLARE_ACCOUNT_ID and LAWS_D1_ID.
 * Counts the rows written and the database's size, so a run can stop inside the free plan.
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function d1Client(env = process.env, get = fetch) {
  const { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT, LAWS_D1_ID: DB } = env;
  if (!TOKEN || !ACCOUNT || !DB) return null;
  const st = { written: 0, sizeMb: 0 };
  /** one statement; its rows */
  async function q(sql, params = []) {
    for (let i = 0; ; i++) {
      const r = await get(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/d1/database/${DB}/query`, {
        method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ sql, params }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.success) {
        const res = j.result?.[0] ?? {};
        st.written += res.meta?.rows_written ?? 0;
        if (res.meta?.size_after) st.sizeMb = res.meta.size_after / 1048576;
        return res.results ?? [];
      }
      if (i < 2 && r.status >= 500) { await sleep(3000); continue; }
      throw new Error(`D1 ${r.status}: ${JSON.stringify(j.errors ?? j).slice(0, 300)}`);
    }
  }
  return { q, st };
}
