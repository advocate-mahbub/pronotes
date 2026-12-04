/** Word's File tab (backstage), decisions.md 152: every whole-document action lives here, once.
 *  হোম (recent), নিউ, ওপেন, ইনফো, সেভ, সেভ অ্যাজ, প্রিন্ট, এক্সপোর্ট, ক্লোজ, অপশনস. */
import { OPEN_ACCEPT } from '../import';
import { useEffect, useRef, useState } from 'react';
import type { Doc, DocKind, Folder } from '../storage';
import { kindOf } from '../storage';
import { formatDateTime, useT } from '../i18n';
import { InfoTable } from './DocSheets';
import { ExportList, type ExportFormat, type OutputMode } from './ShareMenu';

export type FileSection = 'home' | 'new' | 'open' | 'info' | 'save' | 'saveas' | 'print' | 'export';

/** What the app (not the editor) does for the File tab. */
export interface FileActions {
  docs: Doc[];
  folders: Folder[];
  kindIcon: Record<DocKind, string>;
  kindLabel: Record<DocKind, string>;
  onOpen: (id: string) => void;
  onNew: (kind: DocKind) => void;
  /** A .txt / .md file from the device becomes a new draft. */
  onOpenText: (name: string, text: string) => void;
  /** File → Open → ডিভাইস থেকে: any file ProNotes can read (decisions.md 174) */
  onOpenFile: (file: File) => void;
  /** a new draft with this content, opened (Review → তুলনা) */
  onCreate?: (title: string, content: import('@tiptap/core').JSONContent, opts?: { page?: import('../docx-export/page').PageSetup; open?: boolean }) => Promise<void>;
  /** The full list (☰), with folders, search and the per-file ⋯ menu. */
  onShowList: () => void;
  onSaveNow: () => Promise<void>;
  /** Present when Google Drive backup is set up. */
  onDriveBackup?: () => void;
  onSaveAs: (name: string) => Promise<void>;
  onVersions: () => void;
  onTrash: () => void;
  onClose: () => void;
  onOptions: () => void;
}

interface Props {
  file: FileActions;
  doc: Doc;
  title: string;
  /** The text as it is now in the editor (the stored copy can be a moment behind). */
  text: string;
  output: OutputMode;
  setOutput: (m: OutputMode) => void;
  onExport: (f: ExportFormat, mode: 'save' | 'share') => void;
  onPrint: () => void;
  onOpenWordCraft?: () => void;
  onBack: () => void;
}

const NAV: [FileSection, string][] = [
  ['home', 'হোম'], ['new', 'নিউ'], ['open', 'ওপেন'], ['info', 'ইনফো'], ['save', 'সেভ'], ['saveas', 'সেভ অ্যাজ'], ['print', 'প্রিন্ট'], ['export', 'এক্সপোর্ট'],
];
const KINDS: DocKind[] = ['legal', 'note', 'chart'];

