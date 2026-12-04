/**
 * Mailings (decisions.md 171): খাম (an envelope as a new draft) and মেইল মার্জ — recipients from the contacts or a
 * CSV file, «fields» in the draft, Preview Results, and Finish & Merge into new drafts. The recipients list is kept
 * only while the app is open; nothing of it is saved.
 */
import { useRef, useState } from 'react';
import type { Editor, JSONContent } from '@tiptap/core';
import { fieldText, mergeAll, mergeFieldsOf, mergeJson, mergeKey, type MergeRecord } from '../editor';
import { envelopePage, PAPERS, type PageSetup } from '../docx-export/page';
import { num, useT } from '../i18n';
import { load, save } from './prefs';
import { Popover } from './ui';
import { parseCsvRows, useContacts } from './contacts';
import { ContactBrowser, expandPick } from './ContactPicker';

type Btn = (label: React.ReactNode, title: string, on: boolean, run: () => void, id: string) => React.ReactNode;
type Group = (label: string, children: React.ReactNode, id?: string) => React.ReactNode;
type Say = (m: string, v?: Record<string, string>) => void;
export interface CreateOpts { page?: PageSetup; open?: boolean }
export interface MailExtras {
  title: string;
  page: PageSetup;
  /** a new draft with this content (opened unless open: false) */
  create: (title: string, content: JSONContent, opts?: CreateOpts) => Promise<void>;
}
export interface MergeState { source: string; fields: string[]; recs: MergeRecord[]; idx: number; preview: boolean }
const NONE: MergeState = { source: '', fields: [], recs: [], idx: 0, preview: false };
/** the contacts' fields, in the owner's words */
export const CONTACT_FIELDS = ['নাম', 'কোম্পানি', 'ফোন', 'ইমেইল'];
const MAX_DRAFTS = 50;

export function useMergeState() {
  const [ms, setMs] = useState<MergeState>(NONE);
  return { ms, setMs };
}

/** A CSV with a header row: the header names are the fields. */
export function recordsFromCsv(text: string): { fields: string[]; recs: MergeRecord[] } {
  const rows = parseCsvRows(text).filter((r) => r.some((c) => c.trim()));
  if (!rows.length) return { fields: [], recs: [] };
  const fields = rows[0].map((h, i) => h.trim() || `কলাম ${i + 1}`);
  const recs = rows.slice(1).map((r) => Object.fromEntries(fields.map((f, i) => [f, (r[i] ?? '').trim()])));
  return { fields, recs };
}

/** The envelope draft: the sender at the top left, the recipient lower down, from the middle. */
export function envelopeDoc(to: string, from: string, paper: 'env-10' | 'env-dl' | 'env-c5', nameField = 'নাম'): { content: JSONContent; page: PageSetup } {
  const page = envelopePage(paper);
  const textW = page.height - page.margins.left - page.margins.right; // landscape: the long side is across
  const lines = (s: string) => s.split('\n').map((l) => l.trimEnd());
  const para = (text: string, attrs?: Record<string, unknown>): JSONContent => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), content: text ? [{ type: 'text', text }] : [] });
  const sender = from.trim() ? lines(from.trim()).map((l) => para(l)) : [];
  const ind = Math.round(textW * 0.45);
  const rec = lines(to.trim() || fieldText(nameField)).map((l, i) => para(l, { indL: ind, ...(i === 0 ? { spBefore: sender.length ? 48 : 90 } : {}) }));
  return { content: { type: 'doc', content: [...sender, ...rec] }, page };
}

