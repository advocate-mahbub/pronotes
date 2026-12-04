/** Help → কী করতে চান? (decisions.md 172): where each tool is. */
import type { RibbonTab } from './Ribbon';

export interface HelpItem { tab: RibbonTab; id: string; label: string; kw?: string }

/** Where the tools are. Labels in the owner's words; kw: other words people search with (Bangla and English). */
export const HELP_ITEMS: HelpItem[] = [
  { tab: 'home', id: 'bold', label: 'বোল্ড (মোটা লেখা)', kw: 'bold মোটা' },
  { tab: 'home', id: 'underline', label: 'আন্ডারলাইন', kw: 'underline নিচে দাগ' },
  { tab: 'home', id: 'size', label: 'লেখার মাপ', kw: 'font size ফন্ট সাইজ' },
  { tab: 'home', id: 'color', label: 'লেখার রং', kw: 'colour color রং' },
  { tab: 'home', id: 'highlight', label: 'হাইলাইট', kw: 'highlight মার্কার' },
  { tab: 'home', id: 'align', label: 'লাইন সাজানো (বাঁয়ে, মাঝে, ডানে, দুই দিকে)', kw: 'align justify center' },
  { tab: 'home', id: 'line', label: 'লাইনের ফাঁক', kw: 'line spacing' },
  { tab: 'home', id: 'pstyle', label: 'অনুচ্ছেদের স্টাইল (১। নম্বর, শিরোনাম, পক্ষ)', kw: 'style heading শিরোনাম numbered' },
  { tab: 'home', id: 'multilevel', label: 'মাল্টিলেভেল লিস্ট', kw: 'list numbering ক খ' },
  { tab: 'home', id: 'borders', label: 'বর্ডার ও শেডিং', kw: 'border shading' },
  { tab: 'home', id: 'sort', label: 'সাজানো (সর্ট)', kw: 'sort' },
  { tab: 'home', id: 'painter', label: 'ফরম্যাট পেইন্টার', kw: 'format painter' },
  { tab: 'home', id: 'paste-menu', label: 'পেস্ট (শুধু লেখা)', kw: 'paste' },
  { tab: 'insert', id: 'table-add', label: 'টেবিল / তফসিল', kw: 'table schedule ছক' },
  { tab: 'insert', id: 'picture-add', label: 'ছবি', kw: 'picture image photo' },
  { tab: 'insert', id: 'link', label: 'লিংক', kw: 'link hyperlink' },
  { tab: 'insert', id: 'bookmark', label: 'বুকমার্ক', kw: 'bookmark' },
  { tab: 'insert', id: 'xref', label: 'ক্রস-রেফারেন্স', kw: 'cross reference' },
  { tab: 'insert', id: 'page-break', label: 'পেজ ব্রেক (নতুন পাতা)', kw: 'page break' },
  { tab: 'insert', id: 'header', label: 'হেডার (লেটারহেড, লোগো)', kw: 'header letterhead logo লেটারহেড' },
  { tab: 'insert', id: 'footer', label: 'ফুটার', kw: 'footer' },
  { tab: 'insert', id: 'page-numbers', label: 'পাতা নম্বর', kw: 'page number' },
  { tab: 'insert', id: 'symbols', label: 'চিহ্ন (৳, §, আনা-গণ্ডা)', kw: 'symbol' },
  { tab: 'insert', id: 'date', label: 'তারিখ', kw: 'date' },
  { tab: 'draw', id: 'draw-box', label: 'ড্রয়িং বক্স (নকশা আঁকা)', kw: 'draw sketch নকশা map' },
  { tab: 'design', id: 'watermark-menu', label: 'ওয়াটারমার্ক', kw: 'watermark' },
  { tab: 'design', id: 'pagecolor-menu', label: 'পাতার রং', kw: 'page color' },
  { tab: 'design', id: 'pageborder-menu', label: 'পাতার বর্ডার', kw: 'page border' },
  { tab: 'layout', id: 'paper', label: 'কাগজের মাপ (লিগ্যাল, ফোলিও, A4, খাম)', kw: 'paper size legal folio' },
  { tab: 'layout', id: 'margins', label: 'মার্জিন', kw: 'margin' },
  { tab: 'layout', id: 'landscape', label: 'আড়াআড়ি পাতা', kw: 'landscape orientation' },
  { tab: 'layout', id: 'line-numbers', label: 'লাইন নাম্বার', kw: 'line numbers' },
  { tab: 'references', id: 'fn-insert', label: 'ফুটনোট', kw: 'footnote' },
  { tab: 'references', id: 'toc-menu', label: 'সূচিপত্র', kw: 'table of contents toc index' },
  { tab: 'references', id: 'toa-menu', label: 'অথরিটির তালিকা (মামলা ও আইন)', kw: 'table of authorities citation DLR BLD' },
  { tab: 'mailings', id: 'envelope', label: 'খাম', kw: 'envelope' },
  { tab: 'mailings', id: 'merge-recipients', label: 'মেইল মার্জ', kw: 'mail merge letters many' },
  { tab: 'review', id: 'tc-toggle', label: 'ট্র্যাক চেঞ্জেস', kw: 'track changes revisions' },
  { tab: 'review', id: 'compare', label: 'দুই ড্রাফটের তুলনা', kw: 'compare difference' },
  { tab: 'review', id: 'spell-toggle', label: 'বানান যাচাই', kw: 'spelling spell check' },
  { tab: 'review', id: 'read-aloud', label: 'পড়ে শোনান', kw: 'read aloud speak' },
  { tab: 'review', id: 'translate', label: 'অনুবাদ', kw: 'translate english' },
  { tab: 'review', id: 'protect', label: 'এডিট বন্ধ (সুরক্ষা)', kw: 'protect restrict lock password' },
  { tab: 'insert', id: 'comment-add', label: 'কমেন্ট', kw: 'comment note মন্তব্য' },
  { tab: 'review', id: 'tools-find', label: 'খুঁজুন ও বদলান', kw: 'find replace search' },
  { tab: 'review', id: 'word-count', label: 'শব্দ গণনা', kw: 'word count' },
  { tab: 'review', id: 'ai', label: 'AI সহকারী', kw: 'ai claude gemini' },
  { tab: 'review', id: 'tools-dictionary', label: 'আইনি অভিধান', kw: 'law dictionary' },
  { tab: 'view', id: 'nav-pane', label: 'নেভিগেশন (শিরোনামের তালিকা)', kw: 'navigation headings outline' },
  { tab: 'view', id: 'focus-mode', label: 'ফোকাস (পুরো পর্দা)', kw: 'focus full screen' },
  { tab: 'view', id: 'read-mode', label: 'রিড মোড', kw: 'read mode' },
  { tab: 'view', id: 'ruler-toggle', label: 'রুলার', kw: 'ruler' },
  { tab: 'view', id: 'zoom', label: 'জুম', kw: 'zoom' },
];

export function findHelp(q: string, tabs: RibbonTab[], t: (s: string) => string): HelpItem[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const words = s.split(/\s+/);
  return HELP_ITEMS.filter((h) => tabs.includes(h.tab)).filter((h) => {
    const hay = (h.label + ' ' + t(h.label) + ' ' + (h.kw ?? '')).toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

