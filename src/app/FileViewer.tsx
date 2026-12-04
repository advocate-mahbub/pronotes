/**
 * File → Open for files that are not text (decisions.md 174): a PDF or Illustrator file (its pages, then: its text
 * as a draft, its pages as pictures in a draft, or PdfCraft / VectorCraft), and drawings and EPS previews (as a
 * picture in a draft, a download, or VectorCraft).
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { JSONContent } from '@tiptap/core';
import type { Note, Opened } from '../import';
import { num, useT } from '../i18n';
import { saveFile } from '../storage/download';

type Say = (m: string, v?: Record<string, string>) => void;
export interface ViewerActions {
  create: (title: string, content: JSONContent, notes: Note[]) => Promise<void>;
  openApp: (app: 'pdfcraft' | 'vectorcraft' | 'wordcraft', file?: { name: string; bytes: ArrayBuffer }) => void;
}
const MAX_PAGES = 40;

export function FileViewer({ opened, close, act, say }: { opened: Extract<Opened, { kind: 'pdf' | 'picture' }>; close: () => void; act: ViewerActions; say: Say }) {
  const { t, lang } = useT();
  const [pages, setPages] = useState<string[]>([]);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const pdf = opened.kind === 'pdf' ? opened : null;
  useEffect(() => {
    if (!pdf) return;
    let stop = false;
    void (async () => {
      try {
        const { openPdf, pdfPageImage } = await import('../import/pdf');
        const doc = await openPdf(pdf.bytes);
        setCount(doc.numPages);
        for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES) && !stop; n++) {
          const img = await pdfPageImage(doc, n, 1000);
          if (!stop) setPages((p) => [...p, img]);
        }
      } catch { if (!stop) say('PDF-টা খোলা গেল না (নষ্ট বা পাসওয়ার্ড দেওয়া)'); }
    })();
    return () => { stop = true; };
  }, [pdf]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [close]);
  const title = opened.name.replace(/\.[^.]+$/, '');
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); close(); } catch { say('কাজটা করা গেল না'); } finally { setBusy(false); } };
  const asText = () => run(async () => {
    const { pdfToDoc } = await import('../import/pdf');
    const d = await pdfToDoc(pdf!.bytes, opened.name);
    await act.create(d.title, d.content, d.notes);
  });
  const asPictures = () => run(async () => {
    const { openPdf, pdfPageImage } = await import('../import/pdf');
    const doc = await openPdf(pdf!.bytes);
    const content: JSONContent[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      if (n > 1) content.push({ type: 'pageBreak' });
      content.push({ type: 'image', attrs: { src: await pdfPageImage(doc, n, 1400), width: 620 } });
    }
    await act.create(title, { type: 'doc', content }, doc.numPages > MAX_PAGES ? [['প্রথম {n} পাতা আনা হয়েছে', { n: num(MAX_PAGES, lang) }]] : ['পাতাগুলো ছবি হিসেবে এসেছে: ওপরে লেখা, কমেন্ট বা ড্রয়িং বক্স দিয়ে দাগ দেওয়া যায়']);
  });
  return createPortal(
    <div className="fv-back" role="dialog" aria-modal="true" aria-label={opened.name} data-testid="file-viewer" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="fv glass">
        <header>
          <b className="fv-name">{opened.name}</b>
          {pdf && <small className="muted" data-testid="fv-pages">{t('{n} পাতা', { n: num(count, lang) })}</small>}
          <button type="button" className="tb" aria-label={t('বন্ধ')} title={t('বন্ধ')} onClick={close}>✕</button>
        </header>
        <div className="fv-actions">
          {pdf && (
            <>
              <button type="button" className="btn primary" disabled={busy} data-testid="fv-text" onClick={() => void asText()}>✎ {t('লেখাটা নতুন ড্রাফটে (এডিট করা যায়)')}</button>
              <button type="button" className="btn" disabled={busy} data-testid="fv-pictures" onClick={() => void asPictures()}>🖼 {t('পাতাগুলো ছবি হিসেবে ড্রাফটে')}</button>
              <button type="button" className="btn" disabled={busy} data-testid="fv-app" onClick={() => { act.openApp(pdf.ai ? 'vectorcraft' : 'pdfcraft', { name: opened.name, bytes: pdf.bytes }); close(); say(pdf.ai ? 'VectorCraft খুলছে — সেখানে ফাইল → ওপেন দিয়ে ফাইলটা বেছে নিন' : 'PdfCraft খুলছে — সেখানে ফাইলটা বেছে নিন'); }}>
                {pdf.ai ? '✒ ' + t('VectorCraft-এ এডিট') : '📄 ' + t('PdfCraft-এ (লেখা, সই, পাতা)')}
              </button>
            </>
          )}
          {opened.kind === 'picture' && (
            <>
              <button type="button" className="btn primary" disabled={busy} data-testid="fv-insert" onClick={() => void run(() => act.create(title, { type: 'doc', content: [{ type: 'image', attrs: { src: opened.src, width: 620 } }] }, opened.notes))}>🖼 {t('নতুন ড্রাফটে ছবি হিসেবে')}</button>
              <button type="button" className="btn" data-testid="fv-download" onClick={() => {
                if (opened.svg) void saveFile(title + '.svg', new Blob([opened.svg], { type: 'image/svg+xml' }));
                else void fetch(opened.src).then((r) => r.blob()).then((b) => saveFile(title + '.png', b));
              }}>⤓ {t(opened.svg ? 'SVG হিসেবে সেভ' : 'PNG হিসেবে সেভ')}</button>
              {opened.app && (
                <button type="button" className="btn" data-testid="fv-app" onClick={() => {
                  if (opened.svg) void saveFile(title + '.svg', new Blob([opened.svg], { type: 'image/svg+xml' }));
                  act.openApp('vectorcraft'); close();
                  say('VectorCraft খুলছে — সেভ হওয়া SVG-টা সেখানে ফাইল → ওপেন দিয়ে খুলে এডিট করুন');
                }}>✒ {t('VectorCraft-এ এডিট')}</button>
              )}
            </>
          )}
        </div>
        {opened.kind === 'picture' && opened.notes.length > 0 && <p className="muted fv-note">{opened.notes.map((n) => (typeof n === 'string' ? t(n) : t(n[0], n[1]))).join(' · ')}</p>}
        <div className="fv-body" data-testid="fv-body">
          {opened.kind === 'picture' && <img src={opened.src} alt={opened.name} data-testid="fv-image" />}
          {pdf && pages.map((src, i) => <img key={i} src={src} alt={t('পাতা {n}', { n: num(i + 1, lang) })} data-testid="fv-page" />)}
          {pdf && pages.length < Math.min(count || 1, MAX_PAGES) && <p className="muted">{t('পাতা আঁকছি…')}</p>}
          {pdf && count > MAX_PAGES && <p className="muted">{t('প্রথম {n} পাতা দেখানো হলো', { n: num(MAX_PAGES, lang) })}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
