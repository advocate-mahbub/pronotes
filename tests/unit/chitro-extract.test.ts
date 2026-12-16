// decisions.md 237: ঘটনাচিত্র — a civil case's facts read from its papers by rules, each with its words (made-up papers)
import { describe, it, expect } from 'vitest';
import { datesIn, eventsOf, peopleOf, keysOf, kindOf, sentencesOf, fromBangla, nukta } from '../../apps-site/chitro/extract';

const PLAINT = `বিজ্ঞ সিনিয়র সহকারী জজ আদালত, সাভার, ঢাকা।
দেওয়ানী মোকদ্দমা নং ১২৩/২০২৪
১। মোঃ আব্দুল করিম, পিতা- মৃত রহিম উদ্দিন, সাং- বাইপাইল, থানা- আশুলিয়া, জেলা- ঢাকা।
..............বাদী।
বনাম
১। মোছাঃ রাশেদা বেগম, স্বামী- মোঃ কামাল হোসেন, সাং- জামগড়া, থানা- আশুলিয়া, জেলা- ঢাকা।
..............বিবাদী।
মোকদ্দমার বিবরণ:
১। নালিশী জমি সি.এস. খতিয়ান নং ১২০, এস.এ. খতিয়ান নং ২১৫, আর.এস. খতিয়ান নং ৪৫০, দাগ নং ৩১২, ৩১৩ মৌজা বাইপাইল।
২। বাদী ইং ১২/০৩/১৯৯৫ তারিখে ৪৫৬৭ নং সাফ কবলা দলিল মূলে ৫,০০,০০০/- টাকা পণে জমি খরিদ করেন।
৩। গত ১৫ই জানুয়ারি ২০২৪ তারিখে বিবাদী জোরপূর্বক জমিতে প্রবেশ করে। ১২ই বৈশাখ ১৪২৬ বাংলা তারিখে নামজারি হয়।
৪। বাদী Order 39 Rule 1 এবং সুনির্দিষ্ট প্রতিকার আইনের ৪২ ধারা মতে প্রতিকার চান।`;

describe('which paper it is', () => {
  it('by its name first, then its head; a written statement before the plaint it answers', () => {
    expect(kindOf('arzi.pdf', 'x')).toBe('other');
    expect(kindOf('আরজি.docx', '')).toBe('plaint');
    expect(kindOf('x.txt', PLAINT)).toBe('plaint');
    expect(kindOf('x.txt', 'বিবাদী পক্ষের লিখিত জবাব। আরজির ৩ দফা অসত্য।')).toBe('ws');
    expect(kindOf('x.txt', 'সাফ কবলা দলিল নং ৪৫৬৭')).toBe('deed');
    expect(kindOf('x.txt', 'আর.এস. খতিয়ান নং ৪৫০')).toBe('khatian');
    expect(kindOf('x.txt', 'Order No. 5 dated 10.02.2024')).toBe('order');
  });
});

describe('dates', () => {
  it('reads English, Bangla and Bangla-calendar dates, a month or a year alone, and no case number', () => {
    const d = (s: string) => datesIn(s).map((x) => `${x.iso}${x.approx ? '≈' : ''}`);
    expect(d('ইং ১২/০৩/১৯৯৫ তারিখে')).toEqual(['1995-03-12']);
    expect(d('on 12.3.95 and 2019-04-01')).toEqual(['1995-03-12', '2019-04-01']);
    expect(d('গত ১৫ই জানুয়ারি ২০২৪ তারিখে')).toEqual(['2024-01-15']);
    expect(d('on the 5th day of March, 2024 and on April 2, 2020')).toEqual(['2024-03-05', '2020-04-02']);
    expect(d('১২ই বৈশাখ ১৪২৬ বাংলা')).toEqual(['2019-04-25≈']);
    expect(d('মার্চ, ২০১৯ মাসে; ১৯৯৫ ইং সনে')).toEqual(['2019-03', '1995']);
    expect(d('দেওয়ানী মোকদ্দমা নং ১২৩/২০২৪; 31.02.2020')).toEqual([]);
    // the raw words, as written
    expect(datesIn('গত ১৫ই জানুয়ারি ২০২৪ তারিখে')[0].raw).toBe(nukta('১৫ই জানুয়ারি ২০২৪'));
  });
  it('converts the Bangla calendar as Bangladesh keeps it', () => {
    expect(fromBangla(1426, 1, 1)).toBe('2019-04-14');
    expect(fromBangla(1430, 10, 1)).toBe('2024-01-15');
    expect(fromBangla(1430, 12, 30)).toBe('2024-04-13');
  });
});

describe('events, people, references', () => {
  it('each dated sentence is an event, with its page; "No." and "Md." do not end a sentence', () => {
    expect(sentencesOf('Suit No. 5 was filed by Md. Karim on 1.1.2020. Then it ended.').map((s) => s.text)).toEqual(['Suit No. 5 was filed by Md. Karim on 1.1.2020.', 'Then it ended.']);
    const ev = eventsOf(['কিছু নেই।', PLAINT]);
    expect(ev.map((e) => e.date)).toEqual(['1995-03-12', '2024-01-15', '2019-04-25']);
    expect(ev[0]).toMatchObject({ page: 2, approx: false });
    expect(ev[0].text).toContain('সাফ কবলা দলিল মূলে');
    expect(ev[2].approx).toBe(true);
  });
  it('the parties with father or husband, address and side by বনাম', () => {
    const p = peopleOf([PLAINT], 'plaint');
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ name: 'মোঃ আব্দুল করিম', rel: 'পিতা', of: 'মৃত রহিম উদ্দিন', side: 'plaintiff' });
    expect(p[0].addr).toContain('বাইপাইল');
    expect(p[1]).toMatchObject({ name: nukta('মোছাঃ রাশেদা বেগম'), rel: 'স্বামী', side: 'defendant' });
    // the words after a person decide the side
    expect(peopleOf(['১। মোঃ সেলিম মিয়া, পিতা- জলিল মিয়া, সাং- ধামরাই ..........প্রতিবাদী'], 'petition')[0].side).toBe('defendant');
  });
  it('the references the papers name', () => {
    const k = keysOf([PLAINT]).map((x) => `${x.kind}: ${x.value}`);
    expect(k).toEqual(expect.arrayContaining([nukta('case: দেওয়ানী মোকদ্দমা 123/2024'), 'deed: 4567', 'dag: 312, 313', 'khatian: CS 120', 'khatian: SA 215', 'khatian: RS 450', 'mouza: বাইপাইল', 'law: Order 39 Rule 1', 'law: section 42', 'money: 5,00,000 টাকা']));
  });
});
