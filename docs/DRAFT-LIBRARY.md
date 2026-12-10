# ProNotes Draft Library (decisions.md 218)

`apps.mahbuburrahman.bd/drafts/` — court drafts, contracts, deeds, notices and official forms for Bangladesh (and
Bangladesh-centred international business), in Bangla and English. Free preview, paid download. Files live in the
owner's private Cloudflare R2 bucket; the catalogue in the owner's D1 database. Nothing of the library is in the repository.

## 1. Audit of the research workbook (Legal_Drafting_Platform_Competitor_Research.xlsx, all five tabs)

**What the workbook is.** 16 competitors (Bangladesh 7, India 5, Pakistan 3, Nepal 1), 37 feature rows in five layers
(Core, Workflow, Research, Operations, Trust & Safety, Localization, Growth), a research guide, 7 sources and a
read-me. Its own rules are sound: counts are the sites' claims, leads are unverified, foreign formats are not usable in
Bangladesh as they are, and competitors' content is not to be copied.

**Checked again in December 2026** (✓ seen on the page, ⚠ not confirmed):

| Site | What was found | Status |
| --- | --- | --- |
| legaldraftingbd.com | Form-based AI drafts; blurred preview until paid; Word/PDF; per-draft prices; সাধু/চলিত choice | ✓ live (the workbook had it as an unverified lead) |
| mamlaq.com | Calculators, a case diary and forms in Bangla; a free first month | ✓ live (workbook: lead) |
| legalai.bd | Could not be opened | ⚠ |
| LegalCops (India) | Court → subject → state navigation; Free / free-with-login / Pro; official / court / sample / general kinds; disclaimer | ✓ |
| LexForm (Pakistan) | The header says 627 templates, the page's own summary 140; 34 categories; preview, download, fill online; free | ✓ (counts disagree — the workbook's 627 is the site's claim) |
| Digital Munshi (Pakistan) | Auto-fill from case data, English/Urdu, review before filing, PDF/print/WhatsApp, about PKR 800 a month | ✓ |

**Gaps in the workbook.** No pricing model beyond "Bangladesh payment methods"; no storage, upload or bulk-publishing
plan (needed: the owner has several terabytes); no security model for the files themselves (who can download, how a
leak is limited); no plan for personal data hidden inside sample drafts; no domain/SEO decision; Haq's and LexForm's
numbers are taken as given.

**What no Bangladeshi site has (the opening):** a court-wise catalogue (Supreme Court divisions, district civil,
magistrate & sessions, tribunals, land offices, registry, RJSC) with each draft's law and section, version and review
date, bilingual, with official forms and contracts in one place — the LegalCops/LexForm pattern done for Bangladesh.

## 2. What v1 has (the workbook's "প্রথম সংস্করণ" rows)

| Workbook row | In v1 |
| --- | --- |
| Template Library, metadata | title (bn/en), jurisdiction, court, area, kind, language, formats, version, effective date, reviewer, review date, updated |
| Hierarchical Categories | court tiles and area chips with counts; kinds (official form, court format, sample, contract, notice, deed) |
| Search & Filters | full-text search over titles, summary, acts, tags and the draft's text (Bangla and English, trigram); kind, language, jurisdiction, free/paid, sort |
| Preview | the first part of the text on a paper page, watermarked, not selectable; the Worker never sends more than 1,400 characters |
| DOCX / PDF | the owner's own files, as uploaded (no conversion on the server) |
| Account & dashboard | sign-in by an e-mail link (no password), bought drafts and plans, payment status |
| Admin CMS | upload, publish/unpublish/archive, edit metadata, payment checks, prices and payment details, audit log |
| Versioning | every upload of an existing draft is a new version with its note and date; the history is shown |
| Legal source linking | each act/section links to the law book's search |
| Disclaimer & checklist | on every page; each draft's own filing checklist |
| Payments & entitlements | free / per-draft / monthly / yearly; manual bKash, Nagad, Rocket or bank transfer with the transaction ID, checked by the owner |
| Privacy & security, access control, audit | below (§4) |
| Bangla/English UI, typography | both languages; Unicode; Kalpurush for the preview |

