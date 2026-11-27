/**
 * Say it, then send it (decisions.md 150): the note page's own row of buttons, one per place a message goes. The
 * text is the selection, or the whole note when nothing is selected; typed in Bijoy (ANSI) it goes as Unicode. Each
 * button opens that app or site with the text already in it where the app takes it (WhatsApp, Telegram, Viber, SMS,
 * e-mail, Gmail, X, LinkedIn); Messenger, Facebook and IMO take no text in a link, so the text is copied first and
 * pasted there. "আরও" is the device's own share sheet (every app on the iPad). A number given goes to WhatsApp and
 * SMS as the one to send to. Nothing is sent by ProNotes itself: the app opened sends it, when you press its Send.
 */
import { useState } from 'react';
import { useT } from '../i18n';

export interface Target { id: string; name: string; icon: string; /** the app takes no text in a link: copy, then open */ copy?: boolean; /** a number given is the one to send to */ to?: boolean }
export const TARGETS: Target[] = [
  { id: 'whatsapp', name: 'WhatsApp', icon: '🟢', to: true },
  { id: 'messenger', name: 'Messenger', icon: '💬', copy: true },
  { id: 'telegram', name: 'Telegram', icon: '✈️' },
  { id: 'viber', name: 'Viber', icon: '🟣' },
  { id: 'imo', name: 'imo', icon: '🔵', copy: true },
  { id: 'sms', name: 'SMS', icon: '✉️', to: true },
  { id: 'email', name: 'ইমেইল', icon: '📧' },
  { id: 'gmail', name: 'Gmail', icon: '📨' },
  { id: 'facebook', name: 'Facebook', icon: '📘', copy: true },
  { id: 'x', name: 'X', icon: '✖️' },
  { id: 'linkedin', name: 'LinkedIn', icon: '💼' },
];

const enc = encodeURIComponent;
/** a number for WhatsApp: digits only, a Bangladesh mobile with its country code (01711… → 8801711…) */
export const waNumber = (to: string) => { const d = to.replace(/\D/g, ''); return /^01\d{9}$/.test(d) ? '88' + d : /^1[3-9]\d{8}$/.test(d) ? '880' + d : d; };
const apple = () => typeof navigator !== 'undefined' && /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent);

/** where a target's button goes with this text (and number, and subject) */
export function linkFor(id: string, text: string, to = '', subject = ''): string {
  switch (id) {
    case 'whatsapp': return `https://wa.me/${waNumber(to)}?text=${enc(text)}`;
    case 'telegram': return `https://t.me/share/url?url=${enc(text)}`;
    case 'viber': return `viber://forward?text=${enc(text)}`;
    // iPhone and iPad read the body after '&', others after '?'
    case 'sms': return `sms:${to.replace(/[^\d+]/g, '')}${apple() ? '&' : '?'}body=${enc(text)}`;
    case 'email': return `mailto:?subject=${enc(subject)}&body=${enc(text)}`;
    case 'gmail': return `https://mail.google.com/mail/?view=cm&fs=1&su=${enc(subject)}&body=${enc(text)}`;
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

export function SendBar({ text, subject, say }: Props) {
  const { t } = useT();
  const [to, setTo] = useState('');
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } };
  const send = async (x: Target) => {
    const s = text().trim();
    if (!s) { say('পাঠানোর মতো লেখা নেই'); return; }
    if (x.copy) {
      const ok = await copy(s);
      if (ok) say('লেখা কপি হয়েছে; {app}-এ চেপে ধরে Paste করুন', { app: x.name }); else say('কপি করা গেল না');
    }
    go(linkFor(x.id, s, to, subject));
  };
  return (
    <div className="send-bar" data-testid="send-bar" role="toolbar" aria-label={t('পাঠান')}>
      <span className="send-title">{t('পাঠান')}</span>
      <input className="send-to" type="tel" inputMode="tel" autoComplete="off" data-testid="send-to" value={to} onChange={(e) => setTo(e.target.value)}
        placeholder={t('নম্বর (ঐচ্ছিক)')} title={t('WhatsApp আর SMS এই নম্বরে যাবে; খালি রাখলে অ্যাপে নিজে বেছে নেবেন')} />
      {TARGETS.map((x) => (
        <button key={x.id} type="button" className="send-btn" data-testid={'send-' + x.id} onPointerDown={(e) => e.preventDefault()} onClick={() => void send(x)}
          title={x.copy ? t('লেখা কপি হবে, তারপর {app} খুলবে', { app: x.name }) : x.name}>
          <span aria-hidden="true">{x.icon}</span> {x.id === 'email' ? t('ইমেইল') : x.name}
        </button>
      ))}
      <button type="button" className="send-btn" data-testid="send-copy" onPointerDown={(e) => e.preventDefault()}
        onClick={async () => { const s = text().trim(); if (s) say((await copy(s)) ? 'লেখা কপি হয়েছে' : 'কপি করা গেল না'); }}>⧉ {t('কপি')}</button>
      {canShare && (
        <button type="button" className="send-btn" data-testid="send-share" onPointerDown={(e) => e.preventDefault()}
          onClick={() => { const s = text().trim(); if (s) void navigator.share({ text: s, title: subject }).catch(() => undefined); }}>⤴ {t('আরও…')}</button>
      )}
    </div>
  );
}
