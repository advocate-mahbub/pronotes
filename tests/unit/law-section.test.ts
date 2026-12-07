import { describe, it, expect } from 'vitest';
import { sectionAsk } from '../../apps-site/laws/section';
// @ts-expect-error plain JS module of the Worker
import { sectionsOf, findSection, sectionKey, handle, handleFull, bdlaws } from '../../worker/court/src/law-section.js';

// decisions.md 193: "498, Penal Code" opens section 498 itself
describe('a section search, as typed', () => {
  it('splits the section and the law, in any order and either language', () => {
    expect(sectionAsk('498, penal code')).toEqual({ section: '498', law: 'penal code' });
    expect(sectionAsk('দণ্ডবিধি ৪৯৮')).toEqual({ section: '498', law: 'দণ্ডবিধি' });
    expect(sectionAsk('৪৯৮ ধারা দণ্ডবিধি')).toEqual({ section: '498', law: 'দণ্ডবিধি' });
    expect(sectionAsk('ধারা ৩০২, দণ্ডবিধি')).toEqual({ section: '302', law: 'দণ্ডবিধি' });
    expect(sectionAsk('CrPC s. 498A')).toEqual({ section: '498A', law: 'CrPC' });
    expect(sectionAsk('অনুচ্ছেদ ১০২ সংবিধান')).toEqual({ section: '102', law: 'সংবিধান' });
    expect(sectionAsk('Article 102 Constitution')).toEqual({ section: '102', law: 'Constitution' });
    expect(sectionAsk('৪৯৮ক দণ্ডবিধি')).toEqual({ section: '498ক', law: 'দণ্ডবিধি' });
  });
  it('a year is not a section; a name or a year alone is a plain search', () => {
    expect(sectionAsk('Penal Code 1860 498')).toEqual({ section: '498', law: 'Penal Code 1860' });
    expect(sectionAsk('পারিবারিক আদালত আইন ২০২৩')).toBeNull();
    expect(sectionAsk('penal code')).toBeNull();
    expect(sectionAsk('1860')).toBeNull();
    expect(sectionAsk('498')).toBeNull();
  });
});

const PAGE = `<table><tr><td><a href="https://bdlaws.minlaw.gov.bd/act-11/section-3534.html">497. Adultery</a></td></tr>
<tr><td><a href="/act-11/section-3535.html"> 498. Enticing or taking away or detaining with criminal intent a married woman</a></td></tr>
<tr><td><a href="https://bdlaws.minlaw.gov.bd/act-11/section-9999.html">498A. Something added</a></td></tr></table>`;
const BNPAGE = `<a href="https://bdlaws.minlaw.gov.bd/act-1747/section-59840.html">১। সংক্ষিপ্ত শিরোনাম ও প্রবর্তন</a>
<a href="https://bdlaws.minlaw.gov.bd/act-1747/section-59841.html">২। সংজ্ঞা</a>`;
describe('the Worker finds the section on the law’s page', () => {
  it('English and Bangla numbering', () => {
    expect(sectionKey('৪৯৮ক।')).toBe('498ক');
    expect(sectionsOf(PAGE, 11)).toHaveLength(3);
    expect(findSection(PAGE, 11, '498')).toMatchObject({ url: 'https://bdlaws.minlaw.gov.bd/act-11/section-3535.html' });
    expect(findSection(PAGE, 11, '498a').url).toContain('section-9999');
    expect(findSection(BNPAGE, 1747, '২')).toMatchObject({ url: 'https://bdlaws.minlaw.gov.bd/act-1747/section-59841.html', title: '২। সংজ্ঞা' });
    expect(findSection(PAGE, 11, '500')).toBeNull();
    expect(findSection(PAGE, 12, '498')).toBeNull(); // another law's links are not this law's
  });
  // decisions.md 194: links written relative to the page, or with http
  it('reads links however they are written', () => {
    expect(findSection('<a class=x href=act-11/section-3535.html>498. Enticing</a>', 11, '498')?.url).toBe('https://bdlaws.minlaw.gov.bd/act-11/section-3535.html');
    const rel = `<a href='act-11/section-3535.html'>498. Enticing</a><a href="http://bdlaws.minlaw.gov.bd/act-11/section-3536.html?lang=en">499. Defamation</a>`;
    expect(findSection(rel, 11, '498')?.url).toBe('https://bdlaws.minlaw.gov.bd/act-11/section-3535.html');
    expect(findSection(rel, 11, '499')?.url).toBe('https://bdlaws.minlaw.gov.bd/act-11/section-3536.html');
  });
  it('says why a section was not found', async () => {
    const json = (b: unknown, status = 200) => ({ b, status });
    const u = new URL('https://w.test/law/section?act=11&s=498');
    expect(await handle(new Request('https://w.test'), u, json, async () => ({ ok: false, status: 403, text: async () => '' }))).toMatchObject({ status: 200, b: { found: false, why: 'bdlaws answered 403' } });
    expect(await handle(new Request('https://w.test'), u, json, async () => { throw new Error('timeout'); })).toMatchObject({ status: 200, b: { found: false, why: expect.stringContaining('did not answer') } });
    expect(await handle(new Request('https://w.test'), u, json, async () => ({ ok: true, status: 200, text: async () => '<p>nothing</p>' }))).toMatchObject({ status: 200, b: { found: false, why: "no section links on the law's page", links: 0 } });
  });
  it('answers with the link, redirects with go=1, and falls back to the law’s page', async () => {
    const asked: string[] = [];
    const get = async (u: string) => { asked.push(u); return { ok: true, text: async () => PAGE }; };
    const json = (b: unknown, status = 200) => ({ b, status });
    const u = (q: string) => new URL('https://w.test/law/section?' + q);
    expect(await handle(new Request('https://w.test'), u('act=11&s=498'), json, get)).toMatchObject({ status: 200, b: { url: 'https://bdlaws.minlaw.gov.bd/act-11/section-3535.html' } });
    expect(asked).toEqual(['https://bdlaws.minlaw.gov.bd/act-11.html']);
    const r = await handle(new Request('https://w.test'), u('act=11&s=498&go=1'), json, get);
    expect(r.status).toBe(302);
    expect(r.headers.get('Location')).toBe('https://bdlaws.minlaw.gov.bd/act-11/section-3535.html');
    const miss = await handle(new Request('https://w.test'), u('act=11&s=777&go=1'), json, get);
    expect(miss.headers.get('Location')).toBe('https://bdlaws.minlaw.gov.bd/act-11.html');
    expect(await handle(new Request('https://w.test'), u('act=x&s=498'), json, get)).toMatchObject({ status: 400 });
    expect(await handle(new Request('https://w.test'), u('act=11&s=../../x'), json, get)).toMatchObject({ status: 400 });
  });
});

