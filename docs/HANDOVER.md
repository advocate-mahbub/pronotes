# ProNotes — handover and continuation guide

This file is the starting point for anyone who picks up ProNotes: another AI agent (Claude, Codex, OpenCode, Gemini …),
a developer, or the owner on a new machine. It says **what exists, how the work is done, what is next and what to watch
out for**. Read it together with [`AGENTS.md`](../AGENTS.md) (the rules), [`ARCHITECTURE.md`](ARCHITECTURE.md) (how the
code fits together) and [`decisions.md`](decisions.md) (every product decision, numbered).

> **বাংলায় সংক্ষেপে:** ProNotes মাহবুবুর রহমানের বাংলা আইনি ড্রাফটিং অ্যাপ (PWA, iPad আগে)। কাজ চলে ধাপে ধাপে:
> প্রতিটা ধাপের সিদ্ধান্ত `docs/decisions.md`-তে নম্বরসহ লেখা থাকে, কোড একটা আলাদা branch-এ যায়, Pull Request হয়,
> মালিক merge করেন। অন্য কেউ (বা অন্য AI) কাজ ধরতে চাইলে এই ফাইল, `AGENTS.md`, `docs/ARCHITECTURE.md` আর
> `docs/decisions.md`-এর শেষের সারিগুলো পড়ে শুরু করবেন। নিচে "Next work" অংশে পরের কাজের তালিকা আছে।

Last updated: 2026-12-10 (decisions up to **218**).

---

## 1. The product in one paragraph

