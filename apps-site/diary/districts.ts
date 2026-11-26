/**
 * The 64 districts in the Bangladesh Bar Council's seven groups (decisions.md 143). Article 5(2) of the Bangladesh
 * Legal Practitioners and Bar Council Order, 1972 has the Government divide the bar associations into seven groups by
 * gazette; the groups follow the former (greater) districts:
 *   A greater Dhaka · B greater Mymensingh, Tangail, Faridpur · C greater Chattogram, Noakhali · D greater Cumilla, Sylhet
 *   E greater Khulna, Barishal, Patuakhali · F greater Rajshahi, Jashore, Kushtia · G greater Dinajpur, Rangpur, Bogura, Pabna.
 * The three hill districts are put with greater Chattogram (C); the gazette itself was not seen.
 */
export interface District { en: string; bn: string; group: GroupId }
export type GroupId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export const GROUPS: { id: GroupId; bn: string; en: string }[] = [
  { id: 'A', bn: 'গ্রুপ ক — বৃহত্তর ঢাকা', en: 'Group A — greater Dhaka' },
  { id: 'B', bn: 'গ্রুপ খ — বৃহত্তর ময়মনসিংহ, টাঙ্গাইল, ফরিদপুর', en: 'Group B — greater Mymensingh, Tangail, Faridpur' },
  { id: 'C', bn: 'গ্রুপ গ — বৃহত্তর চট্টগ্রাম, নোয়াখালী', en: 'Group C — greater Chattogram, Noakhali' },
  { id: 'D', bn: 'গ্রুপ ঘ — বৃহত্তর কুমিল্লা, সিলেট', en: 'Group D — greater Cumilla, Sylhet' },
  { id: 'E', bn: 'গ্রুপ ঙ — বৃহত্তর খুলনা, বরিশাল, পটুয়াখালী', en: 'Group E — greater Khulna, Barishal, Patuakhali' },
  { id: 'F', bn: 'গ্রুপ চ — বৃহত্তর রাজশাহী, যশোর, কুষ্টিয়া', en: 'Group F — greater Rajshahi, Jashore, Kushtia' },
  { id: 'G', bn: 'গ্রুপ ছ — বৃহত্তর দিনাজপুর, রংপুর, বগুড়া, পাবনা', en: 'Group G — greater Dinajpur, Rangpur, Bogura, Pabna' },
];
const d = (group: GroupId, list: [string, string][]) => list.map(([en, bn]) => ({ en, bn, group }));
export const DISTRICTS: District[] = [
  ...d('A', [['Dhaka', 'ঢাকা'], ['Gazipur', 'গাজীপুর'], ['Narayanganj', 'নারায়ণগঞ্জ'], ['Narsingdi', 'নরসিংদী'], ['Manikganj', 'মানিকগঞ্জ'], ['Munshiganj', 'মুন্সীগঞ্জ']]),
  ...d('B', [['Mymensingh', 'ময়মনসিংহ'], ['Jamalpur', 'জামালপুর'], ['Sherpur', 'শেরপুর'], ['Netrokona', 'নেত্রকোণা'], ['Kishoreganj', 'কিশোরগঞ্জ'], ['Tangail', 'টাঙ্গাইল'],
    ['Faridpur', 'ফরিদপুর'], ['Rajbari', 'রাজবাড়ী'], ['Gopalganj', 'গোপালগঞ্জ'], ['Madaripur', 'মাদারীপুর'], ['Shariatpur', 'শরীয়তপুর']]),
  ...d('C', [['Chattogram', 'চট্টগ্রাম'], ["Cox's Bazar", 'কক্সবাজার'], ['Rangamati', 'রাঙ্গামাটি'], ['Khagrachhari', 'খাগড়াছড়ি'], ['Bandarban', 'বান্দরবান'],
    ['Noakhali', 'নোয়াখালী'], ['Feni', 'ফেনী'], ['Lakshmipur', 'লক্ষ্মীপুর']]),
  ...d('D', [['Cumilla', 'কুমিল্লা'], ['Chandpur', 'চাঁদপুর'], ['Brahmanbaria', 'ব্রাহ্মণবাড়িয়া'], ['Sylhet', 'সিলেট'], ['Moulvibazar', 'মৌলভীবাজার'], ['Habiganj', 'হবিগঞ্জ'], ['Sunamganj', 'সুনামগঞ্জ']]),
  ...d('E', [['Khulna', 'খুলনা'], ['Bagerhat', 'বাগেরহাট'], ['Satkhira', 'সাতক্ষীরা'], ['Barishal', 'বরিশাল'], ['Bhola', 'ভোলা'], ['Jhalokati', 'ঝালকাঠি'], ['Pirojpur', 'পিরোজপুর'],
    ['Patuakhali', 'পটুয়াখালী'], ['Barguna', 'বরগুনা']]),
  ...d('F', [['Rajshahi', 'রাজশাহী'], ['Natore', 'নাটোর'], ['Naogaon', 'নওগাঁ'], ['Chapainawabganj', 'চাঁপাইনবাবগঞ্জ'], ['Jashore', 'যশোর'], ['Jhenaidah', 'ঝিনাইদহ'],
    ['Magura', 'মাগুরা'], ['Narail', 'নড়াইল'], ['Kushtia', 'কুষ্টিয়া'], ['Chuadanga', 'চুয়াডাঙ্গা'], ['Meherpur', 'মেহেরপুর']]),
  ...d('G', [['Dinajpur', 'দিনাজপুর'], ['Thakurgaon', 'ঠাকুরগাঁও'], ['Panchagarh', 'পঞ্চগড়'], ['Rangpur', 'রংপুর'], ['Gaibandha', 'গাইবান্ধা'], ['Kurigram', 'কুড়িগ্রাম'],
    ['Lalmonirhat', 'লালমনিরহাট'], ['Nilphamari', 'নীলফামারী'], ['Bogura', 'বগুড়া'], ['Joypurhat', 'জয়পুরহাট'], ['Pabna', 'পাবনা'], ['Sirajganj', 'সিরাজগঞ্জ']]),
];
/** a district by its English name, as the bars write it (older spellings too) */
const OLD: Record<string, string> = { chittagong: 'Chattogram', comilla: 'Cumilla', barisal: 'Barishal', jessore: 'Jashore', bogra: 'Bogura', 'chapai nawabganj': 'Chapainawabganj', nawabganj: 'Chapainawabganj', 'coxs bazar': "Cox's Bazar", jhalakathi: 'Jhalokati', jhalokathi: 'Jhalokati', netrakona: 'Netrokona', moulvi_bazar: 'Moulvibazar', 'moulvi bazar': 'Moulvibazar', maulvibazar: 'Moulvibazar', brahmanbaria: 'Brahmanbaria', laxmipur: 'Lakshmipur', khagrachari: 'Khagrachhari', kishorgonj: 'Kishoreganj', kishoregonj: 'Kishoreganj' };
export function districtOf(name: string): District | undefined {
  const k = name.trim().toLowerCase().replace(/[’']/g, '').replace(/\s+district$/, '').replace(/\s+/g, ' ');
  const en = OLD[k] ?? OLD[k.replace(/ /g, '_')] ?? k;
  return DISTRICTS.find((x) => x.en.toLowerCase().replace(/[’']/g, '') === en.toLowerCase().replace(/[’']/g, '') || x.bn === name.trim());
}
