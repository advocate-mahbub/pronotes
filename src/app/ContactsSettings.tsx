/**
 * Settings → অ্যাপ → কন্টাক্টস (decisions.md 161): add people by hand or from CSV files (each file a list under
 * its own name, e.g. "ঢাকা বার"), rename or delete a list, make groups, edit or delete anyone.
 */
import { useRef, useState } from 'react';
import { useT } from '../i18n';
import { ContactBrowser } from './ContactPicker';
import { addContacts, bookFromFile, books, clearContacts, MY_BOOK, parseContactsCsv, removeBook, renameBook, updateContact, useContacts, type Contact, type ContactInput } from './contacts';

const many = (s: string) => s.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);

function ContactForm({ edit, onDone, booksHave }: { edit: Contact | null; onDone: (m: string) => void; booksHave: string[] }) {
  const { t } = useT();
  const [name, setName] = useState(edit?.name ?? '');
  const [company, setCompany] = useState(edit?.company ?? '');
  const [phones, setPhones] = useState(edit?.phones.join(', ') ?? '');
  const [emails, setEmails] = useState(edit?.emails.join(', ') ?? '');
  const [book, setBook] = useState(edit?.book ?? MY_BOOK);
  return (
    <form className="cs-form" data-testid="cs-form" onSubmit={async (e) => {
      e.preventDefault();
      const c: ContactInput = { name: name.trim() || many(phones)[0] || many(emails)[0] || '', ...(company.trim() ? { company: company.trim() } : {}), phones: many(phones), emails: many(emails).map((x) => x.toLowerCase()) };
      if (!c.name) return;
      if (edit) { await updateContact({ ...edit, ...c, company: c.company, book: book.trim() || MY_BOOK }); onDone('কন্টাক্ট বদলানো হলো'); }
      else { await addContacts([c], book); onDone('কন্টাক্ট যোগ হলো'); }
    }}>
      <label>{t('নাম')}<input className="sel" data-testid="cs-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <label>{t('কোম্পানি / চেম্বার')}<input className="sel" data-testid="cs-company" value={company} onChange={(e) => setCompany(e.target.value)} /></label>
      <label>{t('নম্বর (একাধিক হলে কমা দিয়ে)')}<input className="sel" data-testid="cs-phones" inputMode="tel" value={phones} onChange={(e) => setPhones(e.target.value)} /></label>
      <label>{t('ইমেইল (একাধিক হলে কমা দিয়ে)')}<input className="sel" data-testid="cs-emails" inputMode="email" value={emails} onChange={(e) => setEmails(e.target.value)} /></label>
      <label>{t('তালিকা')}<input className="sel" data-testid="cs-book" list="cs-books" value={book} onChange={(e) => setBook(e.target.value)} /></label>
      <datalist id="cs-books">{booksHave.map((b) => <option key={b} value={b} />)}</datalist>
      <div className="row">
        <button type="submit" className="btn primary small" data-testid="cs-save">{t(edit ? 'রাখুন' : 'যোগ করুন')}</button>
        <button type="button" className="btn small" onClick={() => onDone('')}>{t('বাতিল')}</button>
      </div>
    </form>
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
      <div className="row">
        <button type="button" className="btn small" data-testid="cs-add" onClick={() => setForm({ edit: null })}>＋ {t('নতুন কন্টাক্ট')}</button>
        <button type="button" className="btn small" data-testid="cs-import" onClick={() => fileIn.current?.click()}>⤒ {t('CSV থেকে যোগ করুন…')}</button>
        <input ref={fileIn} type="file" accept=".csv,text/csv" hidden data-testid="cs-file" onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const people = parseContactsCsv(await f.text());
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
          <label>{t('{n} জন পাওয়া গেছে। তালিকার নাম', { n: file.people.length })}
            <input className="sel" data-testid="cs-import-book" value={file.name} onChange={(e) => setFile({ ...file, name: e.target.value })} />
          </label>
          <div className="row">
            <button type="submit" className="btn primary small" data-testid="cs-import-ok">{t('যোগ করুন')}</button>
            <button type="button" className="btn small" onClick={() => setFile(null)}>{t('বাতিল')}</button>
          </div>
          <small className="muted">{t('Google Contacts-এর CSV বা যেকোনো CSV: নাম, কোম্পানি, নম্বর আর ইমেইলের কলাম নেওয়া হয়; পিতার নাম, ঠিকানা, ধর্ম, NID ইত্যাদি নেওয়া হয় না।')}</small>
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
