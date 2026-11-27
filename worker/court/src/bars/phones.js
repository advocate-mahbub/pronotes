/**
 * Several phone numbers as one field (decisions.md 145): an advocate may have a mobile, a WhatsApp number, a chamber
 * phone. Each number once, in the order given, comma separated; the first is the main one.
 */
export const joinPhones = (...xs) => [...new Set(xs.flatMap((x) => String(x ?? '').split(/[,;/]+/))
  .map((x) => x.replace(/[^\d+]/g, ''))
  // a mobile whose leading 0 a spreadsheet dropped (1711000001) is given it back (decisions.md 147)
  .map((x) => (/^1[3-9]\d{8}$/.test(x) ? '0' + x : x)).filter((x) => x.replace(/\D/g, '').length >= 5))].join(', ').slice(0, 100);
