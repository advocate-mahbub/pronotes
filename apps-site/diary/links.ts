/**
 * Links for a case in the Supreme Court, and the bar associations' member searches (decisions.md 126).
 * Only links: the pages stay on their own sites, nothing of them is copied here. The bars' member lists hold
 * phone numbers and other personal details, so the diary only opens their own search.
 */
import type { Level } from './model';

const SC = 'https://supremecourt.gov.bd/web/';
export function upperLinks(level: Level, en: boolean): { label: string; href: string }[] {
  const L = (bn: string, e: string) => (en ? e : bn);
  return [
    { label: L('আজকের কার্যতালিকা', "Today's cause list"), href: SC + (level === 'ad' ? '?page=bench_list_app.php&menu=01&div_id=1' : '?page=bench_list.php&menu=00&div_id=2') },
    { label: L('মামলার অবস্থা খুঁজুন', 'Case search'), href: SC + '?page=case_search.php&menu=11' },
    { label: L('অনলাইন জামিননামা যাচাই', 'Online bail confirmation'), href: 'https://bail.supremecourt.gov.bd' },
    { label: L('ই-ফাইলিং (আইনজীবী)', 'E-filing (lawyers)'), href: 'https://apps.supremecourt.gov.bd/mycase' },
    { label: L('আদালতের ক্যালেন্ডার', 'Court calendar'), href: SC + '?page=calendar.php&menu=00' },
    { label: L('সুপ্রীম কোর্ট রুলস ও ফর্ম', 'Court rules and forms'), href: SC + '?page=rules.php&menu=11' },
  ];
}
/** the bar association's own member search: Dhaka Bar by name; the Supreme Court Bar's directory page */
export function barSearch(level: Level, name: string): string {
  if (level !== 'lower') return 'https://scba.org.bd/members_directory.php';
  const q = new URLSearchParams({ name: name.trim(), member_id: '', phone: '', blood_group: '', zilla_id: '' });
  return 'https://dhakabarassociation.com/site/member-find/?' + q.toString();
}
