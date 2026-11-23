/**
 * Reading the Supreme Court's public cause lists (decisions.md 127): the list of benches for a day, and the cases
 * on one bench's list with their item number, heading, parties, advocates and (once given) the result.
 * Plain functions over the page's HTML, so they are tested without the network.
 */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
export const text = (s) => s
  .replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&(#\d+|#x[0-9a-f]+|amp|lt|gt|quot|nbsp|#39);/gi, (m, e) => ENT[e.toLowerCase()] ?? (e[1] === 'x' ? String.fromCodePoint(parseInt(e.slice(2), 16)) : String.fromCodePoint(+e.slice(1))))
  .replace(/[ \t\r\f\v]+/g, ' ').replace(/ *\n */g, '\n').trim();
const oneLine = (s) => text(s).replace(/\s+/g, ' ').trim();

/** benches of the High Court Division (div 2) or courts of the Appellate Division (div 1) for a day */
export function parseBenches(html, div) {
  const out = [];
  if (div === 2) {
    const re = /href='\?page=cause_list\.php&menu=00&div_id=2&court_id=(\d+)&date1=[^&']*&bench_id=(\d+)'>\s*([^<]+?)\s*<\/a>/g;
    for (const m of html.matchAll(re)) {
      const after = html.slice(m.index, m.index + 2500);
      const total = after.match(/Total cases\s*:\s*(\d+)/);
      const judges = after.match(/<td align="left" valign="top" class="font_e_14">([\s\S]*?)(?:<strong>|<a )/);
      const lines = judges ? text(judges[1]).split(/\n|\bAnd\b/).map((x) => x.trim()).filter(Boolean) : [];
      // a bench that sits for part of a day carries its hours, in Bangla and in brackets, under the judges' names
      const isNote = (x) => /^\(/.test(x) || (/[\u0980-\u09ff]/.test(x) && !/^(justice|registrar)/i.test(x));
      const note = lines.filter(isNote).map((x) => x.replace(/^\(\s*|\s*\)$/g, '')).join(' ');
      out.push({ court: +m[1], bench: +m[2], name: oneLine(m[3]), judges: lines.filter((x) => !isNote(x)), ...(note ? { note } : {}), total: total ? +total[1] : null });
    }
  } else {
    const seen = new Set();
    for (const m of html.matchAll(/href=['"]\?page=cause_list\.php&menu=00&div_id=1&court_id=(\d+)&date1=[^'"]*['"][^>]*>\s*([\s\S]*?)<\/a>/g)) {
      if (seen.has(m[1])) continue;
      seen.add(m[1]);
      out.push({ court: +m[1], bench: 0, name: oneLine(m[2]) || `Court ${m[1]}`, judges: [], total: null });
    }
  }
  return out;
}

/** the cases on one list: High Court Division and Appellate Division pages have the same row shape */
export function parseList(html) {
  const rows = [];
  const re = /<td[^>]*>\s*(\d+)\s*<\/td>\s*<td[^>]*>\s*([^<]+?)\s*<br>\s*(\d+)\s*(?:\(([^)<]{1,12})\))?\s*\/\s*(\d{2,4})\s*<br>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/g;
  const heads = [...html.matchAll(/<td colspan=\d+[^>]*>\s*<b>([^<]+)<\/b>\s*<\/td>/g)].map((m) => ({ at: m.index, h: oneLine(m[1]) }));
  const found = [...html.matchAll(re)];
  found.forEach((m, i) => {
    const end = i + 1 < found.length ? found[i + 1].index : html.length;
    const rest = html.slice(m.index + m[0].length, end);
    const sides = m[7].split(/<br>\s*vs\.?\s*<br>/i);
    const advIn = (s) => [...s.matchAll(/\[Adv\s*:\s*([^\]]*)\]/gi)].map((a) => oneLine(a[1])).filter((a) => a && !/^[.\-\s]*$/.test(a));
    const name = (s) => oneLine(s.replace(/\[Adv\s*:[^\]]*\]/gi, ''));
    // the Appellate Division lists the advocates in a column of their own
    const advCol = rest.match(/^\s*<td[^>]*class='font_e_14'[^>]*>([\s\S]*?)<\/td>/);
    const result = [...rest.matchAll(/<td width="96%">([\s\S]*?)<\/td>/g)].map((r) => oneLine(r[1])).filter(Boolean).join(' ');
    const head = heads.filter((h) => h.at < m.index).pop();
    rows.push({
      sl: +m[1], type: oneLine(m[2]), no: +m[3], mark: m[4] ? oneLine(m[4]) : '', year: +m[5], district: oneLine(m[6]),
      first: name(sides[0] ?? ''), second: name(sides[1] ?? ''),
      advocates: [...advIn(m[7]), ...(advCol ? text(advCol[1]).split('\n').map((x) => x.trim()).filter(Boolean) : [])],
      result, heading: head?.h ?? '',
    });
  });
  return rows;
}
