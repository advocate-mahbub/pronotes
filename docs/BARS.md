# Bar associations' member lists (decisions.md 140)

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
