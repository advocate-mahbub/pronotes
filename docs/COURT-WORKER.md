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

## The advocates' watch list (decisions.md 135) — admin only

The diary's **Advocates** tab keeps a list of advocates (who agreed to it) and, every evening once the next working
day's Supreme Court lists are out, finds their cases on every bench's list. The list, their phones and e-mails and
the finds are kept only in your Cloudflare account (a KV store), behind an admin key. Nothing of it is on GitHub.

One-time setup (about 10 minutes):

1. Cloudflare dashboard → Storage & Databases → **KV** → Create a namespace, name `pronotes-watch`. Copy its **ID**
   (a long hex string; it is not a secret).
2. GitHub → `advocate-mahbub/pronotes` → Settings → Secrets and variables → Actions → **Variables** tab →
   New repository variable: `WATCH_KV_ID` = that ID.
3. Actions → **Court worker** → Run workflow (it now binds the KV store as `WATCH`).
4. Cloudflare dashboard → Workers & Pages → `pronotes-court` → Settings → **Variables and Secrets** → Add →
   type **Secret**, name `ADMIN_KEY`, value: a long random password of your own (20+ characters). Save.
   Keep it in your password manager; never put it in GitHub or in a chat.
5. Open `https://apps.mahbuburrahman.bd/diary/?view=lawyers`, enter the key. The **Advocates** tab now shows on
   that device. Tap **Turn on notifications** (on iPhone/iPad: first Share → Add to Home Screen, open it from there).

The check runs every 10 minutes from 16:00 to 00:50 Bangladesh time and reads 12 benches per run, so a full day
(about 60–70 lists) is read in about an hour after the lists come out. **Search now** reads it at once.
On the free plan a run has very little CPU time; if the Worker's log shows "exceeded CPU", lower `BATCH` in
`worker/court/src/watch.js`.

## The bar directory (decisions.md 136) — admin only

The same scheduled runs make a copy of the Dhaka Bar Association's public member pages in the KV store: member ID,
name in Bangla and English, phone and status — nothing else (the pages also show father's name, religion, addresses
and more; those are not read). About 34,700 members: the list pages take about half a day of runs; the members'
own pages (practising members only, about 31,000; 40 a run, whenever no cause list is being read) take a few days.
Then the copy is brought up to date weekly, and a member's page is read again after 90 days.
In the diary's Advocates tab, open the folder, tap **Bring to this device**, then search by member ID, name or phone.
Nothing more to set up: it uses the same KV store and admin key. Other bars are added as `worker/court/src/bars/*.js`.

## More bars, and e-mail to the agreed advocates (decisions.md 140, 141)

The directory now also copies the Supreme Court Bar, Chittagong, Rajshahi and Gazipur lists (see docs/BARS.md), one
bar at a time by the same scheduled runs. A bar whose site fails shows the reason in its folder and is tried again an
hour later. Bars without a readable site: make a folder in the diary and fill it from a CSV file.

E-mail (Resend):
1. Cloudflare → Workers & Pages → `pronotes-court` → Settings → Variables and Secrets → Add → **Secret**
   `RESEND_API_KEY` = the key from resend.com (never in GitHub or a chat).
2. Add → **Text** `MAIL_FROM` = the sender, on the domain verified at Resend, e.g. `ProNotes <notify@mahbuburrahman.bd>`.
   Optional `MAIL_REPLY_TO` = where replies go (your own address).
