/**
 * The contact list (decisions.md 161): used in Mailings → 👥 (to pick who a message goes to) and in
 * Settings → অ্যাপ → কন্টাক্টস (to look after them). About five rows show at a time and the rest come as the
 * list scrolls (only the rows in view are drawn, so thousands of people stay quick). A search box looks in
 * every field or in one; the letter row shows the names under a letter; people and groups are two tabs, and a
 * list (a CSV's name) can be chosen. Any number of people and groups can be picked at once.
 */
import { useMemo, useState } from 'react';
import { num, useT } from '../i18n';
import { books, byName, letterOf, removeContacts, removeGroup, saveGroup, searchContacts, toVcf, updateContact, useContacts, waState, type Contact, type ContactGroup, type SearchField, type WaState } from './contacts';
import { saveFile } from '../storage/download';

const ROW = 64;
const SHOWN = 5;
const FIELDS: [SearchField, string][] = [['all', 'সব ঘরে'], ['name', 'নাম'], ['phone', 'নম্বর'], ['company', 'কোম্পানি'], ['email', 'ইমেইল'], ['book', 'তালিকা']];
const keep = (e: React.PointerEvent) => { if (!(e.target as HTMLElement).closest('input, select, textarea')) e.preventDefault(); };

/** Only the rows in view (and a few around them) are drawn. */
function Rows<T>({ items, render, testid, tall }: { items: T[]; render: (x: T) => React.ReactNode; testid: string; tall?: boolean }) {
  const [top, setTop] = useState(0);
  const from = Math.max(0, Math.floor(top / ROW) - 5);
  const to = Math.min(items.length, from + (tall ? 30 : SHOWN) + 12);
  return (
    <div className={'cb-list' + (tall ? ' tall' : '')} data-testid={testid} style={tall ? undefined : { maxHeight: ROW * SHOWN + 2 }} onScroll={(e) => setTop((e.currentTarget as HTMLDivElement).scrollTop)}>
      <div style={{ height: items.length * ROW, position: 'relative' }}>
        {items.slice(from, to).map((x, i) => (
          <div key={from + i} className="cb-row" style={{ top: (from + i) * ROW, height: ROW }}>{render(x)}</div>
        ))}
      </div>
    </div>
  );
}

export interface Picked { contacts: Contact[]; groups: ContactGroup[] }

const WA_MARK: Record<WaState, string> = { yes: '✓', no: '✗', unknown: '?', none: '' };
const WA_TITLE: Record<WaState, string> = { yes: 'WhatsApp আছে', no: 'WhatsApp নেই', unknown: 'WhatsApp আছে কি না জানা নেই', none: 'নম্বর নেই' };
/** ✓ / ✗ / ? beside a number (decisions.md 173); in Settings a tap changes it: ? → ✓ → ✗ → ? */
export function WaBadge({ c, edit }: { c: Contact; edit?: boolean }) {
  const { t } = useT();
  const st = waState(c);
  if (st === 'none') return null;
  const title = t(WA_TITLE[st]) + (edit ? ' — ' + t('চাপলে বদলায়') : '');
  if (!edit) return <span className={'wa-badge ' + st} data-testid="wa-badge" title={title} aria-label={title}>{WA_MARK[st]}</span>;
  const next: Contact['wa'] = st === 'unknown' ? 'yes' : st === 'yes' ? 'no' : undefined;
  return (
    <button type="button" className={'wa-badge ' + st} data-testid="wa-badge" title={title} aria-label={title}
      onClick={() => { const { wa: _old, ...rest } = c; void _old; void updateContact(next ? { ...rest, wa: next } : rest); }}>{WA_MARK[st]}</button>
  );
}
type WaFilter = '' | 'yes' | 'not-no';