export function MailTools({ ed, btn, group, mx, mm, say }: { ed: Editor; btn: Btn; group: Group; mx: MailExtras; mm: ReturnType<typeof useMergeState>; say: Say }) {
  const { t, lang } = useT();
  const { contacts } = useContacts();
  const { ms, setMs } = mm;
  const file = useRef<HTMLInputElement>(null);
  const show = (s: MergeState) => {
    setMs(s);
    ed.view.dispatch(ed.state.tr.setMeta(mergeKey, { on: s.preview && s.recs.length > 0, rec: s.recs[s.idx] ?? null }));
  };
  const docFields = mergeFieldsOf(ed.state.doc);
  const fields = [...new Set([...ms.fields, ...docFields])];
  const finish = async (how: 'all' | 'each' | 'one') => {
    if (!ms.recs.length) return say('আগে প্রাপক বেছে নিন');
    const tpl = ed.getJSON();
    const name = (r: MergeRecord) => r[ms.fields[0]] || '';
    if (how === 'all') {
      await mx.create(t('{t} — মার্জ ({n} জন)', { t: mx.title, n: num(ms.recs.length, lang) }), mergeAll(tpl, ms.recs), { page: mx.page });
      return say('{n}টা কপি এক ড্রাফটে, প্রতিটা নতুন পাতায়', { n: num(ms.recs.length, lang) });
    }
    if (how === 'one') {
      const r = ms.recs[ms.idx];
      return mx.create(`${mx.title} — ${name(r)}`, mergeJson(tpl, r), { page: mx.page });
    }
    const list = ms.recs.slice(0, MAX_DRAFTS);
    for (const r of list) await mx.create(`${mx.title} — ${name(r)}`, mergeJson(tpl, r), { page: mx.page, open: false });
    say(ms.recs.length > MAX_DRAFTS ? 'প্রথম {n}টা আলাদা ড্রাফট হলো (একবারে এর বেশি নয়)' : '{n}টা আলাদা ড্রাফট হলো — তালিকায় আছে', { n: num(list.length, lang) });
  };
  return (
    <>
      {group(t('তৈরি'), (
        <Popover label={<span className="dz-lbl">✉ {t('খাম')}</span>} title={t('খাম: প্রাপক আর প্রেরকের ঠিকানা দিয়ে খামের মাপের নতুন ড্রাফট')} testid="envelope" className="tb wide">
          {(close) => <EnvelopeForm close={close} mx={mx} t={t} />}
        </Popover>
      ), 'g-create')}
      {group(t('মেইল মার্জ'), (
        <>
          <Popover label={<span className="dz-lbl">👥 {ms.source ? t('প্রাপক: {n} জন', { n: num(ms.recs.length, lang) }) : t('প্রাপক বাছাই')} ▾</span>} title={t('মেইল মার্জের প্রাপক: কন্টাক্টস থেকে, বা একটা CSV ফাইল (প্রথম সারিতে কলামের নাম)')} testid="merge-recipients" className="tb wide">
            {(close) => (
              <div className="menu cb-menu" data-testid="merge-recipients-menu">
                <button type="button" data-testid="merge-csv" onClick={() => file.current?.click()}>{t('CSV ফাইল থেকে…')}</button>
                {ms.source && <button type="button" data-testid="merge-clear" onClick={() => { show(NONE); close(); }}>{t('প্রাপক বাদ দিন')}</button>}
                <b className="toa-kind">{t('কন্টাক্টস থেকে')}</b>
                <ContactBrowser mode="pick" onPick={(pk) => {
                  const people = expandPick(pk, contacts);
                  const [fn, fc, fp, fe] = CONTACT_FIELDS.map((f) => t(f));
                  const recs = people.map((c) => ({ [fn]: c.name, [fc]: c.company ?? '', [fp]: c.phones[0] ?? '', [fe]: c.emails[0] ?? '' }));
                  show({ source: 'contacts', fields: [fn, fc, fp, fe], recs, idx: 0, preview: ms.preview });
                  close();
                  say('{n} জন প্রাপক', { n: num(recs.length, lang) });
                }} />
              </div>
            )}
          </Popover>
          <input ref={file} type="file" accept=".csv,text/csv" hidden data-testid="merge-csv-file" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            const { fields: fs, recs } = recordsFromCsv(await f.text());
            if (!recs.length) return say('ফাইলে কোনো সারি পাওয়া গেল না (প্রথম সারিতে কলামের নাম লাগবে)');
            show({ source: f.name, fields: fs, recs, idx: 0, preview: ms.preview });
            say('{n} জন প্রাপক', { n: num(recs.length, lang) });
          }} />
          <Popover label={<span className="dz-lbl">«» {t('ফিল্ড')} ▾</span>} title={t('মার্জ ফিল্ড: ক্যারেটে «নাম» এর মতো ফিল্ড বসান; মার্জের সময় প্রত্যেকের তথ্য বসবে')} testid="merge-field" className="tb wide">
            {(close) => <FieldMenu fields={fields} close={close} insert={(f) => ed.chain().focus().insertContent(fieldText(f)).run()} t={t} />}
          </Popover>
        </>
      ), 'g-merge')}
      {group(t('ফলাফল'), (
        <>
          {btn(<span className="dz-lbl">👁 {t('ফলাফল দেখুন')}</span>, t('ফলাফল দেখুন: ফিল্ডের জায়গায় একজন প্রাপকের তথ্য (ড্রাফট বদলায় না)'), ms.preview, () => {
            if (!ms.recs.length) return say('আগে প্রাপক বেছে নিন');
            show({ ...ms, preview: !ms.preview });
          }, 'merge-preview')}
          {btn('◀', t('আগের প্রাপক'), false, () => show({ ...ms, idx: Math.max(0, ms.idx - 1) }), 'merge-prev')}
          <span className="pic-size" data-testid="merge-idx">{ms.recs.length ? `${num(ms.idx + 1, lang)}/${num(ms.recs.length, lang)}` : '–'}</span>
          {btn('▶', t('পরের প্রাপক'), false, () => show({ ...ms, idx: Math.min(ms.recs.length - 1, ms.idx + 1) }), 'merge-next')}
        </>
      ), 'g-preview')}
      {group(t('শেষ'), (
        <Popover label={<span className="dz-lbl">⇶ {t('মার্জ করুন')} ▾</span>} title={t('শেষ ও মার্জ: প্রত্যেক প্রাপকের কপি নতুন ড্রাফটে (এই ড্রাফট বদলায় না)')} testid="merge-finish" className="tb wide">
          {(close) => (
            <div className="menu" data-testid="merge-finish-menu">
              <button type="button" data-testid="merge-all" onClick={() => { close(); void finish('all'); }}>{t('সব এক ড্রাফটে (প্রত্যেকে নতুন পাতায়)')}</button>
              <button type="button" data-testid="merge-each" onClick={() => { close(); void finish('each'); }}>{t('প্রত্যেকের আলাদা ড্রাফট')}</button>
              <button type="button" data-testid="merge-one" onClick={() => { close(); void finish('one'); }}>{t('শুধু এখন দেখানো প্রাপক')}</button>
            </div>
          )}
        </Popover>
      ), 'g-finish')}
    </>
  );
}

