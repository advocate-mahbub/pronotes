/**
 * Say it, then send it (decisions.md 150, 151; rearranged in 158). The ribbon's Mailings tab: who it goes to
 * (a phone number and an e-mail, filled from the owner's contacts by a name or a few digits), WhatsApp in front,
 * every other app under "আরও ▾", and the AI chats under "AI ▾". The text is the selection, or the whole note when
 * nothing is selected; typed in Bijoy (ANSI) it goes as Unicode. Each button opens that app or site with the text in
 * it where the app takes it; where it does not, the text is copied first, to paste there. Nothing is sent by
 * ProNotes itself: the app opened sends it, when you press its Send.
 */
import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { num, useT } from '../i18n';
import { Popover } from './ui';
import { contactByPhone, findContacts, intlPhone, latinDigits, toVcf, updateContact, useContacts, waState, type Contact } from './contacts';
import { WaBadge } from './ContactPicker';
import { load, save } from './prefs';
import { ContactBrowser, expandPick } from './ContactPicker';

export interface Target { id: string; name: string; icon: string; /** the app takes no text in a link: copy, then open */ copy?: boolean }
export const TARGETS: Target[] = [
  { id: 'whatsapp', name: 'WhatsApp', icon: '🟢' },
  { id: 'messenger', name: 'Messenger', icon: '💬', copy: true },
  { id: 'telegram', name: 'Telegram', icon: '✈️' },
  { id: 'viber', name: 'Viber', icon: '🟣' },
  { id: 'imo', name: 'imo', icon: '🔵', copy: true },
  { id: 'sms', name: 'SMS', icon: '✉️' },
  { id: 'email', name: 'ইমেইল', icon: '📧' },
  { id: 'gmail', name: 'Gmail', icon: '📨' },
  { id: 'facebook', name: 'Facebook', icon: '📘', copy: true },
  { id: 'x', name: 'X', icon: '✖️' },
  { id: 'linkedin', name: 'LinkedIn', icon: '💼' },
];

const enc = encodeURIComponent;
/** the AI chats: the text is always copied too, since a site may drop a long or a linked prompt */
export interface AiTarget { id: string; name: string; url: (q: string) => string }
const MAX_Q = 6000;
export const AI_TARGETS: AiTarget[] = [
  { id: 'claude', name: 'Claude', url: (q) => (q.length <= MAX_Q ? `https://claude.ai/new?q=${enc(q)}` : 'https://claude.ai/new') },
  { id: 'chatgpt', name: 'ChatGPT', url: (q) => (q.length <= MAX_Q ? `https://chatgpt.com/?q=${enc(q)}` : 'https://chatgpt.com/') },
  { id: 'gemini', name: 'Gemini', url: () => 'https://gemini.google.com/app' },
  { id: 'perplexity', name: 'Perplexity', url: (q) => (q.length <= MAX_Q ? `https://www.perplexity.ai/search?q=${enc(q)}` : 'https://www.perplexity.ai/') },
  { id: 'copilot', name: 'Copilot', url: () => 'https://copilot.microsoft.com/' },
  { id: 'grok', name: 'Grok', url: () => 'https://grok.com/' },
  { id: 'deepseek', name: 'DeepSeek', url: () => 'https://chat.deepseek.com/' },
];

/** a number for WhatsApp: digits only, a Bangladesh mobile with its country code (01711… → 8801711…) */
export const waNumber = (to: string) => { const d = latinDigits(to).replace(/\D/g, ''); return /^01\d{9}$/.test(d) ? '88' + d : /^1[3-9]\d{8}$/.test(d) ? '880' + d : d; };
const splitList = (s: string) => s.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
const apple = () => typeof navigator !== 'undefined' && /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent);

