/**
 * "অ্যাপস" workspace: the Craft apps (WordCraft, PdfCraft, GridCraft, DeckCraft …) inside ProNotes.
 * The running app stays alive while you go back to the drafts or to the app list (▦ hides it, it does
 * not close it), so coming back finds it as it was. While an app is shown, ProNotes' own header steps
 * aside and only a thin bar stays: ← অ্যাপস · name · state · ✎ ProNotes.
 * Each app is the official, unchanged web build served from the apps address
 * (apps.mahbuburrahman.bd/apps/<id>/<version>/, decisions.md 105), framed there by the Craft host page,
 * which ProNotes frames and talks to with postMessage. Files it saves land in ProNotes' "pronotes-craft" database on this
 * device (store.ts) and can be downloaded from here. ProNotes' own editor and data are untouched.
 */
import { UserApps, appsOrigin } from './UserApps';
import { diaryUrl } from './diary-key';
import { omni, type OmniKind } from './omni';
import type { BridgeConfig } from '../../apps-site/protocol';
import type { BornonaConfig } from '../editor';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../i18n';
import { saveFile } from '../storage/download';
import { craftApp, craftHostUrl, enabledCraftApps, readBridgeMessage, readHostMessage, runCommand, type CraftApp, type CraftHostIn } from './bridge';
import { deleteCraftFile, getCraftFile, listCraftFiles, saveCraftFile, type CraftFileInfo } from './store';
import './craft.css';

type Status = 'checking' | 'loading' | 'ready' | 'slow' | 'failed' | 'missing';
const SLOW_MS = 45_000;

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const when = (t: number) => new Date(t).toLocaleString();

/** A file to open as soon as the app is ready (e.g. the draft sent from ProNotes as .docx). */
export interface CraftOpenFile { name: string; bytes: ArrayBuffer }

/** A draft handed over from ProNotes (Share → "WordCraft-এ খুলুন"); n changes with every hand-over. */
export interface CraftHandoff { app: string; file: CraftOpenFile; n: number }
export type CraftView = 'launcher' | 'app';

interface Props {
  /** The Apps workspace is on screen (false: the drafts are shown, the running app waits). */
  visible: boolean;
  /** Open straight into this app (the /word/ address). */
  initialApp?: string | null;
  handoff?: CraftHandoff | null;
  /** Back to the drafts; the running app keeps running. */
  onShowDrafts: () => void;
  /** ▦ → ডিকশনারি (decisions.md 92). */
  onOpenDictionary?: () => void;
  /** Tells ProNotes whether an app fills the screen (its header then steps aside). */
  onViewChange?: (v: CraftView) => void;
  say: (m: string, v?: Record<string, string | number>) => void;
  /** ProNotes' typing settings for the user's own apps (আমার অ্যাপ), and the language switch. */
  typing?: { cfg: BridgeConfig; onToggleLanguage: () => void; keyboard?: { on: boolean; compact: boolean; getConfig: () => BornonaConfig } };
}