function FieldMenu({ fields, close, insert, t }: { fields: string[]; close: () => void; insert: (f: string) => void; t: (s: string) => string }) {
  const [own, setOwn] = useState('');
  return (
    <div className="menu" data-testid="merge-field-menu">
      {(fields.length ? fields : CONTACT_FIELDS.map((f) => t(f))).map((f) => <button key={f} type="button" data-testid="merge-field-item" onPointerDown={(e) => e.preventDefault()} onClick={() => { insert(f); close(); }}>{fieldText(f)}</button>)}
      <form className="link-row" onSubmit={(e) => { e.preventDefault(); const f = own.trim().replace(/[«»]/g, ''); if (f) { insert(f); close(); } }}>
        <input className="sel" data-testid="merge-field-own" placeholder={t('নতুন ফিল্ডের নাম')} value={own} onChange={(e) => setOwn(e.target.value)} />
        <button type="submit" className="btn small">{t('বসান')}</button>
      </form>
    </div>
  );
}

function EnvelopeForm({ close, mx, t }: { close: () => void; mx: MailExtras; t: (s: string, v?: Record<string, string | number>) => string }) {
  const [to, setTo] = useState('');
  const [from, setFrom] = useState<string>(() => load('device.returnAddress', ''));
  const [paper, setPaper] = useState<'env-10' | 'env-dl' | 'env-c5'>(() => load('device.envelope', 'env-10'));
  return (
    <form className="menu link-form envelope-form" data-testid="envelope-form" onSubmit={async (e) => {
      e.preventDefault();
      save('device.returnAddress', from);
      save('device.envelope', paper);
      const { content, page } = envelopeDoc(to, from, paper, t('নাম'));
      close();
      await mx.create(t('খাম — {n}', { n: to.trim().split('\n')[0] || t('মার্জ') }), content, { page });
    }}>
      <label>{t('প্রাপক')}<textarea className="sel" rows={4} data-testid="envelope-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder={t('নাম, ঠিকানা — বা মার্জের জন্য «নাম»')} /></label>
      <label>{t('প্রেরক (এই ডিভাইসে মনে থাকে)')}<textarea className="sel" rows={3} data-testid="envelope-from" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label>{t('খামের মাপ')}
        <select className="sel" data-testid="envelope-size" value={paper} onChange={(e) => setPaper(e.target.value as typeof paper)}>
          {(['env-10', 'env-dl', 'env-c5'] as const).map((id) => <option key={id} value={id}>{t(PAPERS[id].label)}</option>)}
        </select>
      </label>
      <small className="muted">{t('প্রাপকের ঘরে «নাম» এর মতো ফিল্ড দিলে, খামটা খুলে মেইল মার্জ করে সবার খাম একসাথে বানানো যায়।')}</small>
      <div className="link-row"><button type="submit" className="btn small primary" data-testid="envelope-make">{t('খাম তৈরি')}</button></div>
    </form>
  );
}