/** where a target's button goes with this text (and number, subject and e-mail) */
export function linkFor(id: string, text: string, to = '', subject = '', mail = ''): string {
  switch (id) {
    case 'whatsapp': return `https://wa.me/${waNumber(to)}?text=${enc(text)}`;
    case 'telegram': return `https://t.me/share/url?url=${enc(text)}`;
    case 'viber': return `viber://forward?text=${enc(text)}`;
    // iPhone and iPad read the body after '&', others after '?'
    case 'sms': {
      // several numbers: iPhone and iPad take them as "addresses", others comma-separated (decisions.md 161)
      const nums = splitList(to).map((x) => latinDigits(x).replace(/[^\d+]/g, '')).filter(Boolean);
      if (nums.length > 1 && apple()) return `sms:/open?addresses=${nums.join(',')}&body=${enc(text)}`;
      return `sms:${nums.join(',')}${apple() ? '&' : '?'}body=${enc(text)}`;
    }
    // several e-mail addresses go as Bcc, so nobody sees the others' addresses
    case 'email': {
      const all = splitList(mail);
      const at = (x: string) => enc(x).replace(/%40/g, '@');
      return all.length > 1 ? `mailto:?bcc=${all.map(at).join(',')}&subject=${enc(subject)}&body=${enc(text)}` : `mailto:${at(all[0] ?? '')}?subject=${enc(subject)}&body=${enc(text)}`;
    }
    case 'gmail': {
      const all = splitList(mail);
      return `https://mail.google.com/mail/?view=cm&fs=1${all.length === 1 ? '&to=' + enc(all[0]) : all.length > 1 ? '&bcc=' + enc(all.join(',')) : ''}&su=${enc(subject)}&body=${enc(text)}`;
    }
    case 'x': return `https://x.com/intent/post?text=${enc(text)}`;
    case 'linkedin': return `https://www.linkedin.com/feed/?shareActive=true&text=${enc(text)}`;
    case 'messenger': return apple() ? 'fb-messenger://' : 'https://www.messenger.com/';
    case 'facebook': return 'https://www.facebook.com/';
    case 'imo': return 'imo://';
    default: return '';
  }
}

/** open a link: a web address in a new tab, an app's own address (sms:, viber:, mailto:) by a link here */
function go(url: string) {
  (document.body.dataset as DOMStringMap).pnLastSend = url; // what the last button opened (the tests read it)
  if (/^https?:/.test(url)) { window.open(url, '_blank', 'noopener'); return; }
  // an app's own address through a link, so the page itself stays (a browser without that app leaves it as it is)
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  a.click();
}

interface Props {
  /** the text to send: the selection, or the whole note */
  text: () => string;
  subject: string;
  /** a message to show (the app translates it) */
  say: (m: string, vars?: Record<string, string>) => void;
}

const keep = (e: React.PointerEvent) => e.preventDefault();

/** one person a message goes to: a number or an e-mail, with the name it came with */
interface Rcpt { name?: string; value: string }
/** several WhatsApp chats, or e-mails in parts, opened one after another (decisions.md 161) */
interface Queue { kind: 'whatsapp' | 'email' | 'gmail'; items: Rcpt[]; at: number; text: string; subject: string }
const QUEUE_KEY = 'pn-send-queue'; // no "pronotes." prefix: numbers stay out of backups
/** e-mail apps take only so many addresses in one link */
const MAIL_BATCH = 40;

const looksPhone = (s: string) => latinDigits(s).replace(/\D/g, '').length >= 5 && !s.includes('@');
const looksMail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
const addTo = (list: Rcpt[], add: Rcpt[]) => {
  const have = new Set(list.map((r) => latinDigits(r.value).replace(/[^\d@a-z.]/gi, '').toLowerCase()));
  const out = [...list];
  for (const r of add) {
    const k = latinDigits(r.value).replace(/[^\d@a-z.]/gi, '').toLowerCase();
    if (k && !have.has(k)) { have.add(k); out.push(r); }
  }
  return out;
};

