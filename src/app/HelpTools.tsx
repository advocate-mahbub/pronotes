/**
 * The Help tab (decisions.md 172): "কী করতে চান?" finds a tool and shows where it is (the tab opens and the button
 * flashes), the keyboard shortcuts, what is new, and the app's own information and updates.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { num, useT } from '../i18n';
import { Popover } from './ui';
import { WORD_SHORTCUTS, showKeys } from '../editor/word-shortcuts';
import { checkForUpdate, isStandalone, pwaSupported } from './pwa';
import type { RibbonTab } from './Ribbon';
import { findHelp, type HelpItem } from './help-items';
export { HELP_ITEMS, findHelp, type HelpItem } from './help-items';

type Group = (label: string, children: React.ReactNode, id?: string) => React.ReactNode;
type Say = (m: string, v?: Record<string, string>) => void;
const WHATS_NEW: [string, string][] = [
  ['172', 'হেল্প ট্যাব: টুল খোঁজা, শর্টকাট, নতুন কী, অ্যাপের তথ্য'],
  ['171', 'মেইলিং: খাম আর মেইল মার্জ'],
  ['170', 'ভিউ: নেভিগেশন, ফোকাস, রিড মোড'],
  ['166–169', 'রিভিউ: ট্র্যাক চেঞ্জেস, তুলনা, বানান, পড়ে শোনান, অনুবাদ, এডিট বন্ধ'],
  ['165', 'ড্র ট্যাব: ড্রয়িং বক্স'],
  ['162–164', 'রেফারেন্স: ফুটনোট, সূচিপত্র, অথরিটির তালিকা'],
  ['161', 'কন্টাক্টস আর গ্রুপে পাঠানো'],
];

export function HelpTab({ group, tabs, tabLabel, go, say }: { group: Group; tabs: RibbonTab[]; tabLabel: (tab: RibbonTab) => string; go: (h: HelpItem) => void; say: Say }) {
  const { t, lang } = useT();
  const [q, setQ] = useState('');
  const box = useRef<HTMLInputElement>(null);
  const hits = findHelp(q, tabs, t);
  // the list floats over the page (the ribbon row would cut it off)
  const r = q.trim() ? box.current?.getBoundingClientRect() : undefined;
  return (
    <>
      {group(t('কী করতে চান?'), (
        <div className="help-search">
          <input ref={box} className="sel" type="search" data-testid="help-search" placeholder={t('যেমন: ফুটনোট, খাম, বানান')} value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) go(hits[0]); }} />
          {q.trim() && createPortal(
            <div className="menu help-hits" data-testid="help-hits" style={r ? { top: r.bottom + 4, left: r.left } : undefined}>
              {hits.length ? hits.slice(0, 8).map((h) => (
                <button key={h.tab + h.id} type="button" data-testid="help-hit" onClick={() => { go(h); setQ(''); }}>
                  {t(h.label)} <small className="muted">— {t(tabLabel(h.tab))}</small>
                </button>
              )) : <p className="muted">{t('পাওয়া গেল না')}</p>}
            </div>, document.body,
          )}
        </div>
      ), 'g-tellme')}
      {group(t('সাহায্য'), (
        <>
          <Popover label={<span className="dz-lbl">⌨ {t('শর্টকাট')}</span>} title={t('কিবোর্ড শর্টকাট (Word-এর মতো)')} testid="help-shortcuts" className="tb wide">
            {() => (
              <div className="menu help-panel" data-testid="help-shortcuts-panel">
                {([['char', 'অক্ষর'], ['para', 'প্যারা'], ['edit', 'লেখা ও চিহ্ন'], ['file', 'ফাইল']] as const).map(([g, label]) => (
                  <div key={g}>
                    <h4 className="sub-h">{t(label)}</h4>
                    <table className="kb-shortcuts"><tbody>
                      {WORD_SHORTCUTS.filter((s) => s.group === g).map((s) => <tr key={s.keys}><td><kbd>{showKeys(s.keys)}</kbd></td><td>{t(s.what)}</td></tr>)}
                    </tbody></table>
                  </div>
                ))}
              </div>
            )}
          </Popover>
          <Popover label={<span className="dz-lbl">✨ {t('নতুন কী')}</span>} title={t('সাম্প্রতিক নতুন সুবিধা')} testid="help-new" className="tb wide">
            {() => (
              <div className="menu help-panel" data-testid="help-new-panel">
                {WHATS_NEW.map(([n, s]) => <p key={n}><b>{t(s)}</b> <small className="muted">({t('সিদ্ধান্ত')} {lang === 'en' ? n : n.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)])})</small></p>)}
              </div>
            )}
          </Popover>
          <Popover label={<span className="dz-lbl">ℹ {t('অ্যাপের তথ্য')}</span>} title={t('অ্যাপের তথ্য: জায়গা কতটা লাগছে, অফলাইন, আপডেট')} testid="help-about" className="tb wide">
            {() => <About say={say} />}
          </Popover>
        </>
      ), 'g-help')}
    </>
  );
}

function About({ say }: { say: Say }) {
  const { t, lang } = useT();
  const [used, setUsed] = useState<string>('…');
  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => setUsed(e.usage != null ? `${num(Math.round(e.usage / 1024 / 102.4) / 10, lang)} MB` : '—')).catch(() => setUsed('—'));
  }, [lang]);
  return (
    <div className="menu help-panel" data-testid="help-about-panel">
      <p>ProNotes</p>
      <p>{t('এই ডিভাইসে জায়গা লাগছে')}: <b data-testid="help-storage">{used}</b></p>
      <p>{t('অফলাইনে চলে')}: <b>{t(pwaSupported() ? 'হ্যাঁ' : 'না (এই ঠিকানায় নয়)')}</b> · {t('অ্যাপ হিসেবে খোলা')}: <b>{t(isStandalone() ? 'হ্যাঁ' : 'না')}</b></p>
      <div className="link-row">
        <button type="button" className="btn small" data-testid="help-update" onClick={async () => say((await checkForUpdate()) ? 'আপডেট খোঁজা হলো — নতুন থাকলে জানাবে' : 'এখানে আপডেট খোঁজা যায় না')}>{t('আপডেট আছে কি না দেখুন')}</button>
      </div>
    </div>
  );
}
