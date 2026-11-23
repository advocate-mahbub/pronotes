# The cause-list reader (Cloudflare Worker) — decisions.md 127

The case diary can look for your Supreme Court cases in the day's cause lists. A web page cannot read
supremecourt.gov.bd directly, so a small free Cloudflare Worker (`worker/court`) reads the public lists and
hands them to the diary. Your case numbers never go to it: the diary downloads whole lists and matches on your
device. The Worker keeps nothing but the public lists, in its cache, for 15 minutes (a day for past dates).

## One-time setup (about 15 minutes)

1. Make a free Cloudflare account at dash.cloudflare.com (use your own e-mail).
2. **Account ID:** Cloudflare dashboard → Workers & Pages → the right side shows "Account ID". Copy it.
3. **API token:** My Profile → API Tokens → Create Token → template **"Edit Cloudflare Workers"** →
   Account Resources: your account → Zone Resources: All zones → Continue → Create. Copy the token (shown once).
4. GitHub → `advocate-mahbub/pronotes` → Settings → Secrets and variables → Actions → **New repository secret**:
   - `CLOUDFLARE_API_TOKEN` = the token
   - `CLOUDFLARE_ACCOUNT_ID` = the account ID
5. Actions → **Court worker** → Run workflow. When it is green, its log ends with the Worker's address,
   e.g. `https://pronotes-court.<your-name>.workers.dev`.
6. Check it: open `https://pronotes-court.<your-name>.workers.dev/sc/benches?div=2&date=2026-11-24` —
   you should see the day's benches as JSON.
7. GitHub → `advocate-mahbub/pronotes-apps` → Settings → Secrets and variables → Actions → **Variables** tab →
   New repository variable: `COURT_API` = that address (no slash at the end).
8. Copy `docs/apps-site/deploy-apps.yml` into pronotes-apps' `.github/workflows/deploy-apps.yml` again
   (it now passes `COURT_API` to the build), then Actions → Deploy apps site → Run workflow.

The token can only edit Workers; it cannot see anything else. Keep it only in GitHub Secrets.

## Free plan limits

100,000 requests a day. A full search of one day reads about 60 High Court benches and 2 Appellate Division
lists; the cache shares them among all users of the day.