function loadQueue(): Queue | null {
  try { const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || 'null'); return q && Array.isArray(q.items) && q.at < q.items.length ? q : null; } catch { return null; }
}
function storeQueue(q: Queue | null) {
  try { if (q) localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); else localStorage.removeItem(QUEUE_KEY); } catch { /* this visit only */ }
}

/** Where a list under a box goes on the page (fixed, so nothing around cuts it off). */
function floatUnder(el: HTMLElement | null): React.CSSProperties | undefined {
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  const w = Math.min(Math.max(r.width, 300), window.innerWidth - 16);
  const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
  const below = window.innerHeight - r.bottom;
  return below > 220 || below > r.top
    ? { position: 'fixed', top: r.bottom + 4, left, width: w, maxHeight: Math.min(360, below - 12) }
    : { position: 'fixed', bottom: window.innerHeight - r.top + 4, left, width: w, maxHeight: Math.min(360, r.top - 12) };
}

/** The owner's own card (Settings → কন্টাক্টস): added to a message so people can save the number (decisions.md 173). */
export interface MyCard {
  name: string; phone: string; email: string; company: string;
  /** the chamber's address and logo, for the letterhead header and footer (decisions.md 175) */
  address?: string; logo?: string | null;
}
export const loadMyCard = (): MyCard => ({ name: '', phone: '', email: '', company: '', address: '', logo: null, ...load<Partial<MyCard>>('myCard', {}) });
export const saveMyCard = (c: MyCard) => save('myCard', c);
export const cardLines = (c: MyCard, t: (s: string) => string) =>
  c.name || c.phone ? `\n\n— ${[c.name, c.company].filter(Boolean).join(', ')}${c.phone ? '\n' + intlPhone(c.phone) : ''}${c.email ? '\n' + c.email.trim() : ''}\n${t('(নম্বরটা সেভ করে রাখুন)')}` : '';

// ---------- numbers and addresses sent to from here, kept on this device, suggested again (decisions.md 179) ----------
interface Sent { name?: string; value: string; kind: 'phone' | 'mail'; at: number }
const SENT_MAX = 300;
function rememberSent(list: (Rcpt & { kind: 'phone' | 'mail' })[]) {
  if (!list.length) return;
  const old = load<Sent[]>('device.sentTo', []);
  const keyOf = (x: { value: string; kind: string }) => x.kind + ':' + (x.kind === 'phone' ? latinDigits(x.value).replace(/\D/g, '') : x.value.toLowerCase());
  const now = Date.now();
  const fresh = list.map((r) => ({ ...(r.name ? { name: r.name } : {}), value: r.value, kind: r.kind, at: now }));
  const seen = new Set(fresh.map(keyOf));
  save('device.sentTo', [...fresh, ...old.filter((x) => !seen.has(keyOf(x)))].slice(0, SENT_MAX));
}
/** Those sent to who are not in the contacts, as contacts for the suggestions. */
function sentAsContacts(kind: 'phone' | 'mail', contacts: Contact[]): Contact[] {
  const known = new Set(contacts.flatMap((c) => (kind === 'phone' ? c.phones.map((p) => latinDigits(p).replace(/\D/g, '').replace(/^880/, '0')) : c.emails.map((e) => e.toLowerCase()))));
  return load<Sent[]>('device.sentTo', []).filter((x) => x.kind === kind)
    .filter((x) => !known.has(kind === 'phone' ? latinDigits(x.value).replace(/\D/g, '').replace(/^880/, '0') : x.value.toLowerCase()))
    .map((x, i) => ({ id: 'sent-' + i, name: x.name || x.value, phones: kind === 'phone' ? [x.value] : [], emails: kind === 'mail' ? [x.value] : [], book: 'আগে পাঠানো' }));
}

