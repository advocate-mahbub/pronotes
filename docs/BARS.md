# Bar associations' member lists (decisions.md 140, 142)

Which bars publish their members online, and how the directory reads them. Only the facts about each site are
written here; no member's data is ever in this repository. The copy lives in the Worker's KV store, admin only.

| Bar | Site | How it is read | In the directory |
|---|---|---|---|
| Supreme Court Bar Association | scba.org.bd/members_directory.php | one list from api.scba.org.bd/api/esl/memberlist (POST) — ID, name, mobile, status | ✓ `scba` |
| Dhaka Bar Association | dhakabarassociation.com/site/member/1 | list pages (ID, Bangla name) + member pages (English name, phone) | ✓ `dba` |
| Chittagong District Bar Association | cdba.com.bd/member.php | one list from api.cdba.com.bd/api/esl/memberlist (POST) — ID, LIN, name, mobile | ✓ `cdba` |
| Rajshahi Advocate Bar Association | raba.com.bd/membership/ | list pages, 20 a page — RABA ID, sanad no., English name, mobile, remark | ✓ `raba` |
| Gazipur District Bar Association | gazipurdistrictbarassociation.com/site/member/1 | Dhaka's software: list pages + member pages | ✓ `gdba` (⚠ not yet seen raw; reading as Dhaka) |
| Sylhet District Bar Association | sylhetbar.com.bd/home/members/en/1 | list pages, 24 a page — member ID, sanad no., English name; no phone in the list | ⚠ to add (site's HTML not yet seen) |
| Narayanganj District Bar Association | ndbabd.com/member_of_dba.php | list pages (member_of_dba_new.php?value=N) — member ID, name, status | ⚠ to add (site's HTML not yet seen) |
| Jhenaidah Bar Association | jhenaidahbarassociation.com | looks like Dhaka's software (member search, totals) | ⚠ site did not answer when checked |
| Cox's Bazar District Bar Association | coxdba.org.bd | had a members directory | ✗ site suspended when checked (2026-11-27) |
| Khulna, Barishal, Rangpur, Mymensingh | — | no official member list found online | ✗ — a folder from a file if a list is had |

Not used: third-party collections of lawyers' numbers (such as ainjibi.bd). They are not the bars' own lists, and
copying them would spread data the bars did not publish.

## Adding a bar

- **Its site is readable** (list pages or an API): a module in `worker/court/src/bars/`, added to `BARS` in
  `worker/court/src/dir.js`. A bar on Dhaka's software is one line: `sameAs(id, name, 'https://…/site/')`; a bar on
  the SCBA/Chittagong software is one line in `bars/esl.js`. Before writing one, the site's raw HTML is looked at.
- **Its list is a file** (Excel, a PDF turned into a table, a printed list typed up): in the diary's Advocates tab,
  "New folder", then "Fill from a CSV file". Columns: `id` (or LIN/roll), `name`, `name_bn`, `phone` (or mobile),
  `status`, `extra` (or sanad). Filling again replaces the folder's copy.

## How the directory is laid out (decisions.md 143)

- **Supreme Court**: the Supreme Court Bar Association, one list — member ID, name, mobile, e-mail and SCBA's own
  mark beside a name (+, *, **, ***), shown as SCBA shows it.
- **Judge courts**: the Bar Council's seven groups (Article 5(2) of the Bangladesh Legal Practitioners and Bar Council
  Order, 1972; the groups follow the former greater districts), each with its districts, and under a district its bars.
  Each member: name, the bar's member number, the Bar Council sanad number, mobile, e-mail and home district where
  the bar publishes them. The groups are in `apps-site/diary/districts.ts`; the three hill districts are put in group C.
- A district whose bar has no list of its own here is read from its district judiciary site's **lawyers' portal**
  (`<district>.judiciary.gov.bd/bn/servicve-box-detail/lawyer’s-portal`): name and mobile only, as much as the district
  put up (Bogura's had 14 when seen, Jashore's several hundred). The mobile number stands for an ID there.
  ⚠ The portal pages could not be read raw from here; the reading is loose (a row or line with a mobile number is one
  lawyer). A district whose subdomain is spelled otherwise shows the error in its folder; fix the spelling in
  `slugOf` in `worker/court/src/bars/judiciary.js`.
- Every district also offers a folder from a file, for the bar's own full list.

| Field | Supreme Court Bar | Dhaka, Gazipur | Chittagong | Rajshahi | Judiciary portals | File |
|---|---|---|---|---|---|---|
| ID | member ID | member ID | member ID | RABA ID | mobile | `id` |
| Bar's own no. | — | — | LIN | (the ID) | — | `bar_no` |
| Bar Council sanad no. | — | — | — | ✓ | — | `sanad` |
| Phones (all, comma separated) | mobile + office | ✓ (member page) | mobile + office | ✓ | ✓ | `phone`, `phone 2` … `phone 5`, `whatsapp`, `office phone` |
| E-mail | ✓ | ✓ (member page) | ✓ | — | — | `email` |
| Home district | — | ✓ (member page) | — | — | — | `district` |
| SCBA mark | ✓ | — | — | — | — | — |
| Website | — | — | — | — | — | `website` |

## Two tabs, every number, the order of work (decisions.md 145)

- The advocates' page has two tabs: **Supreme Court** (the watch list on the High Court and Appellate cause lists, and
  the Supreme Court Bar's list) and **District courts** (the seven groups). The judge courts' cause lists
  (causelist.judiciary.gov.bd) are not read yet; a name added from the district tab is looked for in the Supreme
  Court lists for now.
- A member's phone field keeps every number the bar gives, comma separated, the main one first (SCBA and Chittagong:
  the mobile and the office phone, not the emergency contact). On the watch list an advocate has a main mobile and up
  to four more, each marked mobile, WhatsApp, chamber or home, and a website. The directory finds a member by any of
  these numbers, typed with or without +88.
