/**
 * Say it, then send it (decisions.md 150, 151; rearranged in 158). The ribbon's Mailings tab: who it goes to
 * (a phone number and an e-mail, filled from the owner's contacts by a name or a few digits), WhatsApp in front,
 * every other app under "আরও ▾", and the AI chats under "AI ▾". The text is the selection, or the whole note when
 * nothing is selected; typed in Bijoy (ANSI) it goes as Unicode. Each button opens that app or site with the text in
 * it where the app takes it; where it does not, the text is copied first, to paste there. Nothing is sent by
 * ProNotes itself: the app opened sends it, when you press its Send.
 */
import { useMemo, useRef, useState } from 'react';
import { useT } from '../i18n';
import { Popover } from './ui';
import { clearContacts, findContacts, loadContacts, parseGoogleContacts, saveContacts, type Contact } from './contacts';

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
export const waNumber = (to: string) => { const d = to.replace(/\D/g, ''); return /^01\d{9}$/.test(d) ? '88' + d : /^1[3-9]\d{8}$/.test(d) ? '880' + d : d; };
const apple = () => typeof navigator !== 'undefined' && /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent);

/** where a target's button goes with this text (and number, subject and e-mail) */
export function linkFor(id: string, text: string, to = '', subject = '', mail = ''): string {
  switch (id) {
    case 'whatsapp': return `https://wa.me/${waNumber(to)}?text=${enc(text)}`;
    case 'telegram': return `https://t.me/share/url?url=${enc(text)}`;
    case 'viber': return `viber://forward?text=${enc(text)}`;
    // iPhone and iPad read the body after '&', others after '?'
    case 'sms': return `sms:${to.replace(/[^\d+]/g, '')}${apple() ? '&' : '?'}body=${enc(text)}`;
    case 'email': return `mailto:${enc(mail.trim()).replace(/%40/g, '@')}?subject=${enc(subject)}&body=${enc(text)}`;
    case 'gmail': return `https://mail.google.com/mail/?view=cm&fs=1${mail.trim() ? '&to=' + enc(mail.trim()) : ''}&su=${enc(subject)}&body=${enc(text)}`;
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

export function SendBar({ text, subject, say }: Props) {
  const { t } = useT();
  const [to, setTo] = useState('');
  const [mail, setMail] = useState('');
  const [contacts, setContacts] = useState<Contact[]>(() => loadContacts());
  const [query, setQuery] = useState<{ field: 'to' | 'mail'; q: string } | null>(null);
  const found = useMemo(() => (query ? findContacts(contacts, query.q) : []), [contacts, query]);
  const fileIn = useRef<HTMLInputElement>(null);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } };
  const body = () => { const s = text().trim(); if (!s) say('পাঠানোর মতো লেখা নেই'); return s; };
  const send = async (x: Target) => {
    const s = body();
    if (!s) return;
    if (x.copy) {
      const ok = await copy(s);
      if (ok) say('লেখা কপি হয়েছে; {app}-এ চেপে ধরে Paste করুন', { app: x.name }); else say('কপি করা গেল না');
    }
    go(linkFor(x.id, s, to, subject, mail));
  };
  const toAi = async (x: AiTarget) => {
    const s = body();
    if (!s) return;
    const ok = await copy(s);
    say(ok ? 'লেখা কপি হয়েছে; {app}-এর বক্সে না এলে চেপে ধরে Paste করুন' : 'কপি করা গেল না', { app: x.name });
    go(x.url(s));
  };
  const pick = (c: Contact, phone?: string) => {
    setTo(phone ?? c.phones[0] ?? '');
    setMail(c.emails[0] ?? '');
    setQuery(null);
  };
  const suggest = (field: 'to' | 'mail') => query?.field === field && found.length > 0 && (
    <div className="send-suggest" role="listbox" data-testid="send-suggest">
      {found.flatMap((c) => (c.phones.length ? c.phones : [undefined]).map((ph, i) => (
        <button key={c.name + i} type="button" role="option" aria-selected={false} data-testid="send-suggest-item" onPointerDown={keep} onClick={() => pick(c, ph)}>
          <b>{c.name}</b><small>{[ph, c.emails[0]].filter(Boolean).join(' · ')}</small>
        </button>
      )))}
    </div>
  );
  const btn = (x: Target, cls = 'send-btn') => {
    const name = x.id === 'email' ? t('ইমেইল') : x.name;
    return (
      <button key={x.id} type="button" className={cls} data-testid={'send-' + x.id} onPointerDown={keep} onClick={() => void send(x)}
        title={x.copy ? t('লেখা কপি হবে, তারপর {app} খুলবে', { app: name }) : name}>
        <span aria-hidden="true">{x.icon}</span> {name}
      </button>
    );
  };
  return (
    <>
      <span className="send-field">
        <input className="send-to" type="text" autoComplete="off" data-testid="send-to" value={to}
          onChange={(e) => { setTo(e.target.value); setQuery({ field: 'to', q: e.target.value }); }} onBlur={() => setTimeout(() => setQuery(null), 150)}
          placeholder={t('📞 নম্বর বা নাম')} title={t('WhatsApp আর SMS এই নম্বরে যাবে; নাম বা কয়েকটা অঙ্ক লিখলে কন্টাক্ট থেকে আসে')} />
        {suggest('to')}
      </span>
      <span className="send-field">
        <input className="send-to mail" type="email" inputMode="email" autoComplete="off" data-testid="send-mail" value={mail}
          onChange={(e) => { setMail(e.target.value); setQuery({ field: 'mail', q: e.target.value }); }} onBlur={() => setTimeout(() => setQuery(null), 150)}
          placeholder={t('✉ ইমেইল')} title={t('ইমেইল আর Gmail এই ঠিকানায় যাবে')} />
        {suggest('mail')}
      </span>
      <Popover label={<span>👥 {t('কন্টাক্ট')} ▾</span>} title={t('কন্টাক্ট: Google Contacts-এর CSV, শুধু এই ডিভাইসে থাকে')} testid="send-contacts" className="send-btn">
        {(close) => (
          <div className="menu" data-testid="send-contacts-menu">
            <p className="menu-note">{t('{n} জন কন্টাক্ট এই ডিভাইসে আছে। ব্যাকআপ, Drive বা অন্য কোথাও যায় না।', { n: String(contacts.length) })}</p>
            <button type="button" data-testid="send-contacts-import" onClick={() => fileIn.current?.click()}>{t('Google Contacts-এর CSV যোগ করুন…')}<small>{t('contacts.google.com → Export → Google CSV')}</small></button>
            {contacts.length > 0 && <button type="button" data-testid="send-contacts-clear" onClick={() => { clearContacts(); setContacts([]); close(); say('কন্টাক্টগুলো এই ডিভাইস থেকে মুছে গেল'); }}>{t('সব কন্টাক্ট মুছুন')}</button>}
            <input ref={fileIn} type="file" accept=".csv,text/csv" hidden data-testid="send-contacts-file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                const add = parseGoogleContacts(await f.text());
                if (!add.length) { say('এই ফাইলে কোনো কন্টাক্ট পাওয়া গেল না'); return; }
                const n = saveContacts(add);
                setContacts(loadContacts());
                close();
                say('{n} জন কন্টাক্ট যোগ হলো (মোট {m})', { n: String(add.length), m: String(n) });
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
    </>
  );
}
