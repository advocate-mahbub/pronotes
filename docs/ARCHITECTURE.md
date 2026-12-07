# ProNotes — architecture

How the code fits together. For rules see [`AGENTS.md`](../AGENTS.md); for status and next work see
[`HANDOVER.md`](HANDOVER.md); for why things are the way they are see [`decisions.md`](decisions.md).

Last updated: 2026-12-04 (decision 161).

## 1. Deliverables in this repository

| Folder | What it is | Built / deployed by |
|---|---|---|
| `src/` | The main app (React 19 + TypeScript + Vite + Tiptap 3, a PWA) | `npm run build` → `dist/`; `.github/workflows/deploy.yml` → GitHub Pages |
| `apps-site/` | Auxiliary apps under `apps.mahbuburrahman.bd` (inheritance, hissa, law book with the SCOB references — `laws/refs.ts`, `laws/refs-view.ts`, `laws/scob-data.json` made by `tools/build-scob.mjs` and the SCOB update workflow, 196, 203 — case diary, legal news, layout generator, Craft apps runner) | `npm run build:apps`; see `docs/APPS.md`, `docs/CRAFT-APPS.md` |
| `worker/court/` | A Cloudflare Worker that reads the Supreme Court's public cause lists for the case diary, and keeps the admin-only lawyers' directory in the owner's KV; `news/` is the legal news portal's reader (decisions 180–182: every 15 min; the 8 a.m. digest; hourly AI stories via Gemini; international sources and GDELT by country, 185; papers that refuse the Worker through Google News, then Bing News, 195/202; land, judiciary and new-law sources, 198); `law-section.js` finds a law's section and a whole law on bdlaws for the law book (193, 199, 202); `watch.js` also keeps the owner's own case numbers (199) | `.github/workflows/court-worker.yml`; see `docs/COURT-WORKER.md`, `docs/BARS.md` |
| `mobile/` | Android packaging (Capacitor) of the calculators | `.github/workflows/android.yml`; `mobile/README.md` |
| `tools/` | Build and maintenance scripts (golden tests, icons, law index, Craft updates …) | run by hand or by workflows |
| `reference/` | Bornona pad v8: the behaviour reference. Read-only. | — |
| `tests/` | `unit/` (Vitest), `e2e/` (Playwright), `golden/` (v8 behaviour), `fixtures/` | `npm test`, `npx playwright test` |

## 2. The main app: layers

```
main.tsx
 └─ app/App.tsx            top level: documents, settings, backups, Drive, fonts, layouts, toasts, which workspace
     ├─ app/Sidebar.tsx     document list, folders, trash, search
     ├─ app/Workspace.tsx   one document: Ribbon + page + keyboard + voice + panels
     │    ├─ app/Ribbon.tsx         Word-style tabs (File … View, contextual Table/Picture); group()/btn() helpers
     │    ├─ app/FileTab.tsx        File backstage (new, open, info, save as, export, print, options)
     │    ├─ app/SendBar.tsx        Mailings: recipients, WhatsApp/SMS/e-mail/apps/AI, the "one by one" queue, the contacts panel, my card
     │    ├─ app/ReviewTools.tsx, ViewTools.tsx, MailTools.tsx, HelpTools.tsx   Review, View, Mailings, Help (decisions 166–172)
     │    ├─ app/OnScreenKeyboard.tsx, FloatingKeyboard.tsx, SuggestionBar.tsx, MicKey.tsx, LiveVoice.tsx
     │    └─ editor/ (Tiptap)       the document itself
     ├─ app/ChartWorkspace.tsx  title charts (src/chart)
     ├─ app/LawDictionary.tsx   law dictionary (IndexedDB stores dictionary*)
     ├─ craft/CraftWorkspace.tsx  ▦ apps: Craft apps, own web apps, case diary bridge
     └─ app/Settings.tsx        settings in tabs (keyboard, voice & AI, fonts & Bijoy, words, app)
```

Supporting modules (no React, testable on their own):

| Module | Job |
|---|---|
| `bornona-engine/` | keyboard layouts, vowel forming, reph, `.avrolayout`/OpenBangla/Keyman import, য়/ড়/ঢ় normalisation (`normalize.ts` contains decomposed forms on purpose) |
| `bijoy/` | Unicode ⇄ Bijoy (SutonnyMJ) conversion, ANSI runs |
| `suggest/` | word bank, suggestions, learning |
| `voice/`, `ai/` | voice typing rules (v8 golden), Gemini/Live voice, AI providers, prompts, name hiding (`anonymize.ts`) |
| `docx-export/` | court-format `.docx` (page, styles, numbering, design, comments, bookmarks) |
| `export/` | RTF `.doc`, `.txt`, `.md`, `.html`, `.png`, table model, file delivery |
| `editor/header-footer.ts` | header/footer model (PageSetup.hf), fields, ready designs, drawing on the paper, print margin boxes (decisions 175); `app/HeaderFooterPanel.tsx` edits them. `editor/ansi-typing.ts` `ansiGuard` keeps an ANSI draft in Bijoy (176) |
| `import/` | File → Open (decisions 174): `.docx`, `.doc` (Compound File reader), `.odt`, `.rtf`, `.md`, `.html` → drafts; PDF via pdf.js (loaded on demand); EPS previews (utif2); DXF → SVG. `app/FileViewer.tsx` shows PDFs and pictures |
| `storage/` | IndexedDB (`db.ts`), backup file (`backup.ts`), Google Drive (`gdrive.ts`), downloads |
| `i18n/` | the Bangla text is the key; `en.ts` holds English; `useT()` gives `t(key, vars)` and `lang` |
| `chart/`, `inheritance/`, `hissa/` | title chart engine; inheritance and hissa calculators |
| `fonts/`, `templates/`, `convert/`, `craft/` | own fonts, document templates, Converter, Craft apps |

