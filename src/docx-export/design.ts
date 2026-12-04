/**
 * Design tab (decisions.md 155): a document's theme (its font set), watermark, page colour and page
 * border. They live in the document's page setup, so every draft keeps its own.
 */
import type { DocFormat } from './format';

/** Font set: the document's fonts, size and line spacing in one go (the owner's meaning of Word's Themes). */
export interface Theme {
  id: string;
  label: string;
  f: DocFormat;
}
export const THEMES: Theme[] = [
  { id: 'court', label: 'আদালত (SutonnyOMJ ১৪, ১.৫ লাইন)', f: { font: 'SutonnyOMJ', fontEn: 'Times New Roman', size: 14, titleSize: 23, lineSpacing: 1.5 } },
  { id: 'court2', label: 'আদালত ডাবল (SutonnyOMJ ১৪, ২ লাইন)', f: { font: 'SutonnyOMJ', fontEn: 'Times New Roman', size: 14, titleSize: 23, lineSpacing: 2 } },
  { id: 'office', label: 'অফিস (Kalpurush ১৩, ১.১৫ লাইন)', f: { font: 'Kalpurush', fontEn: 'Calibri', size: 13, titleSize: 20, lineSpacing: 1.15 } },
  { id: 'english', label: 'ইংলিশ (Times New Roman ১২, ১.৫ লাইন)', f: { font: 'SutonnyOMJ', fontEn: 'Times New Roman', size: 12, titleSize: 18, lineSpacing: 1.5 } },
];
/** The format a document is drawn and exported with: its theme, or Settings' format when it has none. */
export function themedFormat(base: DocFormat, theme: string | null | undefined): DocFormat {
  const t = THEMES.find((x) => x.id === theme);
  return t ? { ...base, ...t.f } : base;
}

export interface Watermark {
  text: string;
}
export const WATERMARKS = ['খসড়া', 'DRAFT', 'গোপনীয়', 'CONFIDENTIAL', 'নমুনা', 'SAMPLE'];
export const WATERMARK_MAX = 30;
export const cleanWatermark = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, WATERMARK_MAX);

/** Light page colours (hex without '#'). Word does not print the page colour; nor does ProNotes. */
export const PAGE_COLORS = ['FFFDF5', 'F2F2F2', 'FFF2CC', 'E2EFDA', 'DDEBF7', 'FCE4D6'];

export type PageBorderStyle = 'single' | 'double' | 'thick' | 'dashed';
export const PAGE_BORDERS: PageBorderStyle[] = ['single', 'double', 'thick', 'dashed'];
/**
 * Word's "Measure from: Text", 4 pt: the border sits just outside the text area, inside the margins,
 * so the page numbers stay where they are and nothing falls in a printer's unprintable edge.
 */
export const PAGE_BORDER_FROM_TEXT_PT = 4;
/** Line width of each border style, pt (screen, print and .docx alike). */
export const PAGE_BORDER_WIDTH_PT: Record<PageBorderStyle, number> = { single: 0.75, double: 2.25, thick: 2.25, dashed: 0.75 };
/** CSS for the border line itself. */
export const pageBorderCss = (b: PageBorderStyle) => ({ single: '0.75pt solid #000', double: '2.25pt double #000', thick: '2.25pt solid #000', dashed: '0.75pt dashed #000' })[b];

export interface Design {
  theme: string | null;
  watermark: string | null;
  pageColor: string | null;
  pageBorder: PageBorderStyle | null;
}

/** The page setup's design fields, read safely (older drafts have none; pasted data may be odd). */
export function designOf(p: { theme?: unknown; watermark?: unknown; pageColor?: unknown; pageBorder?: unknown }): Design {
  const wm = p.watermark && typeof p.watermark === 'object' ? cleanWatermark(String((p.watermark as Watermark).text ?? '')) : '';
  const color = typeof p.pageColor === 'string' && /^[0-9A-Fa-f]{6}$/.test(p.pageColor) ? p.pageColor.toUpperCase() : null;
  const border = (PAGE_BORDERS as unknown[]).includes(p.pageBorder) ? (p.pageBorder as PageBorderStyle) : null;
  const theme = THEMES.some((t) => t.id === p.theme) ? (p.theme as string) : null;
  return { theme, watermark: wm || null, pageColor: color, pageBorder: border };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Word's own watermark (Design → Watermark): a VML text shape in the header, the same XML Word writes.
 * The docx library has no watermark, so the header gets a marker run that is swapped for this.
 */
export function watermarkVml(text: string, font: string): string {
  return '<w:r><w:rPr><w:noProof/></w:rPr><w:pict>'
    + '<v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e">'
    + '<v:formulas><v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/><v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/>'
    + '<v:f eqn="if @0 @3 0"/><v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/><v:f eqn="mid @5 @6"/><v:f eqn="mid @8 @5"/>'
    + '<v:f eqn="mid @7 @8"/><v:f eqn="mid @6 @7"/><v:f eqn="sum @6 0 @5"/></v:formulas>'
    + '<v:path textpathok="t" o:connecttype="custom" o:connectlocs="@9,0;@10,10800;@11,21600;@12,10800" o:connectangles="270,180,90,0"/>'
    + '<v:textpath on="t" fitshape="t"/><o:lock v:ext="edit" text="t" shapetype="t"/></v:shapetype>'
    + '<v:shape id="PowerPlusWaterMarkObject" o:spid="_x0000_s2049" type="#_x0000_t136" '
    + 'style="position:absolute;margin-left:0;margin-top:0;width:440pt;height:110pt;rotation:315;z-index:-251654144;'
    + 'mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" '
    + 'o:allowincell="f" fillcolor="silver" stroked="f"><v:fill opacity=".5"/>'
    + `<v:textpath style="font-family:&quot;${esc(font)}&quot;;font-size:1pt" string="${esc(text)}"/></v:shape></w:pict></w:r>`;
}
export const WATERMARK_MARK = 'PN-WATERMARK-0B5E';