export function FileTab(p: Props) {
  const { t, lang } = useT();
  const [sec, setSec] = useState<FileSection>('home');
  const [name, setName] = useState(p.title + ' (কপি)');
  const [busy, setBusy] = useState(false);
  const fileIn = useRef<HTMLInputElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { backRef.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onBack(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [p]);
  const recent = [...p.file.docs].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 12);
  const after = (f: () => void) => () => { p.onBack(); f(); };

  const pane = (() => {
    switch (sec) {
      case 'home':
        return (
          <>
            <h2>{t('সম্প্রতি খোলা')}</h2>
            <ul className="bs-list" data-testid="file-recent">
              {recent.map((d) => (
                <li key={d.id}>
                  <button type="button" className={d.id === p.doc.id ? 'on' : ''} data-testid="file-recent-doc" onClick={after(() => p.file.onOpen(d.id))}>
                    <span className="ki">{p.file.kindIcon[kindOf(d)]}</span>
                    <span className="nm">{d.title}</span>
                    <small>{formatDateTime(d.updatedAt, lang)}</small>
                  </button>
                </li>
              ))}
            </ul>
          </>
        );
      case 'new':
        return (
          <>
            <h2>{t('নিউ')}</h2>
            <div className="bs-tiles">
              {KINDS.map((k) => (
                <button key={k} type="button" className="bs-tile" data-testid={'new-' + k} onClick={after(() => p.file.onNew(k))}>
                  <span className="big">{p.file.kindIcon[k]}</span>{t(p.file.kindLabel[k])}
                </button>
              ))}
            </div>
          </>
        );
      case 'open':
        return (
          <>
            <h2>{t('ওপেন')}</h2>
            <div className="bs-col">
              <button type="button" className="btn" data-testid="file-list" onClick={after(p.file.onShowList)}>☰ {t('ডকুমেন্টের তালিকা')}<small>{t('ফোল্ডার, সার্চ, আর প্রতিটা ফাইলের ⋯ মেনু')}</small></button>
              <button type="button" className="btn" data-testid="file-open-text" onClick={() => fileIn.current?.click()}>{t('ডিভাইস থেকে')}<small>{t('Word (.docx, .doc), .odt, .rtf, .md, .txt — নতুন ড্রাফট হয়ে এডিট করা যায়; PDF, .ai, .eps, .dxf — দেখা, ড্রাফটে আনা, বা অ্যাপে খোলা')}</small></button>
              <input ref={fileIn} type="file" hidden accept={OPEN_ACCEPT} data-testid="file-open-input"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; p.onBack(); p.file.onOpenFile(f); }} />
            </div>
          </>
        );
      case 'info':
        return (
          <>
            <h2 data-testid="file-info-title">{p.title}</h2>
            <InfoTable doc={p.doc} folders={p.file.folders} kindLabel={p.file.kindLabel} text={p.text} />
            <div className="bs-row">
              <button type="button" className="btn" data-testid="file-versions" onClick={after(p.file.onVersions)}>{t('আগের ভার্সন…')}</button>
              <button type="button" className="btn danger" data-testid="file-trash" onClick={after(p.file.onTrash)}>{t('ট্র্যাশে')}</button>
            </div>
          </>
        );
      case 'save':
        return (
          <>
            <h2>{t('সেভ')}</h2>
            <p className="bs-note">{t('ProNotes লেখার সাথে সাথেই এই ডিভাইসে সেভ করে। এখানে চাপলে এখনই সেভ হয়।')}</p>
            <div className="bs-col">
              <button type="button" className="btn primary" data-testid="file-save-now" disabled={busy}
                onClick={async () => { setBusy(true); try { await p.file.onSaveNow(); } finally { setBusy(false); } p.onBack(); }}>{t('এখনই সেভ করুন')}</button>
              {p.file.onDriveBackup && <button type="button" className="btn" data-testid="file-drive" onClick={after(p.file.onDriveBackup)}>{t('Google Drive-এ ব্যাকআপ নিন')}</button>}
            </div>
          </>
        );
      case 'saveas':
        return (
          <>
            <h2>{t('সেভ অ্যাজ')}</h2>
            <p className="bs-note">{t('নতুন নামে একটা কপি হবে, আর সেটাই খুলবে। আসলটা যেমন আছে তেমন থাকবে।')}</p>
            <form className="bs-row" onSubmit={async (e) => { e.preventDefault(); const n = name.trim(); if (!n) return; setBusy(true); try { await p.file.onSaveAs(n); } finally { setBusy(false); } p.onBack(); }}>
              <input className="sel bs-name" data-testid="file-saveas-name" value={name} onChange={(e) => setName(e.target.value)} aria-label={t('নতুন নাম')} />
              <button type="submit" className="btn primary" data-testid="file-saveas-ok" disabled={busy || !name.trim()}>{t('সেভ')}</button>
            </form>
            <p className="bs-note">{t('ফাইল হিসেবে (.docx, .pdf…) রাখতে এক্সপোর্ট দেখুন।')}</p>
          </>
        );
      case 'print':
        return (
          <>
            <h2>{t('প্রিন্ট')}</h2>
            <p className="bs-note">{t('PDF চাইলে প্রিন্টের পাতায় “Save as PDF” (iPad-এ Share → Save to Files) বেছে নিন।')}</p>
            <button type="button" className="btn primary" data-testid="print" onClick={after(p.onPrint)}>🖨 {t('প্রিন্ট')}</button>
          </>
        );
      case 'export':
        return (
          <>
            <h2>{t('এক্সপোর্ট')}</h2>
            <ExportList output={p.output} setOutput={p.setOutput} onExport={p.onExport} onOpenWordCraft={p.onOpenWordCraft} done={p.onBack} />
          </>
        );
    }
  })();

  return (
    <div className="backstage" role="dialog" aria-modal="true" aria-label={t('ফাইল')} data-testid="file-backstage">
      <nav className="bs-nav">
        <button ref={backRef} type="button" className="bs-back" data-testid="file-back" aria-label={t('ফিরে যান')} title={t('ফিরে যান')} onClick={p.onBack}>←</button>
        {NAV.map(([id, label]) => (
          <button key={id} type="button" className={'bs-item' + (sec === id ? ' on' : '')} aria-current={sec === id ? 'page' : undefined} data-testid={'file-' + id} onClick={() => setSec(id)}>{t(label)}</button>
        ))}
        <span className="bs-gap" />
        <button type="button" className="bs-item" data-testid="file-close" onClick={after(p.file.onClose)}>{t('ক্লোজ')}</button>
        <button type="button" className="bs-item" data-testid="file-options" onClick={after(p.file.onOptions)}>{t('অপশনস')}</button>
      </nav>
      <section className="bs-pane" data-testid={'file-pane-' + sec}>{pane}</section>
    </div>
  );
}