## 3. The editor (`src/editor/`)

`createEditor.ts → editorExtensions()` builds the extension list. Order matters (Bornona input last):

StarterKit · Heading · lists (Bullet/Ordered/Task, `list-styles.ts`, `multilevel.ts`) · Highlight · TextStyleKit ·
TextAlign · Sub/Superscript · TableKit + `table-touch.ts` + `table-tools.ts` · `legal-format.ts` (paragraph styles
`numbered`, `party`, `title` …) · `formatting.ts` (paragraph and character formats in Word units, page breaks) ·
`interim.ts` (grey voice text) · `find-replace.ts` · `sort-lines.ts` · `picture.ts` · `comments.ts` (a mark holding the
whole comment) · `bookmarks.ts` (Bookmark mark + Xref atom node, labels updated in `appendTransaction`) · `multilevel.ts` ·
`selection-mark.ts` · `pagination.ts` (Print Layout) · `line-numbers.ts` · `selection-keys.ts` ·
`bornona-extension.ts` (keyboard engine on `beforeinput`/`keydown`).

Conventions:

- Commands mutate the shared `tr` and return `true`; never mutate the DOM directly.
- Anything stored in the document is a node, mark or attribute, so it survives HTML copy/paste, backups and Drive.
  It must also be handled by every exporter (`docx-export/index.ts`, `export/rtf.ts`, `export/text.ts`).
- **Pagination** (`pagination.ts`): after each change it measures blocks and lines and inserts widget spacers (gap
  between sheets, footer, next top margin) — the document is never changed. Measurement ignores existing spacers;
  `liveZoom()` reads the page's real zoom. Re-measures on doc change, layout change (`relayout()`), resize, font load,
  late image load and body resize. Audited by `tests/e2e/page-gaps.spec.ts`.

## 4. Data and persistence

| Where | Key / store | What | In backups? |
|---|---|---|---|
| IndexedDB `pronotes` (v5) | `docs` | documents (content JSON, text, kind, page, folder, trash) | yes |
| | `versions` | automatic snapshots of documents | no (size) |
| | `meta` | word bank, layouts, folders, corrections, contacts (`contacts`), … | yes, except contacts unless "কন্টাক্টও রাখুন" |
| | `fonts` | own font files | only with "ফন্টও রাখুন" (device file) |
| | `dictionary*`, `wordList` | law dictionary, learner word lists | own entries yes; imported Oxford only when asked |
| localStorage | `pronotes.*` (via `app/prefs.ts` `load`/`save`) | settings | yes |
| | `pronotes.device.*` | this device's own settings (name, folds, backup flags …) | **no** (`LOCAL_ONLY`) |
| | `pn-*` (no prefix) | things that must never travel: diary admin key, send queue, small UI states | **no** |

Rules: a new persisted field needs backward compatibility in `storage/backup.ts` (old backups still restore) and a
test in `tests/unit/storage.test.ts` or the feature's own test. A new IndexedDB store needs a version bump with an
`upgrade` step and the `blocked`/`blocking` handling already in `db.ts` (decision 93).

## 5. Interface conventions

- Ribbon: `group(label, children, testid)` and `btn(label, title, active, run, testid)` in `Ribbon.tsx`. A drop-down is
  `Popover` from `app/ui.tsx` (portalled to `<body>`). Tools that do not fit go under "⋯" (`NARROW_RIBBON`).
- Every interactive element has a `data-testid`; Playwright tests use them.
- Touch targets ≥ 44 px on iPad; no hover-only actions.
- Strings: write `t('বাংলা লেখা')`; add the English to `src/i18n/en.ts` (the unit test lists missing ones). Variables
  as `{n}`. Numbers shown to the user go through `num(n, lang)` so Bangla shows Bangla digits.
- Toast messages: `say(message, vars)` from the workspace or app.

## 6. Tests

- `tests/unit/*.test.ts` — Vitest; `// @vitest-environment happy-dom` where a DOM is needed; `fake-indexeddb` for storage.
- `tests/e2e/*.spec.ts` — Playwright on the built app (`playwright.config.ts` builds and serves it). Helpers:
  `tests/e2e/file-tab.ts` (`openFile`, `toggleSettings`, `newDocument`), `tests/e2e/home-tab.ts`.
- `tests/golden/` — recorded v8 keyboard/voice behaviour (`npm run golden`). Do not regenerate to make tests pass.
- Test data is always made up (names, numbers, cases).
