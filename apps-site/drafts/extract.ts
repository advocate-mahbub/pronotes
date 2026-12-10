/**
 * A draft's text for its preview and its search (decisions.md 218): read from the Word file itself on the owner's
 * device (the admin page) or computer (tools/drafts-bulk.mjs), before it is sent — the Worker never opens a file.
 * Paragraphs stay paragraphs; tabs and line breaks become spaces and new lines; nothing else of the file is kept.
 */
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** word/document.xml → plain text */
export function docxText(xml: string): string {
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
/** the text of a .docx / .odt (a zip) with the given unzipper, or of a .txt; '' for what cannot be read here */
export async function fileText(name: string, bytes: ArrayBuffer, unzip: (b: ArrayBuffer) => Promise<{ file: (p: string) => { async: (t: 'string') => Promise<string> } | null }>): Promise<string> {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'txt') return new TextDecoder().decode(bytes).trim();
  if (ext !== 'docx' && ext !== 'odt') return '';
  const zip = await unzip(bytes);
  const f = zip.file(ext === 'docx' ? 'word/document.xml' : 'content.xml');
  if (!f) return '';
  const xml = await f.async('string');
  return ext === 'docx' ? docxText(xml) : docxText(xml.replace(/<\/text:p>|<\/text:h>/g, '</w:p>').replace(/<text:tab\/>/g, '<w:tab/>').replace(/<text:line-break\/>/g, '<w:br/>'));
}
/** the same checks the Worker makes, said before the owner sends: phone numbers, NID-like numbers, e-mails */
export function privacyWarnings(text: string): string[] {
  const t = text.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  const w: string[] = [];
  if (/(?:\+?88)?01[3-9]\d{8}\b/.test(t.replace(/[\s-]/g, ''))) w.push('phone');
  if (/\b(\d{10}|\d{13}|\d{17})\b/.test(t)) w.push('nid');
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(t)) w.push('email');
  return w;
}
