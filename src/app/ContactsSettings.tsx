/**
 * Settings → অ্যাপ → কন্টাক্টস (decisions.md 161): add people by hand or from CSV files (each file a list under
 * its own name, e.g. "ঢাকা বার"), rename or delete a list, make groups, edit or delete anyone.
 */
import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { ContactBrowser } from './ContactPicker';
import { loadMyCard, saveMyCard, type MyCard } from './SendBar';
import { addContacts, bookFromFile, books, clearContacts, MY_BOOK, parseContactsFile, removeBook, renameBook, updateContact, useContacts, type Contact, type ContactInput } from './contacts';

const many = (s: string) => s.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);

function ContactForm({ edit, onDone, booksHave }: { edit: Contact | null; onDone: (m: string) => void; booksHave: string[] }) {
  const { t } = useT();
  const [name, setName] = useState(edit?.name ?? '');
  const [company, setCompany] = useState(edit?.company ?? '');
  // one box for each number and e-mail, as a phone's contact card has (decisions.md 173)
  const [phones, setPhones] = useState<string[]>(edit?.phones.length ? edit.phones : ['']);
  const [emails, setEmails] = useState<string[]>(edit?.emails.length ? edit.emails : ['']);
  const [wa, setWa] = useState<'' | 'yes' | 'no'>(edit?.wa ?? '');
  const [book, setBook] = useState(edit?.book ?? MY_BOOK);
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []);
  const list = (items: string[], set: (v: string[]) => void, kind: 'phone' | 'mail') => (
    <div className="cs-multi">
      {items.map((v, i) => (
        <div key={i} className="cs-line">
          <input className="sel" data-testid={kind === 'phone' ? 'cs-phone' : 'cs-email'} inputMode={kind === 'phone' ? 'tel' : 'email'} type={kind === 'phone' ? 'tel' : 'email'}
            autoComplete="off" value={v} placeholder={kind === 'phone' ? '01711-000000' : 'name@example.com'}
            onChange={(e) => set(items.map((x, j) => (j === i ? e.target.value : x)))} />
          {items.length > 1 && <button type="button" className="tb" aria-label={t('বাদ দিন')} title={t('বাদ দিন')} onClick={() => set(items.filter((_, j) => j !== i))}>✕</button>}
        </div>
      ))}
      <button type="button" className="btn small" data-testid={kind === 'phone' ? 'cs-phone-add' : 'cs-email-add'} onClick={() => set([...items, ''])}>＋ {t(kind === 'phone' ? 'আরেকটা নম্বর' : 'আরেকটা ইমেইল')}</button>
    </div>
  );
  return (
    <form ref={box} className="cs-form" data-testid="cs-form" onSubmit={async (e) => {
      e.preventDefault();
      const ph = phones.flatMap(many), em = emails.flatMap(many).map((x) => x.toLowerCase());
      const c: ContactInput = { name: name.trim() || ph[0] || em[0] || '', ...(company.trim() ? { company: company.trim() } : {}), phones: ph, emails: em };
      if (!c.name) return;
      if (edit) {
        const { wa: _w, ...rest } = edit; void _w;
        await updateContact({ ...rest, ...c, company: c.company, book: book.trim() || MY_BOOK, ...(wa ? { wa } : {}) });
        onDone('কন্টাক্ট বদলানো হলো');
      } else { await addContacts([c], book); onDone('কন্টাক্ট যোগ হলো'); }
    }}>
      <h4 className="sub-h">{t(edit ? 'কন্টাক্ট এডিট' : 'নতুন কন্টাক্ট')}</h4>
      <label>{t('নাম')}<input className="sel" data-testid="cs-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <label>{t('কোম্পানি / চেম্বার')}<input className="sel" data-testid="cs-company" value={company} onChange={(e) => setCompany(e.target.value)} /></label>
      <div className="cs-field"><span>{t('নম্বর')}</span>{list(phones, setPhones, 'phone')}</div>
      {edit && (
        <label>WhatsApp
          <select className="sel" data-testid="cs-wa" value={wa} onChange={(e) => setWa(e.target.value as typeof wa)}>
            <option value="">{t('জানা নেই (?)')}</option>
            <option value="yes">{t('আছে (✓)')}</option>
            <option value="no">{t('নেই (✗) — WhatsApp-এ পাঠানো হবে না')}</option>
          </select>
        </label>
      )}
      <div className="cs-field"><span>{t('ইমেইল')}</span>{list(emails, setEmails, 'mail')}</div>
      <label>{t('তালিকা')}<input className="sel" data-testid="cs-book" list="cs-books" value={book} onChange={(e) => setBook(e.target.value)} /></label>
      <datalist id="cs-books">{booksHave.map((b) => <option key={b} value={b} />)}</datalist>
      <div className="row">
        <button type="submit" className="btn primary" data-testid="cs-save">{t(edit ? 'রাখুন' : 'যোগ করুন')}</button>
        <button type="button" className="btn" onClick={() => onDone('')}>{t('বাতিল')}</button>
      </div>
    </form>
  );
}