export function ContactBrowser({ mode, onPick, onEdit, tall }: { mode: 'pick' | 'manage'; onPick?: (p: Picked) => void; onEdit?: (c: Contact) => void; tall?: boolean }) {
  const { t, lang } = useT();
  const { contacts, groups } = useContacts();
  const [tab, setTab] = useState<'people' | 'groups'>('people');
  const [q, setQ] = useState('');
  const [field, setField] = useState<SearchField>('all');
  const [book, setBook] = useState('');
  const [inGroup, setInGroup] = useState<string>('');
  const [letter, setLetter] = useState('');
  const [wa, setWa] = useState<WaFilter>('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selG, setSelG] = useState<Set<string>>(new Set());
  const [naming, setNaming] = useState<string | null>(null);
  const allBooks = useMemo(() => books(contacts), [contacts]);
  const sorted = useMemo(() => [...contacts].sort(byName), [contacts]);
  const group = groups.find((g) => g.id === inGroup);
  const people = useMemo(() => {
    let list = q.trim() ? searchContacts(contacts, q, field) : sorted;
    if (book) list = list.filter((c) => c.book === book);
    if (group) { const m = new Set(group.members); list = list.filter((c) => m.has(c.id)); }
    if (wa === 'yes') list = list.filter((c) => waState(c) === 'yes');
    if (wa === 'not-no') list = list.filter((c) => { const s = waState(c); return s === 'yes' || s === 'unknown'; });
    return list;
  }, [contacts, sorted, q, field, book, group, wa]);
  const letters = useMemo(() => [...new Set(people.map((c) => letterOf(c.name)))], [people]);
  const shown = letter ? people.filter((c) => letterOf(c.name) === letter) : people;
  const groupsShown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return [...groups].sort(byName).filter((g) => !s || g.name.toLowerCase().includes(s));
  }, [groups, q]);
  const toggle = (set: Set<string>, id: string, put: (s: Set<string>) => void) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); put(n); };
  const count = sel.size + selG.size;
  const pickedPeople = () => contacts.filter((c) => sel.has(c.id));

  const person = (c: Contact) => {
    const on = sel.has(c.id);
    return (
      <div className={'cb-item' + (on ? ' on' : '')} data-testid="cb-person">
        <button type="button" className="cb-pick" aria-pressed={on} data-testid="cb-person-pick" onClick={() => toggle(sel, c.id, setSel)}>
          <span className="cb-check" aria-hidden="true">{on ? '☑' : '☐'}</span>
          <span className="cb-avatar" aria-hidden="true">{letterOf(c.name) === '#' ? '👤' : letterOf(c.name)}</span>
          <span className="cb-text">
            <b>{c.name}</b>
            {c.phones.length
              ? <span className="cb-phone" data-testid="cb-phone">{c.phones[0]}{c.phones.length > 1 ? <small> +{num(c.phones.length - 1, lang)}</small> : null}</span>
              : <span className="cb-phone none" data-testid="cb-phone">{c.emails[0] ?? t('নম্বর নেই')}</span>}
            <small>{[c.company, c.phones.length ? c.emails[0] : '', c.book].filter(Boolean).join(' · ')}</small>
          </span>
        </button>
        <WaBadge c={c} edit={mode === 'manage'} />
        {mode === 'manage' && (
          <>
            <button type="button" className="tb" data-testid="cb-edit" title={t('এডিট')} aria-label={t('এডিট')} onClick={() => onEdit?.(c)}>✎</button>
            <button type="button" className="tb" data-testid="cb-delete" title={t('কন্টাক্ট মুছুন')} aria-label={t('কন্টাক্ট মুছুন')} onClick={() => void removeContacts([c.id])}>🗑</button>
          </>
        )}
      </div>
    );
  };
  const groupRow = (g: ContactGroup) => {
    const on = selG.has(g.id);
    return (
      <div className={'cb-item' + (on ? ' on' : '')} data-testid="cb-group">
        <button type="button" className="cb-pick" aria-pressed={on} data-testid="cb-group-pick" onClick={() => toggle(selG, g.id, setSelG)}>
          <span className="cb-check" aria-hidden="true">{on ? '☑' : '☐'}</span>
          <span className="cb-text"><b>👥 {g.name}</b><small>{t('{n} জন', { n: g.members.length })}</small></span>
        </button>
        <button type="button" className="tb" data-testid="cb-group-open" title={t('সদস্যরা')} aria-label={t('সদস্যরা')} onClick={() => { setInGroup(g.id); setTab('people'); setLetter(''); }}>☰</button>
        {mode === 'manage' && <button type="button" className="tb" data-testid="cb-group-delete" title={t('গ্রুপ মুছুন')} aria-label={t('গ্রুপ মুছুন')} onClick={() => void removeGroup(g.id)}>🗑</button>}
      </div>
    );
  };

  return (
    <div className={'cb' + (tall ? ' tall' : '')} data-testid={'cb-' + mode} onPointerDown={keep}>
      <div className="cb-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'people'} data-testid="cb-tab-people" onClick={() => setTab('people')}>{t('ব্যক্তি')} ({num(contacts.length, lang)})</button>
        <button type="button" role="tab" aria-selected={tab === 'groups'} data-testid="cb-tab-groups" onClick={() => setTab('groups')}>{t('গ্রুপ')} ({num(groups.length, lang)})</button>
      </div>
      <div className="cb-search">
        <input className="sel" type="search" data-testid="cb-search" placeholder={t('🔍 খুঁজুন: নাম, নম্বর, ইমেইল…')} value={q} onChange={(e) => { setQ(e.target.value); setLetter(''); }} />
        {tab === 'people' && (
          <select className="sel" data-testid="cb-field" value={field} onChange={(e) => setField(e.target.value as SearchField)} aria-label={t('কোথায় খুঁজবে')}>
            {FIELDS.map(([f, l]) => <option key={f} value={f}>{t(l)}</option>)}
          </select>
        )}
      </div>
      {tab === 'people' && (
        <>
          <div className="cb-filters">
            <select className="sel" data-testid="cb-book" value={book} onChange={(e) => setBook(e.target.value)} aria-label={t('তালিকা')}>
              <option value="">{t('সব তালিকা')}</option>
              {allBooks.map((b) => <option key={b.name} value={b.name}>{b.name} ({num(b.count, lang)})</option>)}
            </select>
            <select className="sel" data-testid="cb-wa" value={wa} onChange={(e) => setWa(e.target.value as WaFilter)} aria-label="WhatsApp">
              <option value="">{t('WhatsApp: সবাই')}</option>
              <option value="not-no">{t('WhatsApp ✗ বাদে')}</option>
              <option value="yes">{t('শুধু WhatsApp ✓')}</option>
            </select>
            {group && <button type="button" className="chip on" data-testid="cb-in-group" onClick={() => setInGroup('')}>👥 {group.name} ✕</button>}
          </div>
          {letters.length > 1 && (
            <div className="cb-letters" data-testid="cb-letters">
              {letters.map((l) => (
                <button key={l} type="button" className={'cb-letter' + (letter === l ? ' on' : '')} data-testid="cb-letter" aria-pressed={letter === l} onClick={() => setLetter(letter === l ? '' : l)}>{l}</button>
              ))}
            </div>
          )}
          {shown.length ? <Rows key={[q, field, letter, book, inGroup, wa].join('|')} items={shown} render={person} testid="cb-list" tall={tall} /> : <p className="muted cb-empty" data-testid="cb-empty">{contacts.length ? t('কেউ মেলেনি') : t('এখনো কোনো কন্টাক্ট নেই: সেটিংস → অ্যাপ → কন্টাক্টস-এ যোগ করুন')}</p>}
        </>
      )}
      {tab === 'groups' && (groupsShown.length ? <Rows items={groupsShown} render={groupRow} testid="cb-glist" tall={tall} /> : <p className="muted cb-empty">{t('এখনো কোনো গ্রুপ নেই: ব্যক্তিদের সিলেক্ট করে “গ্রুপ বানান” চাপুন')}</p>)}
      <div className="cb-foot">
        {tab === 'people' && shown.length > 0 && (
          <button type="button" className="btn small" data-testid="cb-all" onClick={() => {
            const n = new Set(sel);
            const every = shown.every((c) => n.has(c.id));
            for (const c of shown) if (every) n.delete(c.id); else n.add(c.id);
            setSel(n);
          }}>{shown.every((c) => sel.has(c.id)) ? t('সিলেক্ট তুলুন') : t('দেখানো সবাই ({n})', { n: shown.length })}</button>
        )}
        {tab === 'people' && shown.length > 0 && (
          <button type="button" className="btn small" data-testid="cb-vcf" title={t('ফোনের কন্টাক্টে সেভ করার ফাইল (.vcf): সিলেক্ট করা জনদের, কেউ সিলেক্ট না থাকলে দেখানো সবার')}
            onClick={() => { const list = sel.size ? pickedPeople() : shown; void saveFile(t('কন্টাক্ট') + ` (${list.length}).vcf`, new Blob([toVcf(list)], { type: 'text/vcard' })); }}>⤓ .vcf</button>
        )}
        <span className="cb-count" data-testid="cb-count">{t('{n}টা সিলেক্ট', { n: count })}</span>
        {sel.size > 0 && naming === null && <button type="button" className="btn small" data-testid="cb-make-group" onClick={() => setNaming(group ? group.name : '')}>{t('গ্রুপ বানান')}</button>}
        {group && sel.size > 0 && mode === 'manage' && (
          <button type="button" className="btn small" data-testid="cb-out-of-group" onClick={() => { void saveGroup({ ...group, members: group.members.filter((m) => !sel.has(m)) }); setSel(new Set()); }}>{t('গ্রুপ থেকে বাদ')}</button>
        )}
        {mode === 'manage' && sel.size > 0 && <button type="button" className="btn small" data-testid="cb-delete-sel" onClick={() => { void removeContacts([...sel]); setSel(new Set()); }}>{t('সিলেক্ট করাগুলো মুছুন')}</button>}
        {mode === 'pick' && <button type="button" className="btn small primary" data-testid="cb-use" disabled={!count} onClick={() => { onPick?.({ contacts: pickedPeople(), groups: groups.filter((g) => selG.has(g.id)) }); setSel(new Set()); setSelG(new Set()); }}>{t('যোগ করুন')}</button>}
      </div>
      {naming !== null && (
        <form className="cb-name" data-testid="cb-group-form" onSubmit={(e) => {
          e.preventDefault();
          const name = naming.trim();
          if (!name) return;
          const old = groups.find((g) => g.name === name);
          void saveGroup(old ? { ...old, members: [...old.members, ...sel] } : { name, members: [...sel] });
          setNaming(null); setSel(new Set());
        }}>
          <input className="sel" data-testid="cb-group-name" list="cb-group-names" placeholder={t('গ্রুপের নাম (আগের নাম দিলে সেই গ্রুপে যোগ হবে)')} value={naming} onChange={(e) => setNaming(e.target.value)} autoFocus />
          <datalist id="cb-group-names">{groups.map((g) => <option key={g.id} value={g.name} />)}</datalist>
          <button type="submit" className="btn small primary" data-testid="cb-group-ok">{t('রাখুন')}</button>
          <button type="button" className="btn small" onClick={() => setNaming(null)}>{t('বাতিল')}</button>
        </form>
      )}
    </div>
  );
}

/** Everyone a pick reaches: the people, and the people in the groups, once each. */
export function expandPick(p: Picked, all: Contact[]): Contact[] {
  const byId = new Map(all.map((c) => [c.id, c]));
  const out = new Map<string, Contact>();
  for (const c of p.contacts) out.set(c.id, c);
  for (const g of p.groups) for (const id of g.members) { const c = byId.get(id); if (c) out.set(c.id, c); }
  return [...out.values()];
}
