import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { parsePortal } from '../../worker/court/src/news/parse.js';
// @ts-expect-error plain JS module of the Worker
import { isLegal, topicsOf } from '../../worker/court/src/news/legal.js';
// @ts-expect-error plain JS module of the Worker
import { run } from '../../worker/court/src/news/index.js';

// decisions.md 189: the Law and Justice Division's notice board (shaped like the real one; made-up rows)
const BOARD = `<table><tr><th>নং</th><th>শিরোনাম</th><th>ফাইল সমূহ</th><th>ইমেজ</th><th>প্রকাশের তারিখ</th><th>কার্যকলাপ</th></tr><tr></tr>
<tr><td>১</td><td>বদলি ও পদায়ন: ১২ জন যুগ্ম জেলা জজ</td><td><a href="https://store.test/a.pdf">https://store.test/a.pdf</a></td><td><a href="https://store.test/a.jpg"><img src="https://store.test/a.jpg"></a></td><td>০৩-১২-২০২৬</td><td><a href="/pages/notices/বদলি-ও-পদায়ন-abc">দেখুন</a></td></tr>
<tr><td>২</td><td>বিদেশ ভ্রমণ [অনুমতি]: একজন কর্মকর্তা</td><td><a href="https://store.test/b.pdf">b</a></td><td></td><td>০৩-১২-২০২৬</td><td><a href="/pages/notices/বিদেশ-ভ্রমণ-def">দেখুন</a></td></tr>
<tr><td>৩</td><td>সুপ্রিম কোর্টের অবকাশকালীন ছুটির তালিকা</td><td><a href="https://store.test/c.pdf">c</a></td><td></td><td>০২-১২-২০২৬</td><td><a href="/pages/notices/ছুটি-ghi">দেখুন</a></td></tr></table>`;

describe('the courts’ own notice boards', () => {
  it('reads the portal table: title, its page, its PDF, the day in Bangla digits', () => {
    const r = parsePortal(BOARD, 'https://lawjusticediv.gov.bd/site/view/notices');
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ t: 'বদলি ও পদায়ন: ১২ জন যুগ্ম জেলা জজ', f: 'https://store.test/a.pdf', d: '2026-12-03' });
    expect(decodeURI(r[0].u)).toBe('https://lawjusticediv.gov.bd/pages/notices/বদলি-ও-পদায়ন-abc');
  });
  it('tags transfers and holidays, but those words alone do not make news legal', () => {
    expect(topicsOf('১২ জন যুগ্ম জেলা জজ বদলি')).toContain('transfer');
    expect(topicsOf('সুপ্রিম কোর্টের অবকাশকালীন ছুটি')).toEqual(expect.arrayContaining(['hc', 'holiday']));
    expect(isLegal('ঈদের ছুটি শুরু')).toBe(false);
    expect(isLegal('পুলিশ সুপার বদলি')).toBe(false);
  });
  it('a run keeps the board’s notices as court notices, without one officer’s routine papers', async () => {
    const m = new Map<string, string>();
    const kv = { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } };
    await run({ WATCH: kv }, Date.parse('2026-12-05T12:00:00Z'), { get: async (u: string) => { if (u === 'https://lawjusticediv.gov.bd/site/view/notices') return BOARD; throw new Error('HTTP 404'); } });
    const items = JSON.parse(m.get('news:items')!);
    expect(items.map((x: { t: string }) => x.t).sort()).toEqual(['বদলি ও পদায়ন: ১২ জন যুগ্ম জেলা জজ', 'সুপ্রিম কোর্টের অবকাশকালীন ছুটির তালিকা'].sort());
    expect(items[0]).toMatchObject({ g: 'court', s: 'lawjustice' });
    expect(items.find((x: { t: string }) => x.t.startsWith('বদলি')).k).toContain('transfer');
  });
});

// decisions.md 190: a post shared from Facebook or LinkedIn comes to the inbox, waits, is published, is archived
// @ts-expect-error plain JS module of the Worker
import { handle } from '../../worker/court/src/news/index.js';
// @ts-expect-error plain JS module of the Worker
import { archiveRound } from '../../worker/court/src/news/archive.js';

describe('shared posts', () => {
  it('the link is found in the text, the post waits, is published with its link, and its words are archived without opening Facebook', async () => {
    const m = new Map<string, string>();
    const kv = { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } };
    const json = (b: unknown, status = 200) => ({ b, status });
    const call = (path: string, body: unknown, key: string) => handle(new Request('https://w.test' + path, { method: path === '/news/admin' && body === undefined ? 'GET' : 'POST', headers: { Authorization: 'Bearer ' + key }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }),
      { WATCH: kv, ADMIN_KEY: 'k', NEWS_INBOX_KEY: 'in' }, new URL('https://w.test' + path), json, json, async (a: string, b: string) => a === b);
    await call('/news/inbox', { text: 'ঢাকা আইনজীবী সমিতির জরুরি সভা আগামীকাল https://www.facebook.com/dhakabar/posts/123 ' }, 'in');
    await call('/news/inbox', { text: '', url: 'https://www.linkedin.com/posts/x-1' }, 'in');
    const pend = (await call('/news/admin', undefined, 'k')).b.pending;
    expect(pend[1]).toMatchObject({ u: 'https://www.facebook.com/dhakabar/posts/123', from: 'facebook.com' });
    expect(pend[0]).toMatchObject({ x: '', u: 'https://www.linkedin.com/posts/x-1', from: 'linkedin.com' });
    await call('/news/admin', { op: 'approve', id: pend[1].id, item: { t: 'ঢাকা বারের জরুরি সভা', g: 'bar' } }, 'k');
    const items = JSON.parse(m.get('news:items')!);
    expect(items[0]).toMatchObject({ t: 'ঢাকা বারের জরুরি সভা', g: 'bar', s: 'mine', u: 'https://www.facebook.com/dhakabar/posts/123' });
    const store = new Map<string, string>();
    const bucket = { put: async (k: string, v: string) => { store.set(k, v); }, get: async () => null };
    const opened: string[] = [];
    await archiveRound({ ARCHIVE: bucket }, items, Date.now(), { get: async (u: string) => { opened.push(u); return ''; } });
    expect(opened).toEqual([]);
    expect([...store.values()].find((v) => v.includes('জরুরি সভা আগামীকাল'))).toBeTruthy();
  });
});
