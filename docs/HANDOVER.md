# ProNotes — handover and continuation guide

This file is the starting point for anyone who picks up ProNotes: another AI agent (Claude, Codex, OpenCode, Gemini …),
a developer, or the owner on a new machine. It says **what exists, how the work is done, what is next and what to watch
out for**. Read it together with [`AGENTS.md`](../AGENTS.md) (the rules), [`ARCHITECTURE.md`](ARCHITECTURE.md) (how the
code fits together) and [`decisions.md`](decisions.md) (every product decision, numbered).

> **বাংলায় সংক্ষেপে:** ProNotes মাহবুবুর রহমানের বাংলা আইনি ড্রাফটিং অ্যাপ (PWA, iPad আগে)। কাজ চলে ধাপে ধাপে:
> প্রতিটা ধাপের সিদ্ধান্ত `docs/decisions.md`-তে নম্বরসহ লেখা থাকে, কোড একটা আলাদা branch-এ যায়, Pull Request হয়,
> মালিক merge করেন। অন্য কেউ (বা অন্য AI) কাজ ধরতে চাইলে এই ফাইল, `AGENTS.md`, `docs/ARCHITECTURE.md` আর
> `docs/decisions.md`-এর শেষের সারিগুলো পড়ে শুরু করবেন। নিচে "Next work" অংশে পরের কাজের তালিকা আছে।

Last updated: 2026-12-05 (decisions up to **181**).

---

## 1. The product in one paragraph

ProNotes is an offline-first Bangla legal-drafting web app for an advocate in Bangladesh (Civil, Property & Land law).
It runs in Safari on iPad (Home Screen app) first, and also on phones and computers. It has its own Bangla keyboard
engine (Bornona plus imported Avro/OpenBangla/Keyman layouts, Bijoy ANSI typing), a Word-like editor with a Word-style
ribbon, court-format `.docx` export, voice typing (built-in and Gemini), an AI assistant that hides names before sending,
title charts (chain of title), inheritance/hissa calculators, a law dictionary, a law-book browser, a case diary with
Supreme Court cause-list helpers, and backups to the device or the owner's own Google Drive. Everything the owner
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
  git am --abort 2>/dev/null; git checkout main && git pull && git checkout -B BRANCH && \
  if git am BRANCH.patch; then rm BRANCH.patch; npm install && npm test && git push -u origin BRANCH && \
  gh pr create --base main --head BRANCH --title "…" --body "…"; else git am --abort; echo "Patch did not apply"; fi; git status
  ```

  For a stacked step, replace `git checkout main && git pull` with `git checkout PREVIOUS-BRANCH`.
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
| Voice & AI | Web Speech + Gemini voice, Live voice, AI assistant (Claude copy-paste, Gemini/Claude/DeepSeek/Ollama keys) with name hiding | 8, 13, 39–41, 52, 57, 65, 77, 82, 86, 87 |
| Storage | IndexedDB drafts, trash (30 days), versions, folders, word bank, own fonts/layouts; backup file; Google Drive backups | 10–12, 43, 44, 71, 78, 93 |
| Mailings | Send to WhatsApp/SMS/e-mail/other apps/AI chats; contacts (lists, groups, many recipients) | 149, 150, 158, 161 |
| Apps (▦) | Title chart, inheritance & hissa, law dictionary, law book, case diary, lawyers' directory (admin), own web apps, Craft apps | 67–69, 75, 81, 91, 92, 96, 105, 107–111, 113–148 |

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

Older open items: the meaning of the SCBA star mark, one unified lawyers' directory, Sylhet/Narayanganj bar adapters,
the judge-court cause list.

Known unverified (⚠) as of decision 161: real iPad Safari print; real Word rendering of comments, bookmarks and
watermark (LibreOffice was used); iPad camera input; Safari zoom with the Print Layout fix (decision 160); WhatsApp
behaviour with many recipients on a real phone; footnotes printed from iPad Safari, footnotes together with line numbers in print, Bangla footnote numbers in Word; Apple Pencil drawing on a real iPad (pressure and palm rejection are tested with simulated pen events).

## 6. Verifying a change

```bash
npm ci
npm run typecheck && npm run lint
npx vitest run tests/unit          # ~620 tests, about a minute
npx playwright test --project=chromium   # ~300 tests, about 10 minutes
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
- **Browser `.docx`:** `Packer.toBuffer` needs Node; the browser path uses `Packer.toBlob` (or `toArrayBuffer` when the
  file is post-processed, e.g. the watermark).

## 8. Where to find things

- Rules for agents: [`AGENTS.md`](../AGENTS.md) (also loaded by `CLAUDE.md`).
- Code map and data flow: [`ARCHITECTURE.md`](ARCHITECTURE.md).
- Decisions (the product history): [`decisions.md`](decisions.md); older long reports in [`history/`](history/).
- Ribbon roadmap: [`ribbon-plan.md`](ribbon-plan.md).
- Deploy, GitHub, Drive, Gemini, apps, court worker, bars, title chart: the other files in `docs/`.
- Real-device checks: [`ipad-checklist.md`](ipad-checklist.md).