- A district search finds a member by their home district or by their bar's district, in either script ("ঢাকা" or
  "Dhaka" finds the whole Dhaka Bar). Results come 60 at a time, with the total.
- **Order of work** (`runOrder` in `worker/court/src/dir.js`, shown in the app as "the server's order of work"): first
  every bar never copied whose list is quick (bulk lists, the districts' portals, list pages); then the members' own
  pages (Dhaka: about 40 a run, every five minutes outside the evening's cause-list reading — some 9,000 a day ⚠
  rough); then the weekly copies again. Each bar's index keeps `waiting`, the members whose page is still to be read.

## The judge courts' own watch list; a district tapped (decisions.md 146)

- The district tab has its own watch list, kept apart from the Supreme Court's (KV `jlist`; `/watch/list?court=judge`).
  A member added with "＋ To the list" goes to the list of the tab it was added from. The evening's check reads the
  Supreme Court's list in the Supreme Court's cause lists; the judge courts' list waits for the judge courts' cause
  lists (causelist.judiciary.gov.bd), which are not read yet. E-mailing stays with the Supreme Court list.
- A member's home district is a link: tapped inside a bar's folder it lists that bar's members of that district (for
  Dhaka Bar: "সুনামগঞ্জ" → its members from Sunamganj); tapped in the judge-wide search, everyone of that district
  in every judge court bar. A district is matched in Bangla or English. Inside one bar, a district typed means the
  home district only; in the judge-wide box it also means the bar's district. Dhaka's home districts fill in as the
  members' own pages are read, so the counts grow until that is done.

## Files out and back (decisions.md 147)

- Each folder, and each search's results, can be saved from the device copy as **CSV** (UTF-8 with the mark Excel and
  Numbers need for Bangla), **Excel** (.xlsx, every cell text so a phone keeps its 0), **JSON**, **JSONL** (one
  member a line), **HTML** (a page that opens and prints anywhere) and **vCard** (.vcf, to put them in Contacts).
  Columns: bar, bar_name, id, name_bn, name, phone … phone5, email, sanad, bar_no, district, website, status, mark.
  File names are in English (some browsers drop a Bangla name); the title inside is in the page's language.
- An edited CSV, Excel, JSON, JSONL or HTML file given back to a folder becomes the admin's **corrections**: only the
  fields of a row whose column is in that row and whose value changed, and new IDs with a name as members added.
  Rows of another bar (the bar column) and rows without an ID are left out; members not in the file stay as they
  are. The page shows what will change before it is sent. A mobile whose leading 0 a spreadsheet dropped is given it
  back. The ID, status and SCBA mark are not changed by a file.
- Corrections live in KV `dir:<bar>:edits` (`/dir/edits?bar=`: GET, PUT merges field by field, DELETE clears), apart
  from the copy, so the weekly re-copy of the bar's site does not undo them; the device applies them on top of its
  copy. A folder removed takes its corrections with it.

## Google Contacts CSV (decisions.md 149)

- A seventh format, **Google Contacts CSV**: Google's own export columns (First Name … Event 2 - Value), laid out as
  the owner's contacts were: First Name the English name (else Bangla), Name Prefix "Adv", Name Suffix the status in
  English, File As the member ID, Organization Name the bar (English), Labels "<BAR> ::: * myContacts". Besides:
  Nickname the Bangla name, Phone 1…5 in +880 form (Phone 1 "Mobile"), E-mail 1, the home district as Address 1's
  city (Bangladesh), Website 1, and ID, sanad, bar no. and SCBA mark in Notes.
- Google Contacts imports at most 3,000 at a time and keeps at most 25,000 contacts in an account: more than 3,000
  come as a .zip of files of 3,000 each, to import one after another at contacts.google.com → Import.
