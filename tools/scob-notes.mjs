// The editors' own summaries at the front of each SCOB volume (decisions.md 212): "Cases of the Appellate Division"
// and "Cases of the High Court Division", a table of four columns —
//   Sl. No. | Name of the Parties, Citation and Key Words | Summary of the case | Key Ratio
// read from `pdftotext -bbox` (every word with its place on the page), because the columns of a justified table do
// not survive plain text. Each row is matched to its judgment by the citation ("19 SCOB [2024] AD 1").
// The volume is the Supreme Court's own public publication; the summary and the ratio are its editors' words, kept
// as written and shown as theirs.
// Pure: the bbox text in, the rows out — tested on a made-up volume (tests/fixtures/scob-notes.bbox.html).

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unent = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));

/** the pages: [{ w, h, words: [{ x, y, x2, y2, t }] }] */
export function pagesOf(bbox) {
  const out = [];
  for (const p of bbox.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)) {
    const words = [...p[3].matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)]
      .map((m) => ({ x: +m[1], y: +m[2], x2: +m[3], y2: +m[4], t: unent(m[5]) }));
    out.push({ w: +p[1], h: +p[2], words });
  }
  return out;
}

/** words into lines: those whose tops are within a few points are one line, left to right */
function linesOf(words) {
  const sorted = [...words].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const w of sorted) {
    const l = lines.find((x) => Math.abs(x.y - w.y) < Math.max(2.5, (w.y2 - w.y) * 0.4));
    if (l) l.words.push(w); else lines.push({ y: w.y, words: [w] });
  }
  for (const l of lines) l.words.sort((a, b) => a.x - b.x);
  return lines.sort((a, b) => a.y - b.y);
}

/** the left edges of the 2nd, 3rd and 4th columns, found under the column heads: each column's text is justified,
 *  so its lines start on one x, and no word crosses from one column into the next; the edge is the x where most
 *  words start with nothing running across it, left of (or at) the column's head.
 *  null on a page without the heads (a page carrying a cell on keeps the edges of the page before). */
export function columnsOf(words) {
  const sum = words.find((w) => /^summary$/i.test(w.t));
  const key = words.find((w, i) => /^key$/i.test(w.t) && /^ratio$/i.test(words[i + 1]?.t ?? '') && sum && Math.abs(w.y - sum.y) < 30);
  if (!sum || !key) return null;
  const head = words.filter((w) => Math.abs(w.y - sum.y) < 30 && HEAD.test(w.t));
  const sl = head.filter((w) => /^(sl\.?|no\.?)$/i.test(w.t) && w.x < sum.x);
  const slEnd = sl.length ? Math.max(...sl.map((w) => w.x2)) : 0;
  const nameHead = head.filter((w) => w.x > slEnd && w.x2 < sum.x);
  const midHead = head.filter((w) => w.x >= sum.x && w.x2 < key.x);
  const bottom = Math.max(...head.map((w) => w.y2));
  const body = words.filter((w) => w.y > bottom);
  const count = new Map();
  for (const w of body) { const k = Math.round(w.x * 2) / 2; count.set(k, (count.get(k) ?? 0) + 1); }
  const edge = (from, to) => {
    let best = null;
    // a column's edge: many words start there, and no word of any line runs across it (a gap down the whole page)
    for (const [x, n] of count) {
      if (!(x > from && x <= to + 2 && n >= 2) || (best && (n < best.n || (n === best.n && x < best.x)))) continue;
      if (body.some((w) => w.x < x - 1 && w.x2 > x - 1)) continue;
      best = { x, n };
    }
    return best?.x ?? null;
  };
  const c2 = edge(slEnd, nameHead.length ? Math.min(...nameHead.map((w) => w.x)) : sum.x - 20);
  const c3 = edge(nameHead.length ? Math.max(...nameHead.map((w) => w.x2)) : c2 ?? 0, sum.x);
  const c4 = edge(midHead.length ? Math.max(...midHead.map((w) => w.x2)) : sum.x2, key.x);
  return c2 != null && c3 != null && c4 != null && c2 < c3 && c3 < c4 ? [c2, c3, c4] : null;
}