**Phase 2** (next, in this order): form-based drafting with fields (the `fields` list is already read from each draft's
`[...]` placeholders), matter profiles from the case diary filling those fields (the Digital Munshi pattern, kept on
the device), a payment gateway (SSLCommerz or bKash PGW: needs a merchant account and a trade licence), public SEO
pages per draft, reviewer accounts. **Phase 3:** the AI draft assistant grounded on the library and the law book,
limitation and court-fee calculators, a draft review checker.

## 3. Uploading

* **A few files:** sign in on this device with the admin key (the same `pn-watch-key` as the case diary) → **Owner's
  desk** → Upload. Choose the Word file (and its PDF) together; the text for the preview is read from the Word file
  on the device. Everything goes in as a draft; publish it from the list after reading it.
* **Many files:** on a computer (never in a Codespace for client files):

  ```
  COURT_API=https://pronotes-court.advocate-mahbub-dhaka.workers.dev ADMIN_KEY=… node tools/drafts-bulk.mjs D:\drafts\civil manifest.csv
  ```

  The manifest's columns: `files,title_bn,title_en,summary,court,area,kind,lang,jur,acts,tags,price_bdt,price_usd,reviewer,checklist,slug`
  (`|` between several files, acts, tags or checklist lines; the ids are in `apps-site/drafts/taxonomy.ts`). Without a
  manifest every file becomes one draft named after itself. `--dry` shows what would be sent. A second run skips what
  went in (`.drafts-done` in the folder). Put the key in the command line only — never in a file in the repository.
* **Before publishing:** a draft whose text holds a phone number, an NID-like number or an e-mail address is marked ⚠
  and cannot be published until the owner has looked and pressed "Checked, clear". Sample drafts must hold
  placeholders (`[বাদীর নাম]`), never a real client's details.

## 4. Security

* Files: a private R2 bucket (no public URL); a file is streamed only by the Worker, only to a signed-in buyer with a
  grant (or for a free draft), as an attachment with `nosniff`, `no-store` and a sandbox CSP; 40 downloads a day per
  account; every download is in the audit log.
* Upload checks: by the file's own bytes (not its name); Word files with macros are refused; 40 MB at most a file;
  stored under its SHA-256.
* Accounts: no passwords. A sign-in link lives 15 minutes and works once; sessions last 30 days; only SHA-256 hashes
  of tokens are stored; at most 3 links per address per 10 minutes and 12 per network per hour.
* Owner actions need `ADMIN_KEY`; each is logged with its network hash (never the IP itself).
* Buyers' data: e-mail address only, and their payments' transaction IDs. No names, phones or NIDs are asked for.
* The free Gemini tier is not used here at all.

## 5. Cost (⚠ check Cloudflare's current prices)

R2: 10 GB stored free, then about $0.015 per GB a month (about $15 per TB a month); no charge for downloads. D1:
5 GB free. Workers: the free plan's 100,000 requests a day are far above the library's needs at first.

## 6. Domain

Starting at `/drafts/` is fine. A sign-in session, the link in the e-mail and the search-engine address all belong to
the address the library runs at, so a move later means: redirects from `/drafts/…` to the new domain (one Cloudflare
rule), buyers signing in once again, and a few weeks for search engines to move their entries. Nothing is lost. A
separate domain from the start is better for the brand and search (`<draft>.yourdomain` pages build their own rank);
when it is chosen, set it in Cloudflare, add it to the Worker's CORS list and the Resend sender, and the page moves as it is.

## 7. One-time set-up (owner)

1. Cloudflare → **R2 → Create bucket** `pronotes-drafts` (location automatic; keep **Public access off**).
2. Cloudflare → **D1 → Create** `pronotes-drafts`; copy its Database ID.
3. GitHub → pronotes → Settings → Secrets and variables → Actions → **Variables**: `DRAFTS_D1_ID` = the id,
   `DRAFTS_BUCKET` = `pronotes-drafts`.
4. The Cloudflare API token (`CLOUDFLARE_API_TOKEN`) needs **Workers R2 Storage · Edit** besides D1 · Edit.
5. Actions → **Court worker → Run workflow**, then **Deploy**. The tables are made on the first request.
6. Sign-in mails use the existing `RESEND_API_KEY` and `MAIL_FROM` (Resend's domain is already verified).
7. On the Owner's desk → Prices & payment details: the bKash/Nagad number(s) and the plan prices.