// decisions.md 202: bdlaws' https fails Cloudflare's handshake (525): the plain address is asked, a redirect not followed
describe('reading bdlaws from the Worker', () => {
  it('asks http:// when https:// fails the handshake', async () => {
    const asked: string[] = [];
    const get = async (u: string, init?: { redirect?: string }) => {
      asked.push(u + (init?.redirect ? ' ' + init.redirect : ''));
      return u.startsWith('https:') ? { ok: false, status: 525 } : { ok: true, status: 200 };
    };
    expect((await bdlaws('https://bdlaws.minlaw.gov.bd/act-11.html', {}, get)).ok).toBe(true);
    expect(asked).toEqual(['https://bdlaws.minlaw.gov.bd/act-11.html', 'http://bdlaws.minlaw.gov.bd/act-11.html manual']);
  });
  it('keeps a real answer from https, and the first failure when http fails too', async () => {
    const asked: string[] = [];
    const nf = async (u: string) => { asked.push(u); return { ok: false, status: 404 }; };
    expect((await bdlaws('https://bdlaws.minlaw.gov.bd/act-1.html', {}, nf)).status).toBe(404);
    expect(asked).toHaveLength(1);
    const both = async (u: string) => (u.startsWith('https:') ? { ok: false, status: 525 } : { ok: false, status: 301 });
    expect((await bdlaws('https://bdlaws.minlaw.gov.bd/act-1.html', {}, both)).status).toBe(525);
  });
});

// decisions.md 204: bdlaws down altogether: archive.org's copy, and no reader left waiting
describe('when bdlaws is down', () => {
  const PAGE = '<a href="/act-11/section-3535.html">498. Enticing or taking away</a><a href="/act-11/section-3536.html">499. Defamation</a>';
  const down = async (u: string) => {
    if (u.startsWith('https://web.archive.org/web/2026id_/')) return { ok: true, status: 200, text: async () => PAGE };
    throw new Error('timed out');
  };
  const json = (b: unknown, status: number) => ({ b, status });
  const u = (q: string) => new URL('https://w.test/law/section?' + q);
  it('a section opens from archive.org’s copy', async () => {
    const r = await handle(new Request('https://w.test'), u('act=11&s=498'), json, down) as { b: { url: string; archived: boolean } };
    expect(r.b.url).toBe('https://web.archive.org/web/2026/https://bdlaws.minlaw.gov.bd/act-11/section-3535.html');
    expect(r.b.archived).toBe(true);
  });
  it('with no copy either, the law’s archive.org address and the reason', async () => {
    const none = async () => { throw new Error('timed out'); };
    const r = await handle(new Request('https://w.test'), u('act=11&s=498'), json, none) as { b: { found: boolean; why: string; law: string } };
    expect(r.b).toMatchObject({ found: false, law: 'https://web.archive.org/web/2026/https://bdlaws.minlaw.gov.bd/act-11.html' });
    expect(r.b.why).toMatch(/did not answer/);
    const f = await handleFull(new URL('https://w.test/law/full?act=11'), json, none) as { b: { error: string; law: string } };
    expect(f.b.law).toMatch(/^https:\/\/web\.archive\.org\//);
  });
  it('every try has a time limit', async () => {
    const seen: (AbortSignal | undefined)[] = [];
    await bdlaws('https://bdlaws.minlaw.gov.bd/act-1.html', {}, async (_u: string, init?: { signal?: AbortSignal }) => { seen.push(init?.signal); throw new Error('x'); }).catch(() => {});
    expect(seen).toHaveLength(3);
    expect(seen.every((s) => s instanceof AbortSignal)).toBe(true);
  });
});