/** A field that holds several numbers or e-mails as chips, with suggestions from the contacts as you type. */
function RcptField({ kind, list, setList, contacts, onPerson, testid, placeholder, title }: {
  kind: 'phone' | 'mail'; list: Rcpt[]; setList: (r: Rcpt[]) => void; contacts: Contact[]; onPerson: (c: Contact, phone?: string) => void;
  testid: string; placeholder: string; title: string;
}) {
  const { t } = useT();
  const [typed, setTyped] = useState('');
  const [open, setOpen] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  const found = useMemo(() => (open && typed.trim() ? findContacts([...contacts, ...sentAsContacts(kind, contacts)], typed, 40) : []), [contacts, typed, open, kind]);
  const commit = () => {
    const parts = typed.split(/[,;\n]+/).map((x) => x.trim()).filter((x) => (kind === 'phone' ? looksPhone(x) : looksMail(x)));
    if (parts.length) { setList(addTo(list, parts.map((value) => ({ value })))); setTyped(''); }
  };
  const chip = (r: Rcpt, i: number) => (
    <span key={r.value + i} className="rcpt" data-testid={testid + '-chip'} title={r.value}>
      {r.name || r.value}
      <button type="button" aria-label={t('বাদ দিন')} onPointerDown={keep} onClick={() => setList(list.filter((_, j) => j !== i))}>✕</button>
    </span>
  );
  return (
    <span className="send-field" data-testid={testid + '-field'}>
      {list.slice(0, 2).map(chip)}
      {list.length > 2 && (
        <Popover label={<span>+{list.length - 2}</span>} title={t('সবাই ({n})', { n: list.length })} testid={testid + '-more'} className="rcpt more">
          {() => (
            <div className="menu rcpt-all" data-testid={testid + '-all'}>
              <button type="button" data-testid={testid + '-clear'} onClick={() => setList([])}>{t('সবাইকে বাদ দিন ({n})', { n: list.length })}</button>
              {list.map((r, i) => (
                <div key={r.value + i} className="rcpt-line"><span><b>{r.name || r.value}</b> {r.name ? <small>{r.value}</small> : null}</span>
                  <button type="button" className="tb" aria-label={t('বাদ দিন')} onClick={() => setList(list.filter((_, j) => j !== i))}>✕</button></div>
              ))}
            </div>
          )}
        </Popover>
      )}
      <input ref={inp} className={'send-to' + (kind === 'mail' ? ' mail' : '')} type={kind === 'mail' ? 'email' : 'text'} inputMode={kind === 'mail' ? 'email' : 'text'} autoComplete="off" data-testid={testid}
        value={typed} placeholder={list.length ? '' : placeholder} title={title}
        onChange={(e) => { setTyped(e.target.value); setOpen(true); }}
        onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); return; } if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); } else if (e.key === 'Backspace' && !typed && list.length) setList(list.slice(0, -1)); }}
        onBlur={() => setTimeout(() => { setOpen(false); commit(); }, 150)} />
      {found.length > 0 && createPortal(
        // over the page, under the box: the ribbon row would cut a list inside it off (decisions.md 173)
        <div className="send-suggest" role="listbox" data-testid="send-suggest" style={floatUnder(inp.current)}>
          {found.flatMap((c) => (kind === 'phone' && c.phones.length ? c.phones : [undefined]).map((ph, i) => (
            <button key={c.id + i} type="button" role="option" aria-selected={false} data-testid="send-suggest-item" onPointerDown={keep}
              onClick={() => { onPerson(c, ph); setTyped(''); setOpen(false); }}>
              <span className="ss-line"><b>{c.name}</b>{kind === 'phone' && <WaBadge c={c} />}</span>
              <span className="ss-num">{kind === 'phone' ? (ph ?? c.emails[0] ?? t('নম্বর নেই')) : (c.emails[0] ?? t('ইমেইল নেই'))}</span>
              {c.company && <small>{c.company}</small>}
            </button>
          )))}
        </div>, document.body,
      )}
    </span>
  );
}

