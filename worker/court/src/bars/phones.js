/**
 * Several phone numbers as one field (decisions.md 145): an advocate may have a mobile, a WhatsApp number, a chamber
 * phone. Each number once, in the order given, comma separated; the first is the main one.
 */
export const joinPhones = (...xs) => [...new Set(xs.flatMap((x) => String(x ?? '').split(/[,;/]+/))
  .map((x) => x.replace(/[^\d+]/g, '')).filter((x) => x.replace(/\D/g, '').length >= 5))].join(', ').slice(0, 100);
