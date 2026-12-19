// decisions.md 240: ঘটনাচিত্র step two — the plaint against the written statement, and the issues (made-up papers)
import { describe, it, expect } from 'vitest';
import { parasOf, saidOf, compare, numbers, issueOf } from '../../apps-site/chitro/compare';
import { draft } from '../../apps-site/chitro/issues';
import type { CaseRec } from '../../apps-site/chitro/db';
import { keysOf } from '../../apps-site/chitro/extract';

const PLAINT = `দেওয়ানী মোকদ্দমা নং ১২৩/২০২৪
১। মোঃ আব্দুল করিম, পিতা- মৃত রহিম উদ্দিন
..............বাদী।
বনাম
১। মোছাঃ রাশেদা বেগম, স্বামী- মোঃ কামাল হোসেন
২। মোঃ জামাল, পিতা- কামাল
..............বিবাদী।
মোকদ্দমার বিবরণ:
১। বাদী একজন শান্তিপ্রিয় নাগরিক এবং নালিশী জমির মালিক।
২। বাদী ইং ১২/০৩/১৯৯৫ তারিখে ৪৫৬৭ নং সাফ কবলা দলিল মূলে জমি খরিদ করেন
এবং দখলে আছেন।
৩। আর.এস. খতিয়ান বাদীর নামে প্রস্তুত হয়।
৪। গত ১৫ই জানুয়ারি ২০২৪ তারিখে বিবাদী জোরপূর্বক জমিতে প্রবেশ করে।
৫। নালিশের কারণ ১৫/০১/২০২৪ তারিখে উদ্ভব হয়।
৬। বাদী নিম্নলিখিত প্রতিকার প্রার্থনা করেন।`;
const WS = `বিবাদী পক্ষের লিখিত জবাব
১। আরজির ১ দফা সত্য।
২। আরজির ২ ও ৩ নং দফার বক্তব্য অসত্য ও বানোয়াট; ৪ দফার বিষয় বিবাদীর জ্ঞাত নহে।
৩। ইহা সত্য নহে যে আরজির ৫ দফা মতে নালিশের কারণ উদ্ভব হয়েছে।`;

describe('the plaint against the written statement', () => {
  it('the plaint’s own paragraphs, not the cause title’s numbered parties; a paragraph over two lines is one', () => {
    const p = parasOf([PLAINT]);
    expect(p.map((x) => x.no)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(p[1].text).toContain('এবং দখলে আছেন');
  });
  it('paragraph numbers, ranges opened', () => {
    expect(numbers('১ হইতে ৩ ও ৬(ক)')).toEqual(['1', '2', '3', '6(ক)']);
    expect(numbers('1-4, 7')).toEqual(['1', '2', '3', '4', '7']);
  });
  it('what the written statement says of each: admitted, denied (also "সত্য নহে যে"), not known, nothing', () => {
    const rows = compare(parasOf([PLAINT]), saidOf([WS]));
    expect(rows.map((r) => `${r.no} ${r.stance}`)).toEqual(['1 admitted', '2 denied', '3 denied', '4 unknown', '5 denied', '6 silent']);
    expect(rows[1].said[0].quote).toContain('অসত্য ও বানোয়াট');
    // English
    const en = compare([{ no: '1', text: 'a', page: 1 }, { no: '2', text: 'b', page: 1 }, { no: '3', text: 'c', page: 1 }], saidOf(['That the statements made in paragraphs 1 and 2 of the plaint are denied. Paragraph 3 is admitted.']));
    expect(en.map((r) => r.stance)).toEqual(['denied', 'denied', 'admitted']);
  });
  it('an issue for each paragraph denied or not known, after the usual ones; the papers it names put as proof; run again, only what is new', () => {
    const c: CaseRec = { id: 'c', name: 'x', kind: 'civil', at: '', edited: '', events: [], people: [],
      papers: [{ id: 'p1', name: 'arzi', kind: 'plaint', pages: [PLAINT], scanned: false, at: '' }, { id: 'w1', name: 'jobab', kind: 'ws', pages: [WS], scanned: false, at: '' }, { id: 'd1', name: 'deed', kind: 'deed', pages: ['দলিল নং ৪৫৬৭'], scanned: false, at: '' }],
      keys: [...keysOf(['দলিল নং ৪৫৬৭']).map((k) => ({ ...k, id: 'k', paper: 'd1' }))] };
    expect(draft(c, false)).toBe(9);
    expect(c.issues!.slice(5).map((i) => i.para)).toEqual(['2', '3', '4', '5']);
    expect(c.issues![5].text).toMatch(/^আরজির ২ দফায় বর্ণিত “বাদী ইং/);
    expect(c.issues![5].p).toEqual(['d1']);
    expect(draft(c, false)).toBe(0);
    expect(issueOf({ no: '4', text: 'The defendant entered the land.', page: 1, stance: 'denied', said: [] }, true)).toBe('Is it true, as said in paragraph 4 of the plaint, that “The defendant entered the land.”?');
  });
});
