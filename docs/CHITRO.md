# ঘটনাচিত্র — CaseMap (decisions.md 237)

apps.mahbuburrahman.bd/chitro/ — a case's papers in, the story of the case out, start to end. Civil cases first.

**What it does.** The owner makes a case and adds its papers (PDF with a text layer, Word, ODT, RTF, old .doc, text;
many at once). Each paper is read on the device and its facts are taken by rules (`apps-site/chitro/extract.ts`):

- the kind of paper: plaint, written statement, deed, khatian, order/judgment, notice, petition, deposition;
- dates: 12.03.2019, 12/3/19, ১৫ই জানুয়ারি ২০২৪, 5th day of March, 2024, March 2019, ১৯৯৫ ইং সনে, and Bangla-calendar
  dates (১২ই বৈশাখ ১৪২৬ বাংলা, converted by the calendar Bangladesh keeps and marked ≈, since older papers used one a day
  or so off); every sentence with a date is an event;
- people named with a father, husband or mother, their address, and their side (the words after them, or in the
  cause title of a plaint or written statement, which side of বনাম they stand);
- references: case numbers, deeds, plots (dag), khatians (CS, SA, RS, BS), mouzas, laws and sections, sums.

Every fact keeps its paper, its page and its words; pressing its source opens the page with the words marked. The
timeline marks a date found in more than one paper. The owner edits, hides and adds events and changes a paper's
kind. The List of Dates goes out as a Word table (date, event, source) or copied text.

**Privacy.** No AI and no server: nothing of a case leaves the device. Cases are kept in the browser's IndexedDB
(`pn-chitro`). A backup is a `.chitro` file locked with a password (PBKDF2 + AES-GCM); without the password it cannot
be read, and a lost password cannot be recovered. A scanned PDF has no text to read here; it is said so.

The password is typed in the page's own box, hidden, and twice for a new backup. A case with papers and no backup
in the last 7 days shows a reminder above it, and a new case asks the browser to keep the site's data
(`navigator.storage.persist()`) (decisions.md 241).

**Step two (decisions.md 240).** "Plaint v WS": the plaint's numbered paragraphs (the cause title's numbered parties
left out: of the runs that start again at 1, the longest), and what each written statement says of each — admitted,
denied (also "সত্য নহে যে …"), not known, in part, or nothing (marked with Order VIII rule 5) — with its own words
(`apps-site/chitro/compare.ts`). "Issues & proof": a draft of the usual five issues and one for each paragraph denied,
not known or in part (Order XIV); the papers a paragraph names (deed, plot, khatian) are put as the plaintiff's proof
to be checked; each issue takes each side's papers, and one with none is marked red. Both go to Word as tables.

**Next (the plan on the owner's whiteboard).** A local AI on the owner's PC (Ollama) and audio, the people map and the land chain.
Gemini's free key is never used for a client's papers: Google's terms ask that nothing confidential be sent to it.
