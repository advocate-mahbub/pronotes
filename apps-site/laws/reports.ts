/**
 * The Bangla short names of the law reports in Latin letters (decisions.md 221), as the Worker reads them
 * (worker/court/src/reports.js): "৪৫ ডিএলআর ১২৩" searches as "45 DLR 123".
 */
export const BN_REPORTS: Record<string, string> = {
  'ডিএলআর': 'DLR', 'বিএলডি': 'BLD', 'বিএলসি': 'BLC', 'বিএলটি': 'BLT', 'এমএলআর': 'MLR', 'এডিসি': 'ADC', 'এএলআর': 'ALR',
  'এলএনজে': 'LNJ', 'সিএলআর': 'CLR', 'এলএম': 'LM', 'বিসিআর': 'BCR', 'বিএলআর': 'BLR', 'আইএলআর': 'ILR', 'এসসিওবি': 'SCOB', 'স্কব': 'SCOB',
};
/** a search with the reports' Bangla short names in Latin letters (the digits stay as typed: the search forgives both) */
export function latinReports(s: string): string {
  let t = s;
  for (const [bn, la] of Object.entries(BN_REPORTS)) t = t.split(bn).join(la);
  return t;
}