export function CraftWorkspace({ visible, initialApp, handoff, onShowDrafts, onOpenDictionary, onViewChange, say, typing }: Props) {
  const { t, lang } = useT();
  // the running app (its iframe stays alive) and what is on screen
  const [app, setApp] = useState<CraftApp | null>(() => craftApp(initialApp) ?? null);
  const [view, setView] = useState<CraftView | 'mine'>(() => (craftApp(initialApp) ? 'app' : 'launcher'));
  // আমার অ্যাপ: once opened it stays (its apps keep running) until the page is reloaded
  const [mineOn, setMineOn] = useState(false);
  const [run, setRun] = useState(0); // a new number restarts the app (fresh iframe)
  const [files, setFiles] = useState<CraftFileInfo[]>([]);
  const [status, setStatus] = useState<Status>('checking');
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const pending = useRef<{ name: string; bytes: ArrayBuffer } | null>(null);

  useEffect(() => { onViewChange?.(visible ? (view === 'mine' ? 'app' : view) : 'launcher'); }, [visible, view, onViewChange]);

  const refresh = useCallback(async () => {
    try { setFiles(await listCraftFiles()); } catch { setFiles([]); }
  }, []);
  useEffect(() => { if (visible) void refresh(); }, [refresh, visible, view]);

  // an app (re)started: find out if its files are on this site, then wait for its "ready"
  useEffect(() => {
    if (!app) return;
    ready.current = false;
    setDirty(false);
    setError('');
    setStatus('checking');
    let gone = false;
    // the host page on the apps address checks that the app is there (it says "missing" if not)
    setStatus('loading');
    const slow = setTimeout(() => { if (!gone && !ready.current && app.bridge === 'parent') setStatus((s) => (s === 'loading' ? 'slow' : s)); }, SLOW_MS);
    if (app.bridge !== 'parent') say('{app}: এখানে Save বা Export করলে সাধারণ ডাউনলোড হবে', { app: app.name });
    return () => { gone = true; clearTimeout(slow); };
  }, [app, run]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = useCallback((name: string, bytes: ArrayBuffer) => {
    const w = frame.current?.contentWindow;
    if (!app || !w) return;
    w.postMessage({ pn: 'craft', op: 'open', name, bytes } satisfies CraftHostIn, appsOrigin(), [bytes]);
  }, [app]);

  // messages from the host page (only our own frame, on the apps address), carrying the app's own
  useEffect(() => {
    if (!app) return;
    const onMessage = async (e: MessageEvent) => {
      const m = readHostMessage(e, frame.current, appsOrigin());
      if (!m) return;
      if (m.op === 'missing') return setStatus('missing');
      if (m.op === 'loaded') { if (app.bridge !== 'parent') setStatus('ready'); return; }
      if (m.op !== 'event' || app.bridge !== 'parent') return;
      const ev = readBridgeMessage(app.id, m.data);
      if (!ev) return;
      if (ev.kind === 'ready') {
        ready.current = true;
        setStatus('ready');
        // the host page has added the Bangla fonts already; now the waiting file or a blank one
        const p = pending.current;
        pending.current = null;
        if (p) send(p.name, p.bytes);
        else void runCommand(frame.current, app.id, 'file.new').catch(() => {});
      } else if (ev.kind === 'save') {
        try {
          await saveCraftFile(app.id, ev.name, ev.bytes);
          say('{name} এই ডিভাইসে রাখা হলো', { name: ev.name });
          void refresh();
        } catch {
          say('ফাইলটা এই ডিভাইসে রাখা গেল না; ডাউনলোড করে দেওয়া হচ্ছে');
          void saveFile(ev.name, new Blob([ev.bytes]));
        }
      } else if (ev.kind === 'dirty') setDirty(ev.dirty);
      else if (ev.kind === 'failed') { setStatus('failed'); setError(ev.error); }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [app, refresh, say, send]);

  // never lose unsaved work by closing the tab
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  /** Show this app; if another one is running, it is closed first (asks when it has unsaved work). */
  const start = (a: CraftApp, file?: { name: string; bytes: ArrayBuffer }): boolean => {
    if (app && app.id === a.id && status !== 'failed' && status !== 'missing') {
      if (file) {
        if (dirty && !confirm(t('এই অ্যাপে সেভ না করা পরিবর্তন আছে। তবুও অন্য ফাইল খুলবেন?'))) return false;
        if (ready.current) send(file.name, file.bytes);
        else pending.current = file;
      }
      setView('app');
      return true;
    }
    if (app && dirty && !confirm(t('{app}-এ সেভ না করা পরিবর্তন আছে। তবুও বন্ধ করে {next} খুলবেন?', { app: app.name, next: a.name }))) return false;
    pending.current = file ?? null;
    setApp(a);
    setRun((n) => n + 1);
    setView('app');
    return true;
  };
  /** Close the running app (frees its memory). */
  const stop = () => {
    if (!app) return;
    if (dirty && !confirm(t('এই অ্যাপে সেভ না করা পরিবর্তন আছে। তবুও বন্ধ করবেন?'))) return;
    setApp(null);
    setDirty(false);
    setView('launcher');
  };

  // a draft handed over from ProNotes
  const lastHandoff = useRef(0);
  useEffect(() => {
    if (!handoff || handoff.n === lastHandoff.current) return;
    lastHandoff.current = handoff.n;
    const a = craftApp(handoff.app);
    if (a) start(a, handoff.file.bytes.byteLength ? handoff.file : undefined); // no bytes: just open the app
  }, [handoff]); // eslint-disable-line react-hooks/exhaustive-deps

  const download = async (id: string) => { const f = await getCraftFile(id); if (f) await saveFile(f.name, new Blob([f.bytes])); };
  const remove = async (f: CraftFileInfo) => {
    if (!confirm(t('{name} এই ডিভাইস থেকে মুছে ফেলবেন?', { name: f.name }))) return;
    await deleteCraftFile(f.id);
    void refresh();
  };
  const openKept = async (f: CraftFileInfo) => {
    const a = craftApp(f.appId);
    const x = await getCraftFile(f.id);
    if (a && x) start(a, { name: x.name, bytes: x.bytes });
  };

  const statusText: Record<Status, string> = {
    checking: 'অ্যাপ খোঁজা হচ্ছে…',
    loading: 'অ্যাপ লোড হচ্ছে… (প্রথমবার কিছুটা সময় লাগে)',
    ready: dirty ? 'সেভ না করা পরিবর্তন আছে' : 'প্রস্তুত',
    slow: 'অ্যাপ এখনো সাড়া দিচ্ছে না — ইন্টারনেট ধীর হতে পারে',
    failed: 'অ্যাপ চালু হলো না',
    missing: 'এই সাইটে অ্যাপটির ফাইল নেই',
  };
  const busy = status === 'checking' || status === 'loading' || status === 'slow';

  return (
    <section className={'craft' + ((view === 'app' && app) || view === 'mine' ? ' craft-running' : '')} hidden={!visible} data-testid="craft">
      {view === 'launcher' && (
        <div className="craft-launcher" data-testid="craft-launcher">
          <header className="craft-bar">
            <strong>{t('অ্যাপস')}</strong>
            <span className="craft-spacer" />
            <button type="button" className="btn small" data-testid="craft-close" onClick={onShowDrafts}>✎ {t('ড্রাফটে ফিরুন')}</button>
          </header>
          {app && (
            <div className="craft-running-card" data-testid="craft-running">
              <span>{t('চলছে')}: <strong>{app.name}</strong>{dirty ? ' · ' + t('সেভ না করা পরিবর্তন আছে') : ''}</span>
              <button type="button" className="btn small primary" data-testid="craft-resume" onClick={() => setView('app')}>{t('ফিরে যান')}</button>
              <button type="button" className="btn small" data-testid="craft-stop" onClick={stop}>{t('বন্ধ করুন')}</button>
            </div>
          )}
          {/* one search box for everything (decisions.md 193): a Tender number, a court, a case, a section, a law */}
          <OmniBox />
          {/* the apps as icons, like a phone's home screen (decisions.md 91); held, what the app is */}
          <div className="craft-icons" data-testid="craft-icons">
            {enabledCraftApps().map((a) => (
              <AppIcon key={a.id} testid={'craft-app-' + a.id} name={a.name} img={CRAFT_ICONS[a.id]} running={app?.id === a.id}
                about={t(a.label) + ' · v' + a.version + (app?.id === a.id ? ' · ' + t('চলছে') : '')} onOpen={() => start(a)} />
            ))}
            {onOpenDictionary && <AppIcon testid="craft-dictionary" name={t('ডিকশনারি')} glyph={DICT_GLYPH} about={t('আইনের শব্দ English ↔ বাংলা, আর Oxford 3000/5000 — এই ডিভাইসে, ইন্টারনেট ছাড়াও')} onOpen={onOpenDictionary} />}
            {/* inheritance and hissa live on the apps address (decisions.md 96): a new tab, so ProNotes stays as it was */}
            <AppIcon testid="craft-inheritance" name={t('উত্তরাধিকার')} glyph={LAW_GLYPH}
              about={t('মুসলিম, হিন্দু ও খ্রিস্টান উত্তরাধিকারের অংশ, আর হিস্যা অনুযায়ী জমি ভাগ — নতুন ট্যাবে')}
              onOpen={() => window.open(`${appsOrigin()}/inheritance/?lang=${lang}`, '_blank', 'noopener')} />
            {/* the case diary (decisions.md 121): on the apps address; its data stays on the device */}
            <AppIcon testid="craft-diary" name={t('কেস ডায়েরি')} glyph={DIARY_GLYPH}
              about={t('আদালতের দৈনিক ডায়েরি: আগের ও পরের তারিখ, পদক্ষেপ — তথ্য শুধু এই ডিভাইসে — নতুন ট্যাবে')}
              onOpen={() => window.open(diaryUrl(appsOrigin(), lang), '_blank', 'noopener')} />
            {/* the law book (decisions.md 119): every law of Bangladesh, in force or repealed, on the apps address */}
            <AppIcon testid="craft-laws" name={t('রিসার্চ')} glyph={BOOK_GLYPH}
              about={t('বাংলাদেশের সব আইন — কোনটা চালু, কোনটা রহিত; নাম বা সন লিখে খুঁজুন — নতুন ট্যাবে')}
              onOpen={() => window.open(`${appsOrigin()}/laws/?lang=${lang}`, '_blank', 'noopener')} />
            {/* the legal news portal (decisions.md 180): headlines, gazettes, bar notices, on the apps address */}
            <AppIcon testid="craft-legal-news" name={t('লিগাল নিউজ')} glyph={NEWS_GLYPH}
              about={t('বাংলাদেশের আইনি খবর, গেজেট, আদালত ও বারের নোটিশ, শোক সংবাদ — প্রতি ১৫ মিনিটে হালনাগাদ — নতুন ট্যাবে')}
              onOpen={() => window.open(`${appsOrigin()}/legal-news/?lang=${lang}`, '_blank', 'noopener')} />
            {/* the Draft Library (decisions.md 218): court drafts, contracts, deeds and forms, on the apps address */}
            <AppIcon testid="craft-drafts" name={t('ড্রাফট লাইব্রেরি')} glyph={DRAFT_GLYPH}
              about={t('আদালতের ড্রাফট, চুক্তি, দলিল ও ফরম — বাংলা ও ইংরেজি; প্রথম অংশ ফ্রি, Word বা PDF নামানো যায় — নতুন ট্যাবে')}
              onOpen={() => window.open(`${appsOrigin()}/drafts/?lang=${lang}`, '_blank', 'noopener')} />
            {/* the Custom Layout Generator (decisions.md 107), on the apps address too */}
            <AppIcon testid="craft-layout" name={t('লেআউট বানান')} glyph={KBD_GLYPH}
              about={t('নিজের কিবোর্ড লেআউট সাজান, Avro, OpenBangla বা Keyman ফাইল নিন — নতুন ট্যাবে')}
              onOpen={() => window.open(`${appsOrigin()}/layout/?lang=${lang}`, '_blank', 'noopener')} />
            {/* testing the Android app (.apk) on a real phone in the cloud: Samsung Remote Test Lab, free with a Samsung
                account; it cannot sit inside ProNotes (its own sign-in), so a new tab (decisions.md 116) */}
            <AppIcon testid="craft-android-test" name={t('Android পরীক্ষা')} glyph={APK_GLYPH}
              about={t('Samsung Remote Test Lab: ক্লাউডের আসল Galaxy ফোনে .apk বসিয়ে চালান — Samsung account দিয়ে, ফ্রি — নতুন ট্যাবে')}
              onOpen={() => window.open('https://developer.samsung.com/remote-test-lab', '_blank', 'noopener')} />
            {typing && (
              <AppIcon testid="craft-mine" name={t('আমার অ্যাপ')} glyph={MINE_GLYPH} running={mineOn}
                about={t('নিজের ওয়েব অ্যাপ (.zip) যোগ করুন ও চালান; লেখার ঘরে ProNotes-এর কিবোর্ড লেআউট') + ' · ' + (mineOn ? t('চলছে') : 'apps.mahbuburrahman.bd')}
                onOpen={() => { setMineOn(true); setView('mine'); }} />
            )}
          </div>
          <p className="craft-note">{t('অ্যাপগুলো ArtCraft-এর ওপেন-সোর্স (MIT/Apache-2.0) web build, অপরিবর্তিত অবস্থায় এই সাইট থেকে চলে। ProNotes-এর সাথে এদের দলের কোনো সম্পর্ক নেই।')}</p>
          <h3 className="craft-h">{t('এই ডিভাইসে রাখা ফাইল')}</h3>
          <ul className="craft-files" data-testid="craft-files">
            {files.length === 0 && <li className="craft-empty">{t('এখনো কোনো ফাইল রাখা হয়নি')}</li>}
            {files.map((f) => (
              <li key={f.id}>
                <span className="craft-file-name" title={f.name}>{f.name}</span>
                <small>{(craftApp(f.appId)?.name ?? f.appId) + ' · '}{kb(f.size)} · {when(f.updatedAt)}</small>
                <span className="craft-file-actions">
                  {craftApp(f.appId)?.bridge === 'parent' && <button type="button" className="btn small" onClick={() => void openKept(f)}>{t('খুলুন')}</button>}
                  <button type="button" className="btn small" onClick={() => void download(f.id)}>{t('ডাউনলোড')}</button>
                  <button type="button" className="btn small" onClick={() => void remove(f)}>{t('মুছুন')}</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {app && (
        <div className="craft-app" hidden={view !== 'app'} data-testid="craft-app">
          <header className="craft-slim">
            <button type="button" className="craft-slim-btn" data-testid="craft-back" onClick={() => setView('launcher')}>← {t('অ্যাপস')}</button>
            <strong>{app.name}</strong>
            <span className={'craft-dot ' + status + (dirty ? ' dirty' : '')} data-testid="craft-status" role="status" title={t(statusText[status])} aria-label={t(statusText[status])}>
              <span className="craft-dot-text">{t(statusText[status])}</span>
            </span>
            <span className="craft-spacer" />
            <button type="button" className="craft-slim-btn" data-testid="craft-drafts" onClick={onShowDrafts}>✎ ProNotes</button>
          </header>
          {status === 'failed' && <p className="craft-error" role="alert">{t('অ্যাপ চালু হলো না। এই ব্রাউজারে WebGPU বা WebGL2 নেই, বা মেমরি কম।')} {error && <code>{error}</code>}</p>}
          {status === 'missing' ? (
            <p className="craft-error" role="alert">{t('অ্যাপটির ফাইল এই build-এ নেই। কম্পিউটারে চালান: npm run craft:fetch')}</p>
          ) : (
            <div className="craft-stage">
              {status !== 'checking' && (
                <iframe key={app.id + app.version + ':' + run} ref={frame} className="craft-frame" title={app.name} data-testid="craft-frame"
                  src={craftHostUrl(app, appsOrigin(), location.origin)} allow="fullscreen; clipboard-read; clipboard-write" allowFullScreen />
              )}
              {busy && <div className="craft-loading" role="status"><span className="craft-spinner" aria-hidden="true" />{t(statusText[status])}</div>}
            </div>
          )}
        </div>
      )}
      {typing && mineOn && (
        <div className="craft-app" hidden={view !== 'mine'} data-testid="user-apps">
          <header className="craft-slim">
            <button type="button" className="craft-slim-btn" data-testid="user-apps-back" onClick={() => setView('launcher')}>← {t('অ্যাপস')}</button>
            <strong>{t('আমার অ্যাপ')}</strong>
            <span className="craft-spacer" />
            <button type="button" className="craft-slim-btn" onClick={onShowDrafts}>✎ ProNotes</button>
          </header>
          <UserApps cfg={typing.cfg} onToggleLanguage={typing.onToggleLanguage} keyboard={typing.keyboard} />
        </div>
      )}
    </section>
  );
}

// the apps' own icons, from their open-source repositories (MIT/Apache-2.0) (decisions.md 91)
const CRAFT_ICONS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/craft-icons/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
    .map(([path, url]) => [path.replace(/^.*\/|\.webp$/g, ''), url]),
);
const DICT_GLYPH = (
  <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
    <rect width="48" height="48" rx="11" fill="#0d1829" />
    <path d="M13 12.5h15a6 6 0 0 1 6 6V36H19a6 6 0 0 1-6-6z" fill="#f1e6cf" />
    <path d="M19 36a6 6 0 0 1-6-6" fill="none" stroke="#c8a45d" strokeWidth="2" />
    <path d="M24 16v14M18.5 19h11M19.5 19l-2.5 5.5h5zM28.5 19l-2.5 5.5h5z" fill="none" stroke="#0d1829" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M21 30h6" stroke="#0d1829" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);
const LAW_GLYPH = (
  <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
    <rect width="48" height="48" rx="11" fill="#1d3b2f" />
    {[[11, 11], [20.5, 11], [30, 11], [11, 20.5], [20.5, 20.5], [30, 20.5], [11, 30], [20.5, 30], [30, 30]].map(([x, y], i) =>
      <rect key={i} x={x} y={y} width="7" height="7" rx="1.5" fill={i === 4 ? '#c8a45d' : '#f1e6cf'} />)}
  </svg>
);
const KBD_GLYPH = (
  <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
    <rect width="48" height="48" rx="11" fill="#28324a" />
    <rect x="8" y="14" width="32" height="20" rx="3" fill="#f1e6cf" />
    {[[11, 17], [16, 17], [21, 17], [26, 17], [31, 17], [11, 22], [16, 22], [21, 22], [26, 22], [31, 22]].map(([x, y], i) =>
      <rect key={i} x={x} y={y} width="4" height="3.4" rx=".8" fill={i === 2 ? '#c8a45d' : '#28324a'} />)}
    <rect x="15" y="27.5" width="18" height="3.4" rx=".8" fill="#28324a" />
  </svg>
);
const DIARY_GLYPH = (
  <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
    <rect width="48" height="48" rx="11" fill="#5a2a1e" />
    <rect x="12" y="11" width="24" height="27" rx="3" fill="#f1e6cf" />
    <rect x="12" y="11" width="24" height="7" rx="3" fill="#c8a45d" />
    <path d="M17 23h14M17 28h14M17 33h9" stroke="#5a2a1e" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const BOOK_GLYPH = (
  <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
    <rect width="48" height="48" rx="11" fill="#0b1f4b" />
    <path d="M13 12h17a4 4 0 0 1 4 4v20H17a4 4 0 0 1-4-4z" fill="#f1e6cf" />
    <path d="M13 32a4 4 0 0 1 4-4h17v8H17a4 4 0 0 1-4-4z" fill="#c8a45d" />
    <path d="M18 17h11M18 21h8" stroke="#0b1f4b" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const NEWS_GLYPH = (
  <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
    <rect width="48" height="48" rx="11" fill="#7a1f2b" />
    <rect x="10" y="12" width="28" height="24" rx="3" fill="#f1e6cf" />
    <rect x="14" y="16" width="9" height="8" rx="1" fill="#c8a45d" />
    <path d="M26 17h8M26 21h8M14 28h20M14 32h14" stroke="#7a1f2b" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const DRAFT_GLYPH = (
  <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
    <rect width="48" height="48" rx="11" fill="#0b1f4b" />
    <path d="M15 9h13l7 7v23a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2z" fill="#f1e6cf" />
    <path d="M28 9v7h7" fill="#c8a45d" />
    <path d="M18 22h12M18 26h12M18 30h8" stroke="#0b1f4b" strokeWidth="2" strokeLinecap="round" />
    <circle cx="31" cy="35" r="4" fill="#c8a45d" />
  </svg>
);
const APK_GLYPH = (
  <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
    <rect width="48" height="48" rx="11" fill="#1f4d3a" />
    <rect x="15" y="8" width="18" height="32" rx="3.5" fill="#f1e6cf" />
    <rect x="18" y="13" width="12" height="19" rx="1" fill="#1f4d3a" />
    <circle cx="24" cy="36" r="1.6" fill="#1f4d3a" />
    <path d="M21 22.5l2.2 2.2 4-4.4" fill="none" stroke="#c8a45d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const MINE_GLYPH = (
  <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
    <rect width="48" height="48" rx="11" fill="#3a4a6b" />
    {[[11, 11], [27, 11], [11, 27]].map(([x, y]) => <rect key={x + '-' + y} x={x} y={y} width="10" height="10" rx="2.5" fill="#f1e6cf" />)}
    <path d="M32 27v10M27 32h10" stroke="#c8a45d" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

/** One app on the launcher: icon, name under it; a tap opens it, a hold says what it is. */
/** where the one box will look, in words, under the box as the user types */
const OMNI_WHERE: Record<OmniKind, string> = {
  tender: 'কার্যতালিকায় টেন্ডার নম্বর খুঁজবে',
  court: 'কার্যতালিকায় এই কোর্টের মামলা দেখাবে',
  building: 'এই ভবনের বেঞ্চ আর মামলার হিসাব দেখাবে',
  case: 'কার্যতালিকায় এই মামলা খুঁজবে',
  ref: 'রেফারেন্সে (SCOB) খুঁজবে',
  section: 'আইনের বইয়ে সোজা এই ধারায় যাবে',
  law: 'আইনের বইয়ে আইনের নাম খুঁজবে',
};
function OmniBox() {
  const { t, lang } = useT();
  const [v, setV] = useState('');
  const where = omni(v, appsOrigin(), lang, diaryUrl);
  const go = () => { if (where) window.open(where.url, '_blank', 'noopener'); };
  return (
    <form className="craft-omni" role="search" data-testid="omni" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <input type="search" enterKeyHint="search" value={v} onChange={(e) => setV(e.target.value)} data-testid="omni-in"
        placeholder={t('খুঁজুন: টেন্ডার ১৪৯৫৫ · অ্যানেক্স ২৩ · ৪৯৮, দণ্ডবিধি · Civil Revision 246/2025')} aria-label={t('সব জায়গায় খুঁজুন')} />
      <button type="submit" className="btn small primary" disabled={!where} data-testid="omni-go">{t('খুঁজুন')}</button>
      {where && <p className="craft-omni-where" data-testid="omni-where" data-kind={where.kind}>{t(OMNI_WHERE[where.kind])} ↗</p>}
    </form>
  );
}

function AppIcon({ testid, name, img, glyph, running, about, onOpen }: { testid: string; name: string; img?: string; glyph?: ReactNode; running?: boolean; about: string; onOpen: () => void }) {
  const [info, setInfo] = useState(false);
  const hold = useRef<{ timer: number; fired: boolean } | null>(null);
  return (
    <div className={'app-icon' + (running ? ' running' : '')}>
      <button type="button" data-testid={testid} title={about} aria-label={name + ' — ' + about}
        onPointerDown={() => { hold.current = { fired: false, timer: window.setTimeout(() => { if (hold.current) hold.current.fired = true; setInfo(true); }, 500) }; }}
        onPointerUp={() => { if (hold.current) clearTimeout(hold.current.timer); }}
        onPointerLeave={() => { if (hold.current) clearTimeout(hold.current.timer); }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => { if (hold.current?.fired) { hold.current = null; return; } setInfo(false); onOpen(); }}>
        <span className="app-icon-img">{img ? <img src={img} alt="" draggable={false} /> : glyph ?? <span className="app-icon-letter">{name.slice(0, 1)}</span>}</span>
        <span className="app-icon-name">{name}</span>
        {running && <span className="app-icon-dot" aria-hidden="true" />}
      </button>
      {info && <p className="app-icon-info" role="note" data-testid={testid + '-info'} onClick={() => setInfo(false)}>{about}</p>}
    </div>
  );
}