3. In the diary, open an advocate (Edit) and tick "Agreed". Once that evening's lists are read, each agreed advocate
   with an e-mail and cases gets one e-mail (20 a run; Resend's free plan sends 100 a day). "Send by e-mail" on an
   advocate's row sends at once.

SMS: the place is kept (`sendSms` in `worker/court/src/mail.js`, secrets `SMS_URL`, `SMS_KEY`); once a gateway is
chosen its call is written there and the SMS button turns on.

## The legal news portal (decisions.md 180)

The Worker reads the news sources (`worker/court/src/news/sources.js`) every 15 minutes, on a trigger of its own
(`7-59/15 * * * *` in wrangler.toml), and keeps the legal headlines in the same KV namespace (`news:items`,
`news:state`). Nothing else to set up: it starts with the next deploy. The apps site's `/legal-news/` page reads
`/news/feed`; each item's shareable page is `/news/n/<id>` on the Worker's address.

- **Is every source working?** Open `<worker address>/news/health`. ✓ and a number = read; ✗ = the address answered
  wrongly. Sources marked ⚠ in the admin box were not checked by hand yet.
- **A publisher objects:** the admin box on /legal-news/ (the diary's admin key on that device) → উৎসের অবস্থা →
  বন্ধ করুন. No deploy needed.
- **Free plan:** one KV write of the state per run (96 a day) and one of the list when something is new.

### The phone's inbox (death notices from SMS) — optional

1. Cloudflare → Workers → pronotes-court → Settings → Variables and Secrets → add a **Secret** named
   `NEWS_INBOX_KEY`, any long random text. Keep a copy only on the phone.
2. **iPhone, messages that come by SMS or iMessage:** Shortcuts → Automation → + → **Message** → Sender: the bar's number or name (only that one) →
   *Run Immediately* → the action **Get Contents of URL**: URL `<worker address>/news/inbox`, Method **POST**,
   Headers `Authorization` = `Bearer <the key>`, Request Body **JSON**: `text` = *Shortcut Input → Message*,
   `from` = *Sender*. ⚠ Whether iOS runs it without asking depends on the iOS version (17 and later can).
   **iPhone, messages that come on WhatsApp:** iOS cannot read WhatsApp by itself. Make a shortcut (not an
   automation) with the same **Get Contents of URL** action, `text` = *Shortcut Input*, and turn on *Show in Share
   Sheet*. In WhatsApp: hold the message → Forward → Share (↑) → that shortcut. One tap per message.
3. **Android:** an SMS forwarder app that can POST to a web address, filtered to the bar's number.

What comes in waits in the admin box (ফোন থেকে আসা মেসেজ); nothing is published until the owner taps ✓.

### The 8 a.m. e-mail digest (decisions.md 181) — optional

Needs the same `RESEND_API_KEY` secret as the watch list's mail (and `MAIL_FROM`). In /legal-news/ → admin box →
সকাল ৮টার ইমেইল সংকলন: one address per line, only people who agreed. From 08:00 Bangladesh time the first run of
the day sends the last 24 hours' items to everyone in one call (Resend's free plan: 100 mails a day). Each mail has
its own stop link (`/news/stop`), which takes the address off the list at once. WhatsApp is never sent to by
itself: the page's "আজকের সংকলন শেয়ার" button opens the phone's share sheet with the same digest.

To check the mail without waiting for 08:00 (decisions.md 191): the "এখনই টেস্ট মেইল পাঠান" button beside Save sends
today's digest at once to the first address in the box (it must be saved on the list first), with "পরীক্ষা:" before
the subject. The day's real digest is not touched. The note under the box shows whether the last test went, and
Resend's own reason when it did not (for example an unverified domain or a wrong key).

### AI stories from several sources (decisions.md 182) — needs a Gemini key

1. Get a free key at Google AI Studio (aistudio.google.com → Get API key), signed in with the owner's Google account.
2. Cloudflare → pronotes-court → Settings → Variables and Secrets → add a **Secret** `GEMINI_API_KEY` with it.
   It is never written in the repository.
3. Optional: `GEMINI_MODEL`, the model to try first (e.g. `gemini-3.5-flash-lite`). Without it the Worker tries a
   list of current models in turn (`MODELS` in `news/stories.js`) and keeps the first that answers; newer keys get 404
   for `gemini-2.5-flash` (decisions.md 197). The admin box shows the model used.

Once an hour (at :40) the Worker groups the last 36 hours' headlines by event (two different sources at least),
reads those articles, and publishes up to three stories written in Bangla with [১] [২] links to the sources and a
"সূত্রে অমিল" list. The admin box on /legal-news/ shows the last run (or its error); each story has সম্পাদনা and
লুকান for the owner. On Google's free tier what is sent (published news only) may be used by Google to improve its
products, and the daily limits are Google's to change: if a run fails, the admin box says so.

### Papers that turn the Worker away (decisions.md 195, 202)

Jugantor, Samakal, Ittefaq and Dhaka Tribune answer the Worker with 403, so they are read through Google News' RSS
search of their site (court and law words, last three days). Google News itself began answering the Worker with 503
(7 Dec 2026): each such source has Bing News' RSS of the same search beside it (`alt`), asked only when Google fails.
The link kept is the paper's own article; items older than four days are left out. `/news/health` shows `via: bing`
when Bing was used. The Law Society Gazette and LiveLaw are read the same way.

### Land, the judiciary and new laws (decisions.md 189, 198)

Built-in sources also read the land portal's circulars and notices (land.gov.bd), the Ministry of Land's notices,
BG Press, the Supreme Court's notices (subordinate courts, transfers, appointments), the judiciary portal's circulars
and the Law and Justice Division's notice board. New and repealed laws come from the law book's own weekly check:
the Worker reads `apps.mahbuburrahman.bd/laws/laws-changes.json` and `laws-data.json` (files of their own since
decision 202).

**TV channels and online papers (decision 216):** `news/outlets.js` lists Bangladesh's terrestrial and satellite
channels' news sites, online papers, more printed papers and the agencies. They are asked six at a time in one
Google News search (`(site:a OR site:b …) <legal words> when:2d`, Bing beside it), two such searches a run in turn
and before every other source, so the 50 requests a run still hold. Each headline goes under its own channel or
paper (Google's `<source url>`); the groups show in `/news/health` as `wide-bn1`…, the channels under their own ids
(`tv-jamuna`), each of which can be switched off. To add a channel: one line in `OUTLETS`.

### The owner's PDF of a news item (decisions.md 200)

The admin box's "PDF ⤓" lays an item out for the browser's print. It is for the owner's own collection, not for
circulation. archive.org gets only public and government documents, never purchased law-report pages or client papers.

### The owner's own sources (decisions.md 186)

/legal-news/ → admin box → নতুন উৎস যোগ করুন. Paste a newspaper's law & courts page (or an RSS feed), tap
পরীক্ষা করুন: the Worker opens it and shows how it will read it and the first headlines. Add keeps it in KV
(`news:state` → `custom`, at most 15); the next run reads it like the built-in ones; the health list shows it.

### The legal news archive (decisions.md 187)

Every half hour the Worker keeps a copy of each new Bangladesh item. Both parts are optional:

**The owner's own copy (Cloudflare R2)**
1. Cloudflare → **R2 Object Storage** → (first time: turn R2 on; Cloudflare may ask for a card even for the free
   10 GB) → **Create bucket** → name `pronotes-news-archive`, location Automatic → Create. Keep it private (no
   public access).
2. GitHub → the repository → Settings → Secrets and variables → Actions → **Variables** → New repository
   variable: `ARCHIVE_BUCKET` = `pronotes-news-archive`.
3. Run the "Court worker" workflow again (Actions → Court worker → Run workflow), or wait for the next deploy.
   ⚠ The Cloudflare token must be allowed to use R2 ("Workers R2 Storage: Edit"); if the deploy says the bucket
   cannot be found or is not allowed, add that permission to the token.

**The archive.org copy**
1. Make a free account at archive.org (the owner's own e-mail), then open archive.org/account/s3.php → the two keys.
2. Cloudflare → pronotes-court → Settings → Variables and Secrets → two **Secrets**: `IA_ACCESS_KEY` and
   `IA_SECRET_KEY` → Deploy.

The admin box on /legal-news/ → আর্কাইভ shows ✓/✗ for each, the last run, and the owner's copies month by month.

### The case diary's locked cloud backup (decisions.md 188)

Uses the same R2 bucket as the news archive (above), under `diary/`. On the owner's device (with the admin key):
case diary → মামলা → ব্যাকআপ → ক্লাউড ব্যাকআপ → a password (twice) → চালু করুন. The diary is locked on the device
before it leaves; the Worker refuses an unlocked one. Every day the diary backs itself up once when opened. A new
device: the same box → the password → ক্লাউড থেকে ফেরত আনুন. **A forgotten password cannot be recovered.**

### Sharing a Facebook or LinkedIn post to the inbox (decisions.md 190)

Needs `NEWS_INBOX_KEY` (above). On the iPhone: Shortcuts → **+** → name it "ProNotes লিগাল নিউজ" → tap ⓘ (details)
→ **Show in Share Sheet** on, receives **URLs** and **Text** → action **Get Contents of URL**: URL
`<worker address>/news/inbox`, Method **POST**, Header `Authorization` = `Bearer <the key>`, Request Body **JSON**:
`text` = *Shortcut Input*. In Facebook or LinkedIn: the post's **Share** (or ⋯ → Copy link → Share) → "ProNotes
লিগাল নিউজ". The post waits in the admin box with its link; the owner writes the headline, picks the section, ✓.

## Straight to a section of a law (decisions.md 193)

`GET /law/section?act=11&s=498` reads the law's page on bdlaws (kept a day) and answers with the section's own page;
with `&go=1` it sends the browser there, or to the law's page when the section is not listed. The law book and the
one search box on ProNotes' apps screen use it. Nothing to set up: it is part of the same Worker.
When the section is not found the answer is still 200, with `found: false` and `why` (decisions.md 194).

bdlaws' https address fails Cloudflare's handshake from the Worker (HTTP 525, seen 7 Dec 2026). Since decision 202
the Worker then asks the plain http:// address; a redirect back to https is not followed. Each try waits at most 8 seconds
(decision 204). When bdlaws does not answer at all, the Worker reads archive.org's latest copy of the page
(`web.archive.org/web/2026id_/…`): the section link then opens archive.org's copy and the answer has `archived: true`;
with no copy either, `law` is the law's archive.org address and `why` the reason.

## A whole law for PDF (decisions.md 199)

`GET /law/full?act=11` reads bdlaws' one-page copy of the law (`act-details-11.html`, same http and archive.org
fallbacks) and answers with its title and text blocks; the law book's PDF button lays them out for the browser's
print. Since decision 205 the law book's PDF button opens bdlaws' own print page (`act-print-<id>.html`) instead;
`/law/full` stays for later use.

## The owner's own cases in the cause lists (decisions.md 199)

The cause lists carry no phone numbers or e-mails, so a name alone finds other advocates of the same name. The
diary's "আমার মামলা (নম্বর ধরে)" box keeps the owner's case numbers (no party names) in the Worker's KV
(`/watch/mycases`, admin key). After each day's lists are read the Worker finds those numbers and mails the owner.
Name matching in the watch list is strict (initials as their own word), and "✕ এটা ওনার না" excludes a case.

## Searching inside the laws: Cloudflare D1 (decisions.md 206)

The laws' own text, section by section, lives in a D1 database in the owner's Cloudflare account (free plan: up to
500 MB a database, 100,000 rows written a day). The "Law text" workflow fills it every night, slowly; the Worker
answers `GET /law/search?m=…` (inside every law, with the found words marked) and `GET /law/text?act=11&s=498`
(one section's words). Laws are public; nothing of a reader is kept.

One-time set-up by the owner:

1. Cloudflare dashboard → **Storage & Databases → D1 SQL Database → Create**. Name: `pronotes-laws`, location
   automatic. Copy its **Database ID**.
2. GitHub → the repository → **Settings → Secrets and variables → Actions → Variables → New repository variable**:
   name `LAWS_D1_ID`, value the Database ID. (An id, not a secret.)
3. Cloudflare → **My Profile → API Tokens** → the token used for `CLOUDFLARE_API_TOKEN` → **Edit** → add the
   permission **Account · D1 · Edit** → save. (The same token; the GitHub secret does not change.)
4. GitHub → **Actions → Court worker → Run workflow** (adds the database to the Worker), then **Actions → Law text
   → Run workflow** (the first night's share at once; it goes on by itself every night at 03:23).

Each run's summary says how many laws are in the database. Until the first laws are in, the law book simply shows no
"found inside the laws" box. To read some laws again at once: Law text → Run workflow → "Only these laws" (bdlaws
numbers, e.g. `11,75,86`).

## AI summaries under laws and judgments (decisions.md 208)

The "AI summaries" workflow (every night at 05:23 Dhaka, two hours after "Law text") writes a short summary of each
SCOB judgment and each law, in Bangla and English, into the same D1 database (table `sums`). The Worker answers
`GET /law/sum?k=scob&id=19-AD-125` or `?k=act&id=11`; the law book shows it folded under each title.

One-time set-up by the owner: GitHub → Settings → Secrets and variables → Actions → **New repository secret**,
name `GEMINI_API_KEY`, the key from Google AI Studio (the same kind of key as the Worker's). Optionally the variable
`GEMINI_MODEL` (e.g. `gemini-3.5-flash-lite`). The D1 settings of "Law text" are needed too; laws are summarised only
once their text is in D1.

By hand: Actions → AI summaries → Run workflow — "Only" (`scob` or `act`), "Only these" (e.g. `19-AD-125,11`), "At
most", and "Write again" to replace summaries already written.

## The owner's own references (decisions.md 209)

`/refs/own…` keeps law-report pages and judgments the owner adds (DLR, MLR, BLD … from copies the owner holds) in
the same D1 database (table `own_refs`). Every call needs the admin key. `POST /refs/own/read` sends photos, a scan
or a PDF (or pasted text) to Gemini, which returns a draft — the page's text, its citation, court, bench, sections,
key words and a summary — and saves nothing; `POST /refs/own` saves what the owner checked; `GET /refs/own?m=…`
searches; `GET /refs/own/one?id=` gives one with its text; `DELETE /refs/own?id=` removes one. No file is kept.

Many judgments at once (decisions.md 233): the owner picks many PDFs on the report shelf ("+ অনেক রায়"); each file is
one judgment. The device reads each PDF's own text (a scanned one goes to `POST /refs/own/vol/ocr`), and rules find
its citation, parties, court, date and bench (`apps-site/laws/ref-parse.ts`: Indian Kanoon, BD Law Reference, the
Supreme Court's own PDFs). `POST /refs/own/same` says whether the judgment is kept already. `POST /refs/own` with a
new judgment that is the same as a kept one (a shared report place, or an "Unreported" one with the same case number
and date) joins it: the citations are put together (`joinCites`), the text kept once, `{ id, merged: true }` back;
`merge: false` keeps it as new. No summary is written while adding many; each has its own "write it now".
Finding "the same judgment" reads only its keys (decisions.md 234): `own_keys` holds each reference's cited places
("p:DLR|45|12") and case numbers ("n:civil revision 7 2020"), put with every save (`worker/court/src/ref-keys.js`). The
keys of references kept before are made once, the first time, and marked done in `own_kv` (`keys`).

Nothing to set up beyond what is already there: the Worker's `GEMINI_API_KEY` secret and the D1 binding
(`LAWS_D1_ID`). On the law book the "Your references" part appears only on a device with the admin key
(the case diary's key, `pn-watch-key`).

### The research assistant (decision 210)

`POST /ask {q, history, lang}` answers a question only from the law book's own sources: Gemini first turns the
question into a few Bangla and English searches; they run on the laws' text (`sec_fts`), the SCOB judgments
(`/laws/scob-data.json` on the apps site, with their D1 summaries), published research notes and — with the admin
key — the owner's own references; Gemini then answers from those numbered extracts alone, citing `[n]`, and says so
when nothing answers it. The reply is `{answer, sources[{n, kind, title, label, url, used}], searches}`. Two Gemini
calls per question, on the free tier.
`/ask/notes`: `GET` lists published notes (all, with the admin key); `POST` (admin) saves an answer as a note or
`{id, public}` publishes / unpublishes it; `DELETE ?id=` (admin). A published note becomes a source for later
answers — this is how the owner "teaches" the assistant; no model is trained. Table `notes` + `notes_fts` are made
on first use. Nothing new to set up.

### ProNotesAI (decision 211)

`POST /ask/diary {q, history, lang, diary}` — admin key only. The case diary sends its own table with each question
(cases with tags C1…, status, our side, the other side's advocate, dates near today, running orders, to-dos; parties
and clients as P1/K1 unless the owner turns names on; never phones or notes). Gemini answers from that table and a
short ProNotes guide (`pronotes-help.js`, keep it in step with HANDOVER.md), naming cases as `[C3]`; the reply is
`{answer, cases}`. Nothing is stored or logged. One Gemini call per question.

### Read aloud in Bangladeshi voices (decisions 213, 214)

**Now (214): nothing to set up.** Without the Azure secrets `/speak` uses Gemini's speech models with the Worker's
`GEMINI_API_KEY` (voices Kore / Charon, asked for standard Bangladeshi Bangla; audio comes back as WAV). Optional
variable `GEMINI_TTS_MODEL` picks the model. Preview models: small free limits (429 → the page reads in the device's
voice), and Bangla may sometimes come back without sound (502 → the next model, then the device's voice).
**Later, optionally: Azure** (better Bangladeshi voices, when an Azure account can be opened):

`POST /speak {text, voice: 'f'|'m', keep}` → mp3, from Microsoft Azure's neural voices: Bangla (Bangladesh)
Nabanita (`f`) or Pradeep (`m`), and an English voice for the English parts. Set up once:
1. portal.azure.com → Create a resource → **Speech** (Azure AI services). Pricing tier **Free F0**; region e.g.
   **Southeast Asia**. (Opening an Azure account asks for a card; the F0 tier itself is free and stops at its limit.)
2. The resource → **Keys and Endpoint**: copy **KEY 1** and the **Location/Region** (e.g. `southeastasia`).
3. Cloudflare → pronotes-court → Settings → Variables and Secrets → add two **Secrets**: `AZURE_SPEECH_KEY` (the key)
   and `AZURE_SPEECH_REGION` (the region, as written there).
4. For ProNotes' own Read Aloud: GitHub → advocate-mahbub/pronotes → Settings → Secrets and variables → Actions →
   Variables → `COURT_API` = the Worker's address (the same as the apps site's); then run Deploy.
Without the secrets `/speak` answers 503 and every page uses the device's voice. A text read once is kept in
Cloudflare's cache for a month (by its hash) so it is not paid for twice — except ProNotes drafts (`keep: false`).

### The spoken question (decision 215)

`POST /hear {audio, lang}` — `audio` is a base64 16 kHz WAV (up to about two minutes) recorded in the chat window;
Gemini writes down what was said (Bangla in Bangla letters, English in English) → `{text}`. Nothing is kept. Uses the
Worker's `GEMINI_API_KEY`; nothing new to set up.

## The Draft Library (decisions.md 218)

`/drafts/*` on the same Worker: the catalogue in D1 (`DRAFTS_DB`, repository variable `DRAFTS_D1_ID`), the files in a
private R2 bucket (`DRAFTS`, repository variable `DRAFTS_BUCKET`). Without both the routes answer 503 and the page
says the library is being set up. Set-up, uploading, security and the research audit: [`DRAFT-LIBRARY.md`](DRAFT-LIBRARY.md).

A variable naming a bucket or database that Cloudflare does not have no longer stops the deploy (decisions.md 227):
the job leaves that one out with a warning such as "R2 bucket 'pronotes-drafts' is not in this Cloudflare account".
Make it (Cloudflare → R2 → Create bucket, the same name) and run **Court worker** again to bind it.

## Summaries now, ILR from Indian Kanoon, the research words (decisions.md 221)

* **A summary now.** The owner's "Write it now / Write again" under a summary: a law is written by the Worker at
  once (its text must be in D1 — the "Law text" workflow). A judgment needs the SCOB volume's PDF, so the Worker
  starts the "AI summaries" workflow for that one case: add a Worker **secret** `GH_ACTIONS_TOKEN` — a GitHub
  fine-grained token for the pronotes repository with **Actions: Read and write** (nothing else). Without it, the
  judgment's button says so; laws work without it.
* **ILR from Indian Kanoon.** Sign up for the API at api.indiankanoon.org (it gives ₹500 to start; then a search
  ₹0.50, a judgment ₹0.20), make an API token, and add it as the Worker **secret** `IK_API_TOKEN`. On the law
  book's report shelf (owner) → "ILR from Indian Kanoon": the search words, how many a day (up to 25), on/off,
  "Fetch now". Each day at 02:40 Dhaka time one search and that many judgments come, each once, as the owner's
  references (report ILR).
* **The research words.** ProNotes → Dictionary → ⋯ → "Download research words" gives a JSON file of the owner's
  English ⇄ Bangla word pairs; the report shelf → "The research assistant's words" takes it (kept in D1, `own_kv`).

## A judgment by its parts (decisions.md 236)

A judgment's page (`/laws/case/`) shows a marked judgment's paragraphs coloured by part, as on Indian Kanoon: facts,
issues, the two sides' arguments, the law, precedents, the court's reasoning, the conclusion; pressing a part shows
it alone. The owner presses "রঙিন ভাগ করুন" once per judgment (Gemini, 40 paragraphs a call). A SCOB judgment's marks
are kept in D1 (`scob_roles`) and read by everyone: `GET /law/case/roles?id=19-AD-125`; `POST /law/case/roles
{ id, redo }` with the admin key marks it. Each night at 04:40 Dhaka time a few more are marked with nobody pressing (decisions.md 239): `ROLES_NIGHTLY` of the
newest not marked (5 when not set, 0 stops it), at most 35 calls out a run, stopping at Gemini's first refusal. The owner's own references keep theirs in `own_roles` (223), on the
owner's device only.

## The Google Drive inbox (decisions.md 235)

Judgments put in one Google Drive folder come into "Many judgments at once" (report shelf → "+ অনেক রায়" →
"Google Drive inbox"). The Worker only lists the folder's new PDF and text files (`GET /refs/own/drive`, up to 50 a
round) and hands each file to the owner's device (`GET /refs/own/drive/file?id=`); the device reads it, as with
picked files. The ones kept are marked taken in D1 (`own_drive`), so nothing in Drive is moved or changed and a file
not kept comes again next time. The Worker signs in as a Google **service account** with read-only Drive
(`drive.readonly`), and sees only what is shared with that account.

Setting it up, once:
1. console.cloud.google.com → a new project (e.g. "pronotes-inbox") → APIs & Services → Library → **Google Drive
   API** → Enable.
2. IAM & Admin → Service Accounts → Create service account (e.g. "pronotes-inbox"); no roles, no users to add.
3. The account → Keys → Add key → Create new key → JSON. A file downloads: this is the key. Keep it off GitHub.
4. In Google Drive make a folder ("ProNotes Inbox") → Share → the service account's email
   (…@….iam.gserviceaccount.com) → **Viewer**, without notifying.
5. Cloudflare → Workers & Pages → pronotes-court → Settings → Variables and Secrets → add **secret**
   `GOOGLE_SA_KEY` (the JSON file's whole text) and **secret** `DRIVE_INBOX_ID` (the folder's link or its id).
   Then delete the downloaded JSON file from the device.

Without the two secrets the button says which one is missing. If the folder is not shared, it says to share it with
the service account's email. Google's Drive API has no charge at these numbers; the Worker makes one sign-in an hour,
one list call a round and one call a file.

## Inside the free plan (decisions.md 228)

`src/budget.js` counts every KV, D1 and R2 call and keeps the counts in D1 (`budget` table, in `LAWS_DB`). Against
Cloudflare's free allowances (KV 1,000 writes and 100,000 reads a day; D1 100,000 rows written and 5,000,000 read a
day, 500 MB a database; R2 10 GB stored, 1,000,000 class A and 10,000,000 class B operations a month; 100,000 requests
a day): past 80% the scheduled jobs wait (the evening's cause lists until 95%); past 95% the routes answer 429
`{ error, bn, en, limit }` and the apps pages show the text in their language (`apps-site/law/lang.ts`).

R2: before each write the stored total is checked against `R2_LIMIT_GB` (repository variable; 9.5 when unset, in
10^9 bytes). A file that would pass it is refused; the archive's copies stop at 90% of it. The total is counted again
each day from the buckets' own lists (the half-hourly archive trigger, ten list pages a run). To allow more, set
`R2_LIMIT_GB` (above 10, R2 bills the difference) and run **Court worker**.

The owner's view: `GET /budget` with `Authorization: Bearer <ADMIN_KEY>` gives each allowance, used and its share.
Not held back: requests past 100,000 a day are turned away by Cloudflare before the Worker runs.

## Each report's own Indian Kanoon fetch; the assistant's settings (decisions.md 230)

`POST /refs/own/ik { ser: 'ILR' | 'AIR', q, daily, on }` and `POST /refs/own/ik/run { ser }`; the state is kept per
report in `own_kv` (`ik` for ILR, as before; `ik:AIR`), and `GET /refs/own/shelf` gives both as `iks`. ILR runs at
20:40 UTC, AIR at 21:40, each in its own run. A judgment one report took is skipped by the other. `POST /ask` takes
`scope` (`all` | `laws` | `cases`) and `length` (`short` | `long`) from the assistant's ⚙ settings.

## Each judgment's own page (decisions.md 232)

`GET /law/case?id=19-AD-125` → `{ found, id, text, chars, at }`, from the `scob_text` table in `LAWS_DB`, cached a day.
The table is filled by `tools/build-scob-text.mjs`, the first step of the **AI summaries** workflow (the same D1
settings): only judgments not kept yet, a volume's PDF downloaded only when one of its judgments is missing. Run it
alone with `node tools/build-scob-text.mjs [--ids 19-AD-1] [--redo]`. The page is `apps-site/laws/case.ts`
(`/laws/case/?id=…`, or `?own=ID` for the owner's own references, which needs the admin key on the device).