export function SendBar({ text, subject, say }: Props) {
  const { t, lang } = useT();
  const { contacts } = useContacts();
  const [phones, setPhones] = useState<Rcpt[]>([]);
  const [mails, setMails] = useState<Rcpt[]>([]);
  const [queue, setQueue0] = useState<Queue | null>(() => loadQueue());
  const [withCard, setWithCard0] = useState<boolean>(() => load('device.sendCard', false));
  const setWithCard = (v: boolean) => { setWithCard0(v); save('device.sendCard', v); };
  const [drawer, setDrawer0] = useState<boolean>(() => load('device.contactsDrawer', false));
  const setDrawer = (v: boolean) => { setDrawer0(v); save('device.contactsDrawer', v); };
  /** the WhatsApp chat opened last, to mark ✓ or ✗ */
  const [last, setLast] = useState<Rcpt | null>(null);
  const setQueue = (q: Queue | null) => { setQueue0(q); storeQueue(q); };
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } };
  const body = () => {
    const s = text().trim();
    if (!s) { say('পাঠানোর মতো লেখা নেই'); return s; }
    return withCard ? s + cardLines(loadMyCard(), t) : s;
  };
  /** people on WhatsApp: those marked ✗ (or with a landline) are left out */
  const onWhatsApp = (list: Rcpt[]) => {
    const keep = list.filter((r) => { const c = contactByPhone(contacts, r.value); return waState({ phones: [r.value], wa: c?.wa }) !== 'no'; });
    if (keep.length < list.length) say('{n} জন বাদ গেল: WhatsApp নেই (✗)', { n: num(list.length - keep.length, lang) });
    return keep;
  };
  const mark = async (r: Rcpt, wa: 'yes' | 'no') => {
    const c = contactByPhone(contacts, r.value);
    if (!c) return say('এই নম্বরটা কন্টাক্টে নেই, তাই চিহ্ন রাখা গেল না');
    await updateContact({ ...c, wa });
    say(wa === 'yes' ? '{n}: WhatsApp ✓' : '{n}: WhatsApp নেই ✗ — পরের বার বাদ যাবে', { n: c.name });
  };
  /** a person picked from the suggestions or the list: their number and e-mail */
  const person = (c: Contact, phone?: string) => {
    const ph = phone ?? c.phones[0];
    if (ph) setPhones((l) => addTo(l, [{ name: c.name, value: ph }]));
    if (c.emails[0]) setMails((l) => addTo(l, [{ name: c.name, value: c.emails[0] }]));
  };
  const setPhonesL = (r: Rcpt[]) => setPhones(r);
  const setMailsL = (r: Rcpt[]) => setMails(r);
  /** the numbers or e-mails, with what is still typed in the field (not yet a chip) */
  const fieldText = (id: string) => (document.querySelector(`[data-testid="${id}"]`) as HTMLInputElement | null)?.value ?? '';
  const numbers = () => addTo(phones, fieldText('send-to').split(/[,;]+/).filter(looksPhone).map((value) => ({ value: value.trim() })));
  const addresses = () => addTo(mails, fieldText('send-mail').split(/[,;]+/).filter(looksMail).map((value) => ({ value: value.trim() })));

  const startQueue = (kind: Queue['kind'], items: Rcpt[], s: string) => {
    const q: Queue = { kind, items, at: 0, text: s, subject };
    setQueue(q);
    say(kind === 'whatsapp' ? '{n} জনের তালিকা তৈরি: “খুলুন” চাপলে একজনের WhatsApp খুলবে, Send আপনি চাপবেন' : 'ইমেইল {n} ভাগে যাবে: প্রতিটা ভাগ Bcc-তে', { n: String(items.length) });
  };
  const send = async (x: Target) => {
    const s = body();
    if (!s) return;
    if (x.copy) {
      const ok = await copy(s);
      if (ok) say('লেখা কপি হয়েছে; {app}-এ চেপে ধরে Paste করুন', { app: x.name }); else say('কপি করা গেল না');
    }
    const all = numbers();
    const nums = x.id === 'whatsapp' ? onWhatsApp(all) : all;
    const adds = addresses();
    rememberSent([...nums.map((r) => ({ ...r, kind: 'phone' as const })), ...adds.map((r) => ({ ...r, kind: 'mail' as const }))]);
    if (x.id === 'whatsapp' && !nums.length && all.length) return;
    if (x.id === 'whatsapp' && nums.length > 1) return startQueue('whatsapp', nums, s);
    if (x.id === 'whatsapp' && nums.length === 1) setLast(nums[0]);
    if ((x.id === 'email' || x.id === 'gmail') && adds.length > MAIL_BATCH) {
      const parts: Rcpt[] = [];
      for (let i = 0; i < adds.length; i += MAIL_BATCH) parts.push({ name: `${i + 1}–${Math.min(adds.length, i + MAIL_BATCH)}`, value: adds.slice(i, i + MAIL_BATCH).map((r) => r.value).join(',') });
      return startQueue(x.id, parts, s);
    }
    go(linkFor(x.id, s, nums.map((r) => r.value).join(','), subject, adds.map((r) => r.value).join(',')));
  };
  const openNext = () => {
    if (!queue) return;
    const r = queue.items[queue.at];
    go(queue.kind === 'whatsapp' ? linkFor('whatsapp', queue.text, r.value) : linkFor(queue.kind, queue.text, '', queue.subject, r.value));
    if (queue.kind === 'whatsapp') setLast(r);
    const at = queue.at + 1;
    if (at >= queue.items.length) { setQueue(null); say('তালিকার সবাইকে খোলা হয়েছে'); } else setQueue({ ...queue, at });
  };
  const toAi = async (x: AiTarget) => {
    const s = body();
    if (!s) return;
    const ok = await copy(s);
    say(ok ? 'লেখা কপি হয়েছে; {app}-এর বক্সে না এলে চেপে ধরে Paste করুন' : 'কপি করা গেল না', { app: x.name });
    go(x.url(s));
  };
  const btn = (x: Target, cls = 'send-btn') => {
    const name = x.id === 'email' ? t('ইমেইল') : x.name;
    return (
      <button key={x.id} type="button" className={cls} data-testid={'send-' + x.id} onPointerDown={keep} onClick={() => void send(x)}
        title={x.copy ? t('লেখা কপি হবে, তারপর {app} খুলবে', { app: name }) : name}>
        <span aria-hidden="true">{x.icon}</span> {name}
      </button>
    );
  };
  const next = queue?.items[queue.at];
  return (
    <>
      <RcptField kind="phone" list={phones} setList={setPhonesL} contacts={contacts} onPerson={person} testid="send-to"
        placeholder={t('📞 নম্বর বা নাম')} title={t('WhatsApp আর SMS এই নম্বরে যাবে; নাম বা কয়েকটা অঙ্ক লিখলে কন্টাক্ট থেকে আসে')} />
      <RcptField kind="mail" list={mails} setList={setMailsL} contacts={contacts} onPerson={person} testid="send-mail"
        placeholder={t('✉ ইমেইল')} title={t('ইমেইল আর Gmail এই ঠিকানায় যাবে')} />
      <Popover label={<span>👥 {t('কন্টাক্ট')} ▾</span>} title={t('কন্টাক্ট: ব্যক্তি আর গ্রুপ থেকে একজন বা অনেককে বেছে নিন')} testid="send-contacts" className="send-btn">
        {(close) => (
          <div className="menu cb-menu" data-testid="send-contacts-menu">
            <ContactBrowser mode="pick" onPick={(p) => {
              const people = expandPick(p, contacts);
              setPhones((l) => addTo(l, people.filter((c) => c.phones[0]).map((c) => ({ name: c.name, value: c.phones[0] }))));
              setMails((l) => addTo(l, people.filter((c) => c.emails[0]).map((c) => ({ name: c.name, value: c.emails[0] }))));
              close();
              say('{n} জন যোগ হলো', { n: String(people.length) });
            }} />
          </div>
        )}
      </Popover>
      {btn(TARGETS[0])}
      <Popover label={<span>{t('আরও')} ▾</span>} title={t('অন্য অ্যাপে পাঠান')} testid="send-more" className="send-btn">
        {(close) => (
          <div className="menu send-menu" data-testid="send-more-menu" onClick={() => close()}>
            {TARGETS.slice(1).map((x) => btn(x, 'send-item'))}
            <button type="button" className="send-item" data-testid="send-copy" onPointerDown={keep}
              onClick={async () => { const s = body(); if (s) say((await copy(s)) ? 'লেখা কপি হয়েছে' : 'কপি করা গেল না'); }}>⧉ {t('কপি')}</button>
            {canShare && (
              <button type="button" className="send-item" data-testid="send-share" onPointerDown={keep}
                onClick={() => { const s = body(); if (s) void navigator.share({ text: s, title: subject }).catch(() => undefined); }}>⤴ {t('ডিভাইসের শেয়ার…')}</button>
            )}
          </div>
        )}
      </Popover>
      <Popover label={<span>✦ AI ▾</span>} title={t('AI-তে পাঠান: লেখা কপি হয়ে AI খুলবে')} testid="send-ai" className="send-btn">
        {(close) => (
          <div className="menu send-menu" data-testid="send-ai-menu" onClick={() => close()}>
            {AI_TARGETS.map((x) => (
              <button key={x.id} type="button" className="send-item" data-testid={'ai-' + x.id} onPointerDown={keep} onClick={() => void toAi(x)}>{x.name}</button>
            ))}
          </div>
        )}
      </Popover>
      <button type="button" className={'send-btn' + (withCard ? ' on' : '')} aria-pressed={withCard} data-testid="send-card" onPointerDown={keep}
        title={t('আমার কার্ড: মেসেজের শেষে আপনার নাম-নম্বর, যেন প্রাপক সেভ করে রাখেন (সেটিংস → কন্টাক্টস-এ লিখুন)')}
        onClick={() => { if (!withCard && !loadMyCard().phone && !loadMyCard().name) say('আগে সেটিংস → অ্যাপ → কন্টাক্টস → আমার কার্ড-এ নাম আর নম্বর লিখুন'); setWithCard(!withCard); }}>🪪 {t('আমার কার্ড')}</button>
      {canShare && (
        <button type="button" className="send-btn" data-testid="send-card-file" onPointerDown={keep} title={t('আমার কার্ড (.vcf) শেয়ার: WhatsApp বা অন্য অ্যাপে পাঠালে প্রাপক এক চাপে সেভ করতে পারেন')}
          onClick={() => {
            const c = loadMyCard();
            if (!c.name && !c.phone) return say('আগে সেটিংস → অ্যাপ → কন্টাক্টস → আমার কার্ড-এ নাম আর নম্বর লিখুন');
            const f = new File([toVcf([{ name: c.name || c.phone, company: c.company || undefined, phones: c.phone ? [c.phone] : [], emails: c.email ? [c.email] : [] }])], (c.name || 'card') + '.vcf', { type: 'text/vcard' });
            void navigator.share({ files: [f], title: c.name }).catch(() => undefined);
          }}>⤴ {t('কার্ড ফাইল')}</button>
      )}
      <button type="button" className={'send-btn' + (drawer ? ' on' : '')} aria-pressed={drawer} data-testid="send-drawer-toggle" onPointerDown={keep}
        title={t('ডান পাশে কন্টাক্টের প্যানেল')} onClick={() => setDrawer(!drawer)}>▤ {t('প্যানেল')}</button>
      {drawer && createPortal(
        (
          <aside className="contacts-drawer glass" data-testid="contacts-drawer" aria-label={t('কন্টাক্ট')}>
            <header>
              <b>👥 {t('কন্টাক্ট')}</b>
              <small className="muted">{t('বেছে “যোগ করুন” চাপলে প্রাপকের ঘরে যায়')}</small>
              <button type="button" className="tb" data-testid="contacts-drawer-close" aria-label={t('বন্ধ')} title={t('বন্ধ')} onClick={() => setDrawer(false)}>›</button>
            </header>
            <ContactBrowser mode="pick" tall onPick={(p) => {
              const people = expandPick(p, contacts);
              setPhones((l) => addTo(l, people.filter((c) => c.phones[0]).map((c) => ({ name: c.name, value: c.phones[0] }))));
              setMails((l) => addTo(l, people.filter((c) => c.emails[0]).map((c) => ({ name: c.name, value: c.emails[0] }))));
              say('{n} জন যোগ হলো', { n: String(people.length) });
            }} />
          </aside>
        ),
        document.body,
      )}
      {last && !queue && createPortal(
        <aside className="send-queue" data-testid="send-mark" aria-live="polite">
          <p>{t('{n}-এর WhatsApp খুলেছে — পৌঁছাল?', { n: last.name || last.value })}</p>
          <div className="row">
            <button type="button" className="btn small" data-testid="send-mark-yes" onClick={() => { void mark(last, 'yes'); setLast(null); }}>✓ {t('আছে')}</button>
            <button type="button" className="btn small" data-testid="send-mark-no" onClick={() => { void mark(last, 'no'); setLast(null); }}>✗ {t('WhatsApp নেই')}</button>
            <button type="button" className="btn small" onClick={() => setLast(null)}>{t('পরে')}</button>
          </div>
        </aside>,
        document.body,
      )}
      {queue && next && createPortal(
        <aside className="send-queue" data-testid="send-queue" aria-live="polite">
          <header>
            <b>{queue.kind === 'whatsapp' ? 'WhatsApp' : queue.kind === 'gmail' ? 'Gmail' : t('ইমেইল')}</b>
            <span data-testid="send-queue-count">{num(queue.at + 1, lang)}/{num(queue.items.length, lang)}</span>
          </header>
          {queue.kind === 'whatsapp' && last && (
            <p className="send-queue-last" data-testid="send-queue-last">
              <span>{t('আগের জন')}: <b>{last.name || last.value}</b></span>
              <button type="button" className="tb" data-testid="send-mark-yes" title={t('WhatsApp আছে')} aria-label={t('WhatsApp আছে')} onClick={() => { void mark(last, 'yes'); setLast(null); }}>✓</button>
              <button type="button" className="tb" data-testid="send-mark-no" title={t('WhatsApp নেই: পরের বার বাদ যাবে')} aria-label={t('WhatsApp নেই')} onClick={() => { void mark(last, 'no'); setLast(null); }}>✗</button>
            </p>
          )}
          <p data-testid="send-queue-next"><span className="muted">{t('এবার')}:</span> <b>{next.name || next.value}</b>{next.name && queue.kind === 'whatsapp' ? <small> {next.value}</small> : null}</p>
          <div className="row">
            <button type="button" className="btn small primary" data-testid="send-queue-open" onClick={openNext}>▶ {t('খুলুন')}</button>
            <button type="button" className="btn small" data-testid="send-queue-skip" onClick={() => { const at = queue.at + 1; if (at >= queue.items.length) setQueue(null); else setQueue({ ...queue, at }); }}>⏭ {t('বাদ')}</button>
            <button type="button" className="btn small" data-testid="send-queue-stop" onClick={() => setQueue(null)}>■ {t('থামান')}</button>
          </div>
          {queue.kind === 'whatsapp' && <small className="muted">{t('প্রতিটা চ্যাটে Send আপনি চাপবেন। যারা আপনার নম্বর সেভ করেনি, তাদের অনেককে একসাথে পাঠালে WhatsApp নম্বরটা বন্ধ করে দিতে পারে; নিয়মিত অনেককে পাঠাতে WhatsApp Business-এর Broadcast List বা Business API ভালো।')}</small>}
        </aside>,
        document.body,
      )}
    </>
  );
}