/** The owner's own card: added to messages on request so people can save the number (decisions.md 173). */
function MyCardForm() {
  const { t } = useT();
  const [c, setC] = useState<MyCard>(loadMyCard);
  const [saved, setSaved] = useState(false);
  const f = (k: 'name' | 'company' | 'phone' | 'email' | 'address', label: string, mode?: 'tel' | 'email') => (
    <label>{t(label)}<input className="sel" data-testid={'mycard-' + k} inputMode={mode} value={c[k] ?? ''} onChange={(e) => { setC({ ...c, [k]: e.target.value }); setSaved(false); }} /></label>
  );
  return (
    <details className="cs-mycard" data-testid="mycard">
      <summary>🪪 {t('আমার কার্ড')} <small className="muted">{c.name || c.phone ? [c.name, c.phone].filter(Boolean).join(' · ') : t('এখনো লেখা হয়নি')}</small></summary>
      <form className="cs-form" onSubmit={(e) => { e.preventDefault(); saveMyCard(c); setSaved(true); }}>
        {f('name', 'নাম')}{f('company', 'চেম্বার / প্রতিষ্ঠান')}{f('phone', 'নম্বর', 'tel')}{f('email', 'ইমেইল', 'email')}{f('address', 'চেম্বারের ঠিকানা (হেডার/ফুটারের জন্য)')}
        <small className="muted">{t('মেইলিং-এ “🪪 আমার কার্ড” চালু থাকলে মেসেজের শেষে এটা যায়, যেন প্রাপক আপনার নম্বর সেভ করেন — তখন WhatsApp আপনাকে অচেনা নম্বর দেখায় না। এটা শুধু এই ডিভাইসে থাকে।')}</small>
        <div className="row"><button type="submit" className="btn primary" data-testid="mycard-save">{t('রাখুন')}</button>{saved && <span className="muted">✓</span>}</div>
      </form>
    </details>
  );
}