ProNotes is an offline-first Bangla legal-drafting web app for an advocate in Bangladesh (Civil, Property & Land law).
It runs in Safari on iPad (Home Screen app) first, and also on phones and computers. It has its own Bangla keyboard
engine (Bornona plus imported Avro/OpenBangla/Keyman layouts, Bijoy ANSI typing), a Word-like editor with a Word-style
ribbon, court-format `.docx` export, voice typing (built-in and Gemini), an AI assistant that hides names before sending,
title charts (chain of title), inheritance/hissa calculators, a law dictionary, a law-book browser (with the Supreme
Court Online Bulletin's reported cases in the same search), a case diary with Supreme Court cause-list helpers, a legal
news portal, a draft library (court drafts, contracts and forms; free preview, paid download — [`DRAFT-LIBRARY.md`](DRAFT-LIBRARY.md)), and backups to the device or the owner's own Google Drive. Everything the owner
writes stays on the device unless he sends it somewhere himself.

Live sites: `notes.mahbuburrahman.bd` (the app, GitHub Pages) and `apps.mahbuburrahman.bd` (auxiliary apps). See
[`DEPLOY.md`](DEPLOY.md).

## 2. How work is done (the owner's workflow)

- The owner gives a request in Bangla (often by voice). The agent shows a short plan for big work, then builds.
- **One step = one branch = one Pull Request.** Branch names follow the work (`ribbon-8`, `ribbon-9`, `pages-fix`,
  `contacts` …). Steps may be stacked (a branch based on an unmerged one); say so in the PR body.
- Agents that cannot push (e.g. a chat-based agent) deliver a `git format-patch` file, verified with `git am` on a clean
  checkout of the base branch, and one shell command the owner runs in a GitHub Codespace. The command template:

  ```bash
  cd /workspaces/pronotes
  git fetch origin
  git checkout -B BRANCH origin/main
  git am BRANCH.patch
  rm BRANCH.patch
  git push -f origin BRANCH
  gh pr create --fill --base main --head BRANCH
  gh pr merge BRANCH --merge
  ```

  The owner uploads the patch into the Codespace's `/workspaces/pronotes`; `rm` takes it away again once it is applied
  (patch files are never committed). If `git am` stops, run `git am --abort` and tell the agent. The owner works from a
  tablet or a computer: on a phone the Codespace is slow and its terminal cannot paste, so there is no phone route.
  For a stacked step, replace `origin/main` with the previous branch. `gh pr merge` publishes: CI and the Pages deploy
  run on main (the deploy waits for every test, so a failing e2e test blocks the app's deploy; the apps site and the
  Worker deploy on their own).
- Commit author: `Mahbubur Rahman <mahbub2bd@gmail.com>`. Agents add their own attribution lines as their platform
  requires.
- Every step ends with: a new numbered row in `docs/decisions.md`, tests (unit + Playwright), the i18n English strings,
  and a short report to the owner marking what was **verified (✓)** and what was **not (⚠)** — e.g. real iPad Safari.
- Never commit: `pw.local.config.ts` (a local Playwright config), `*.patch`, `*.zip`, `.env`, keys, tokens, client data.

## 3. Owner's standing preferences (apply everywhere)

- **Language of the UI:** Bangla first, English second (`src/i18n/en.ts`). Where a label translates a common English
  term, write the English word in Bangla letters (ইনসার্ট, ভিউ, প্যারাগ্রাফ, বোল্ড, বাটন, লিংক) — but **ask the owner
  before renaming existing labels**. Legal terms stay Bangla (তফসিল, আইনি অভিধান). English pages contain no Bangla letters.
- **Spelling:** `য়` is always the single code point U+09DF (also `ড়` U+09DC, `ঢ়` U+09DD). Write "হিস্যা". Bangladeshi
  Bangla (পানি, not জল).
- **Legal drafting rule:** a person who acquires property → "… দলিল মূলে খরিদ করেন"; a person who transfers → "… দলিল দ্বারা
  বিক্রয় করেন".
- **Communication:** blunt and practical; plan before big work; mark ✓ verified vs ⚠ unverified; no flattery.
- **Privacy is a feature:** client data stays on the device or in the owner's own Drive. Contacts never go to GitHub.
  Imports keep only name, company, numbers and e-mails — never a father's name, religion, address, photo or NID.
- Things the owner explicitly asked **not** to do: scrape ainjibi.bd; automate WhatsApp to evade its spam detection
  (decision 161 — use WhatsApp Business broadcast lists or the Business API instead).

## 4. Status: what is built

Grouped by area; the number is the decision row in `docs/decisions.md` where the details live.

| Area | Built | Decisions |
|---|---|---|
| Keyboard engine | Bornona, Avro/OpenBangla/Keyman import, Bijoy ANSI typing, iPhone/iPad-style on-screen keyboards (phone, split, floating), anna-ganda keypad, gestures | 29, 36, 51, 60–62, 70, 72–74, 76, 79, 83, 84, 88, 89, 97–102, 106, 112 |
| Editor | Tiptap 3; legal paragraph styles (১। numbered, party, title …), tables (16-point spec), find/replace, Word shortcuts, multilevel lists, borders/shading, pictures, links, comments, bookmarks, cross-references, footnotes, table of contents, table of authorities (finds BD law-report citations and statutes), drawing boxes (pen, highlighter, ruler, ink to shape), track changes, compare, Bangla spell check, read aloud, restrict editing | 18, 20, 22, 23, 27, 48, 64, 153, 154, 157, 159, 162–169 |
| Ribbon (Word order) | File, Home, Insert, Draw, Design, Layout, References, Mailings (send, envelope, mail merge), Review, View (navigation pane, focus, read mode), Help; contextual Table/Picture tabs | 151–159, 162–172, `ribbon-plan.md` |
| Page | Page setup (Legal/Folio/A4/custom), Print Layout with live page breaks, ruler, gridlines, zoom/pinch, line numbers, watermark, page colour/border | 24–26, 28, 66, 155, 156, 160 |
| Export | `.docx` (court format, Word comments/bookmarks), `.doc` (RTF), Bijoy `.docx`, `.txt`, `.md`, `.html`, `.png`, PDF via print | 17, 30–35, 49 |
| Voice & AI | Read Aloud and the chat windows in an online voice through the court Worker — Gemini TTS with the Worker's key, or Azure's Bangladeshi Nabanita/Pradeep when its secrets are set — device voice as fallback (213, 214); Web Speech + Gemini voice, Live voice, AI assistant (Claude copy-paste, Gemini/Claude/DeepSeek/Ollama keys) with name hiding | 8, 13, 39–41, 52, 57, 65, 77, 82, 86, 87 |
| Storage | IndexedDB drafts, trash (30 days), versions, folders, word bank, own fonts/layouts; backup file; Google Drive backups | 10–12, 43, 44, 71, 78, 93 |
| Mailings | Send to WhatsApp/SMS/e-mail/other apps/AI chats; contacts (lists, groups, many recipients) | 149, 150, 158, 161 |
| Apps (▦) | Title chart, inheritance & hissa, law dictionary, law book, case diary, lawyers' directory (admin), own web apps, Craft apps | 67–69, 75, 81, 91, 92, 96, 105, 107–111, 113–148 |
| Contacts & files | Contacts like a phone's (WhatsApp ✓/✗, my card, side panel); File → Open (Word, old Word, PDF, Illustrator, EPS, AutoCAD); header & footer; Bijoy for a whole draft; paste options | 173–179 |
| Typing | Live voice pauses when the app is left (also while still starting) and listens anew on return; Tab key like Word (at a line's start it sets the first-line indent so the ruler's marker stands over the text; default tab stops marked on the ruler) | 192, 202, 207 |
| Law book | 1,689 laws (bdlaws index, weekly update), branches/subjects, repeal chains, recent changes; a section search ("498, Penal Code") opens the section's own page through the Worker; PDF of a whole law; **References tab**: the Supreme Court Online Bulletin (SCOB, 2015–2025, 444 judgments); the bar's tabs: Laws, References, Laws + references, one search box; bdlaws down → archive.org's copy; PDF = bdlaws' own print page (act-print); advanced search in the box and a panel ("phrase", -not, OR, judge:, year:, div:, result:); search inside every law's text and a section's text on the page (Cloudflare D1, filled nightly by the Law text workflow); a folded AI summary under every law and judgment, Bangla and English (AI summaries workflow, D1); the owner's own references (DLR, MLR … from photos, scans or PDFs read by Gemini, checked by the owner, admin only, D1); the SCOB editors' own summary and key ratio under each judgment (from each volume's front table); the **Research Assistant** chat (round button, answers only from the laws' text, the judgments and published notes, with numbered sources; the owner saves/publishes answers as notes) | 119, 123, 125, 130, 131, 193, 194, 196, 199, 201–206, 208–210, 212 |
| Case diary | Cases, hearings, calendar, time limits, cause-list search (benches, tender no., Main/Annex/Bijoy 71 building and court no.), advocates' watch list (admin) with strict names and "my cases" by number, locked cloud backup; **ProNotesAI** chat on the diary and on ProNotes (owner only; the diary's table goes with each question, names hidden by default) | 126–148, 188, 193, 194, 199, 211 |
| Legal news (`/legal-news/`) | Bangladesh and international sources (RSS, sitemaps, gazette, land portal, Supreme Court and judiciary notices, new laws from the law book; blocked papers through Google News, Bing News when Google refuses), 8 a.m. e-mail digest with a test button, AI stories (Gemini, model fallback), owner's own sources, SMS/WhatsApp/Facebook inbox, R2 + archive.org archive, owner-only PDF; a list's headline+lede cut back to the headline; Bangladesh's TV channels and online papers through grouped Google News searches, each item under its own channel (216); a running line of the newest headlines with the owner's own pinned lines (217) | 180–183, 185–187, 189–191, 195, 197, 198, 200, 202, 204, 216, 217 |