const HEAD = /^(sl\.?|no\.?|name|of|the|parties,?|citation|and|key|words|summary|case|ratio)$/i;
const tidy = (s) => s.replace(/(\w)- (\w)/g, '$1$2').replace(/\s+/g, ' ').replace(/\s+([,;:)]|\.(?!\.))/g, '$1').replace(/\(\s+/g, '(').trim();

/** a cell's words as text: lines joined, a word broken at a line's end joined again */
const cellText = (words) => tidy(linesOf(words).map((l) => l.words.map((w) => w.t).join(' ')).join(' '));
/** the second column's lines, kept apart: the parties, the judge, the citation, the key words */
function partiesCell(words) {
  const text = linesOf(words).map((l) => l.words.map((w) => w.t).join(' ')).join('\n');
  const flat = tidy(text.replace(/\n/g, ' '));
  const cite = flat.match(/(\d+)\s*SCOB\s*\[\s*(\d{4})\s*\]\s*(AD|HCD)\s*(\d{1,4})/i);
  const judge = flat.match(/\(([^()]*?(?:C\.?J|J)\.?)\)/);
  const kw = flat.match(/Key\s*words?\s*:?\s*(.+)$/i);
  const title = tidy(flat.slice(0, judge ? judge.index : cite ? cite.index : flat.length));
  return {
    title, judge: judge ? tidy(judge[1]) : '',
    cite: cite ? `${cite[1]} SCOB [${cite[2]}] ${cite[3].toUpperCase()} ${cite[4]}` : '',
    id: cite ? `${cite[1]}-${cite[3].toUpperCase()}-${+cite[4]}` : '',
    kw: kw ? kw[1].split(/\s*;\s*/).map(tidy).filter(Boolean) : [],
  };
}

/** the editors' rows of a volume: [{ id, cite, div, title, judge, kw, s (summary), r (key ratio) }] */
export function notesOf(bbox) {
  const pages = pagesOf(bbox);
  const rows = [];
  let div = '';
  let cols = null;
  let row = null;
  let started = false;
  for (const p of pages) {
    const all = linesOf(p.words);
    const flat = all.map((l) => l.words.map((w) => w.t).join(' '));
    const title = flat.findIndex((s) => /^cases of the (appellate|high court) division$/i.test(s.trim()));
    if (title >= 0) { div = /appellate/i.test(flat[title]) ? 'AD' : 'HCD'; started = true; row = null; }
    if (!started) continue;
    // a judgment's first page: the table is over
    if (title < 0 && /(APPELLATE|HIGH COURT)\s+DIVISION/.test(flat.slice(0, 12).join(' ')) && /\bPRESENT\b|\bPresent\s*:/.test(flat.slice(0, 20).join(' '))) break;
    // the table's own words: below the page title and the column heads, above the page number
    let top = title >= 0 ? all[title].y + 1 : 0;
    const ratio = all.find((l) => l.words.some((w, i) => /^key$/i.test(w.t) && /^ratio$/i.test(l.words[i + 1]?.t ?? '')));
    if (ratio) {
      const headLines = all.filter((l) => l.y <= ratio.y + 40 && l.y >= top && l.words.every((w) => HEAD.test(w.t)));
      top = Math.max(top, ...headLines.map((l) => Math.max(...l.words.map((w) => w.y2))));
    }
    const words = p.words.filter((w) => w.y > top && !(/^\d{1,4}$/.test(w.t) && (w.y > p.h * 0.93 || w.y < p.h * 0.06)));
    cols = columnsOf(p.words) ?? cols;
    if (!cols) continue;
    const colOf = (w) => (w.x < cols[0] - 4 ? 0 : w.x < cols[1] - 4 ? 1 : w.x < cols[2] - 4 ? 2 : 3);
    for (const l of linesOf(words)) {
      for (const w of l.words) {
        const c = colOf(w);
        if (c === 0 && /^\d{1,3}\.$/.test(w.t)) {
          row = { div, cells: [[], [], [], []] };
          rows.push(row);
          continue;
        }
        // words carried over to the next page are moved down below the earlier page's words
        if (row) row.cells[c].push({ ...w, y: w.y + pages.indexOf(p) * 10000 });
      }
    }
  }
  return rows.map((r) => ({ div: r.div, ...partiesCell(r.cells[1]), s: cellText(r.cells[2]), r: cellText(r.cells[3]) })).filter((r) => r.id && (r.s || r.r));
}