export function ContactsSettings() {
  const { t } = useT();
  const { contacts, groups } = useContacts();
  const lists = books(contacts);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState<{ edit: Contact | null } | null>(null);
  const [file, setFile] = useState<{ name: string; people: ContactInput[] } | null>(null);
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null);
  const [sure, setSure] = useState(false);
  const fileIn = useRef<HTMLInputElement>(null);
  const say = (m: string, v?: Record<string, string | number>) => setMsg(m ? t(m, v) : '');
  return (
    <div className="cs" data-testid="contacts-settings">
      <p className="muted" data-testid="cs-summary">{t('{n} জন, {b}টা তালিকা, {g}টা গ্রুপ — এই ডিভাইসে। ব্যাকআপে যায় শুধু “কন্টাক্টও রাখুন” চালু থাকলে।', { n: contacts.length, b: lists.length, g: groups.length })}</p>
      <MyCardForm />
      <div className="row">
        <button type="button" className="btn small" data-testid="cs-add" onClick={() => setForm({ edit: null })}>＋ {t('নতুন কন্টাক্ট')}</button>
        <button type="button" className="btn small" data-testid="cs-import" onClick={() => fileIn.current?.click()}>⤒ {t('CSV বা .vcf থেকে যোগ করুন…')}</button>
        <input ref={fileIn} type="file" accept=".csv,.vcf,text/csv,text/vcard,text/x-vcard" hidden data-testid="cs-file" onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const people = parseContactsFile(f.name, await f.text());
          if (!people.length) return say('এই ফাইলে কোনো কন্টাক্ট পাওয়া গেল না');
          setFile({ name: bookFromFile(f.name), people });
        }} />
      </div>
      {file && (
        <form className="cs-import" data-testid="cs-import-form" onSubmit={async (e) => {
          e.preventDefault();
          const n = await addContacts(file.people, file.name);
          say('“{b}” তালিকায় {n} জন নতুন যোগ হলো', { b: file.name.trim() || MY_BOOK, n });
          setFile(null);
        }}>
          <p className="cs-found" data-testid="cs-found">{t('{n} জন পাওয়া গেছে: {p} জনের নম্বর, {m} জনের ইমেইল আছে', { n: file.people.length, p: file.people.filter((x) => x.phones.length).length, m: file.people.filter((x) => x.emails.length).length })}</p>
          {file.people.some((x) => !x.phones.length) && <small className="warn" data-testid="cs-no-phones">{t('কিছু জনের নম্বর পাওয়া যায়নি। ফাইলে নম্বরের কলামের নাম যেমন "Phone 1 - Value", "Mobile Phone", "মোবাইল" বা "নম্বর" হলে পড়া যায়।')}</small>}
          <ul className="cs-preview" data-testid="cs-preview">
            {file.people.slice(0, 3).map((x, i) => <li key={i}><b>{x.name}</b> <span>{x.phones[0] ?? x.emails[0] ?? '—'}</span></li>)}
          </ul>
          <label>{t('তালিকার নাম')}
            <input className="sel" data-testid="cs-import-book" value={file.name} onChange={(e) => setFile({ ...file, name: e.target.value })} />
          </label>
          <div className="row">
            <button type="submit" className="btn primary small" data-testid="cs-import-ok">{t('যোগ করুন')}</button>
            <button type="button" className="btn small" onClick={() => setFile(null)}>{t('বাতিল')}</button>
          </div>
          <small className="muted">{t('Google Contacts-এর CSV, ফোনের .vcf বা যেকোনো CSV: নাম, কোম্পানি, নম্বর আর ইমেইল নেওয়া হয়; পিতার নাম, ঠিকানা, ধর্ম, NID, ছবি ইত্যাদি নেওয়া হয় না।')}</small>
        </form>
      )}
      {form && <ContactForm key={form.edit?.id ?? 'new'} edit={form.edit} booksHave={lists.map((b) => b.name)} onDone={(m) => { setForm(null); say(m); }} />}
      {msg && <p className="cs-msg" role="status" data-testid="cs-msg">{msg}</p>}
      {lists.length > 0 && (
        <ul className="cs-books" data-testid="cs-books">
          {lists.map((b) => (
            <li key={b.name} data-testid="cs-book-row">
              {renaming?.from === b.name ? (
                <form onSubmit={async (e) => { e.preventDefault(); await renameBook(b.name, renaming.to); setRenaming(null); }}>
                  <input className="sel" data-testid="cs-book-name" value={renaming.to} onChange={(e) => setRenaming({ ...renaming, to: e.target.value })} autoFocus />
                  <button type="submit" className="btn small">{t('রাখুন')}</button>
                </form>
              ) : (
                <>
                  <span><b>{b.name}</b> <small className="muted">{t('{n} জন', { n: b.count })}</small></span>
                  <button type="button" className="tb" data-testid="cs-book-rename" title={t('নাম বদলান')} aria-label={t('নাম বদলান')} onClick={() => setRenaming({ from: b.name, to: b.name })}>✎</button>
                  <button type="button" className="tb" data-testid="cs-book-delete" title={t('পুরো তালিকা মুছুন')} aria-label={t('পুরো তালিকা মুছুন')} onClick={async () => { await removeBook(b.name); say('“{b}” তালিকা মুছে গেল', { b: b.name }); }}>🗑</button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <ContactBrowser mode="manage" onEdit={(c) => setForm({ edit: c })} />
      {contacts.length > 0 && (sure ? (
        <div className="row">
          <button type="button" className="btn small danger" data-testid="cs-clear-ok" onClick={async () => { await clearContacts(); setSure(false); say('সব কন্টাক্ট মুছে গেল'); }}>{t('হ্যাঁ, {n} জনকেই মুছুন', { n: contacts.length })}</button>
          <button type="button" className="btn small" onClick={() => setSure(false)}>{t('বাতিল')}</button>
        </div>
      ) : <button type="button" className="btn small" data-testid="cs-clear" onClick={() => setSure(true)}>{t('সব কন্টাক্ট মুছুন')}</button>)}
    </div>
  );
}