## 5. Next work (in the owner's order)

Ribbon plan (see [`ribbon-plan.md`](ribbon-plan.md)):

1. **Review tab:** track changes, compare, read aloud, spell check, translate, restrict editing.
2. Rest of **View**; **Mailings** mail merge and envelope; **Help**.
3. Insert: text box, shapes, Arrange; picture drag-resize and text wrap; charts and SmartArt.
4. **Open .docx** files.
5. Handwriting input (Google's web handwriting service).
6. WordCraft: notify only on new versions.
7. **Columns and section breaks** — a separate project with a new page engine (owner's choice, decision 156).
8. The remaining label renames outside the ribbon (show the owner the list first).

Open items from the legal tools (December 2026):

- iPad: the edit menu (Cut/Copy/Paste) opens at the top of the screen instead of by the text (decision 207). Suspect
  the page's CSS `zoom`; check at 100% zoom on the owner's iPad before changing how the page is scaled.

- Law book plan, decision 205: step 2 (done in code, decision 206: D1 `pronotes-laws`, Law text workflow) needs the
  owner's one-time set-up in docs/COURT-WORKER.md (D1); step 3 (done in code, decision 208: AI summaries workflow; needs
  the GitHub secret GEMINI_API_KEY);
  SCOB full text and AI summaries (judgments and laws, folded under each title), step 4 own references (DLR/MLR
  copies the owner adds; owner-only storage), step 5 more court sources. Indian Kanoon stays a link for now.

- SCOB data quality: key words and bench are weak (444 judgments after joining pieces of one judgment, key words on few). Add the GitHub secret
  `GEMINI_API_KEY` (optional `GEMINI_MODEL`) and run **SCOB update** with "Read every volume again" for summaries.
- Check on the live Worker after each deploy: `/news/health` (Bing for the papers Google refuses, the "new laws"
  source), `/law/section?act=11&s=498` (bdlaws over http after the https 525), `/law/full?act=11`, the admin box's AI
  line (stories were 0 on 7 Dec).
- Optional set-up still waiting on the owner: R2 bucket + `ARCHIVE_BUCKET`, archive.org keys, `NEWS_INBOX_KEY` and the
  iPhone Shortcuts, Cloudflare Email Routing for mail sent to the domain.
- Ideas raised: an own-reference entry form, the Supreme Court's daily judgments list, PDF of an AI story, a tighter
  legal filter for news headlines.

Older open items: the meaning of the SCBA star mark, one unified lawyers' directory, Sylhet/Narayanganj bar adapters,
the judge-court cause list.

Known unverified (⚠) as of decision 161: real iPad Safari print; real Word rendering of comments, bookmarks and
watermark (LibreOffice was used); iPad camera input; Safari zoom with the Print Layout fix (decision 160); WhatsApp
behaviour with many recipients on a real phone; footnotes printed from iPad Safari, footnotes together with line numbers in print, Bangla footnote numbers in Word; Apple Pencil drawing on a real iPad (pressure and palm rejection are tested with simulated pen events).

## 6. Verifying a change

```bash
npm ci
npm run typecheck && npm run lint
npx vitest run tests/unit          # ~750 tests, about a minute
npx playwright test --project=chromium   # ~340 tests, over 10 minutes
npm run build
```

- Run the full Playwright suite once per step, in the background, and never two runs at once (they share a port).
- A local machine without Playwright's bundled Chromium can point at an installed Chrome with a private
  `pw.local.config.ts` (never committed):
  `export default { ...base, projects: [{ name: 'chromium', use: { ...base.projects[0].use, launchOptions: { executablePath: '/usr/bin/google-chrome' } } }] }`.
- The unit test `tests/unit/i18n.test.ts` fails when a Bangla UI string has no English entry; it writes the missing
  keys to `i18n-missing.json` (delete that file afterwards).
- `tests/unit/nukta-canonical.test.ts` fails when a source file contains decomposed য়/ড়/ঢ় (some test files keep them
  on purpose — see the test's own list).
- To look at the UI, write a throw-away `tests/e2e/zz-shot.spec.ts` that takes `page.screenshot`, run it, delete it.

## 7. Pitfalls learned the hard way

- **Bangla through shells:** heredocs and some editors decompose `য়` into `য` + `়`. After writing Bangla with a
  script or tool, normalise only `য়→য়`, `ড়→ড়`, `ঢ়→ঢ়` in the changed files —
  never NFC, and never in `src/bornona-engine/normalize.ts` or the test files that keep decomposed text on purpose.
- **`open(p, 'w')` before reading** empties a file in Python; read first, then write.
- **Fixed elements inside the ribbon:** the ribbon uses `backdrop-filter`, which makes it the containing block of any
  `position: fixed` child. Popovers, sheets, cards and the send queue are portalled to `<body>` (`createPortal`).
- **Tiptap `focus()` runs a frame later.** In Playwright, after a popover's OK button runs `chain().focus()…`, wait for
  `expect(editor).toBeFocused()` before pressing keys, or keys are lost / applied to the old selection.
- **Typing English in tests:** the editor types Bangla by default; press `Control+Space` (and check
  `lang-toggle[data-lang=en]`) before `keyboard.type('…')`.
- **Print Layout geometry (decision 160):** `.page-body`'s padding *is* the page margin, so its left edge is the paper
  edge. Spacer widgets are drawn in unzoomed px inside the zoomed page. `tests/e2e/page-gaps.spec.ts` audits every gap.
- **Hooks above early returns:** components such as `Workspace` return early when there is no editor; keep every hook
  above that return.
- **Commands mutate `tr`:** in Tiptap commands, change the shared `tr` and return `true`; `dispatch` is only a flag.
- **Writing `\uXXXX` through the shell:** this session's command display turns `\u09af` into the letter itself, and
  `tools/nkfile` then joins য+় into য়, so a regex meant to match the split form stops matching. Write such escapes
  from Python with `chr(92)`, then check with `od -c`.
- **Class matchers:** `toHaveClass(/live/)` also matches `live-strip`; match the class word itself
  (`/(^| )live( |$)/`). That mistake let a Live test run on while Live was still starting and fail only on slow CI.
- **The apps site's service worker** fetches files too, so `page.route` may miss them: route with `context.route`.
- **A JSON file imported into a page is in the bundle**, not at an address of its own; copy it in
  `tools/build-apps.mjs` when something else (the Worker) must read it.
- **From the Worker:** give every outside fetch a time limit (`AbortSignal.timeout`); a site that never answers
  otherwise holds the Worker and the page (decision 204). bdlaws' https fails Cloudflare's handshake (525) — ask
  http://, then archive.org's copy (`bdlaws()` in law-section.js);
  Google News answers 503 — Bing News' RSS of the same search stands in. Several papers answer 403.
- **Browser `.docx`:** `Packer.toBuffer` needs Node; the browser path uses `Packer.toBlob` (or `toArrayBuffer` when the
  file is post-processed, e.g. the watermark).

## 8. Where to find things

- Rules for agents: [`AGENTS.md`](../AGENTS.md) (also loaded by `CLAUDE.md`).
- Code map and data flow: [`ARCHITECTURE.md`](ARCHITECTURE.md).
- Decisions (the product history): [`decisions.md`](decisions.md); older long reports in [`history/`](history/).
- Ribbon roadmap: [`ribbon-plan.md`](ribbon-plan.md).
- Deploy, GitHub, Drive, Gemini, apps, court worker, bars, title chart: the other files in `docs/`.
- Real-device checks: [`ipad-checklist.md`](ipad-checklist.md).
