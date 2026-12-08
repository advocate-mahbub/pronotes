/* global fetch, caches, crypto, TextEncoder, Request, Response -- a Cloudflare Worker: its built-ins */
/**
 * Read aloud in clear Bangladeshi Bangla and English (decisions.md 213): Microsoft Azure's neural voices —
 * Bangla (Bangladesh) Nabanita (woman) or Pradeep (man); the English parts in an English voice of the same kind —
 * instead of the device's own voice (on iPad only an Indian Bangla voice, which reads Bangla badly).
 *   POST /speak { text, voice: 'f' | 'm' } → audio/mpeg
 * Worker secrets: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (e.g. southeastasia). Without them: 503, and the page uses
 * the device's voice as before. The free (F0) tier stops at its monthly limit and never charges. A text read once
 * is kept in Cloudflare's cache for a month, so reading it again costs nothing — except a draft's text (keep: false).
 */
export const VOICES = {
  f: { bn: 'bn-BD-NabanitaNeural', en: 'en-US-JennyNeural' },
  m: { bn: 'bn-BD-PradeepNeural', en: 'en-US-GuyNeural' },
};
const MAX = 3000;
const xml = (s) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

/** the text in runs of one language: Bangla letters (and what sits between them) or Latin; digits and marks
 *  go with the run they are in */
export function runs(text) {
  const out = [];
  for (const part of String(text).split(/([\u0980-\u09ff][\u0980-\u09ff\s\d.,;:!?'"()\-–—।॥/%]*)/u)) {
    if (!part.trim()) { if (out.length) out[out.length - 1].t += part; continue; }
    const bn = /[\u0980-\u09ff]/.test(part);
    // a run with no letters at all (a number, a mark) joins the run before it
    if (!/[\p{L}]/u.test(part) && out.length) { out[out.length - 1].t += part; continue; }
    const lang = bn ? 'bn' : 'en';
    if (out.length && out[out.length - 1].lang === lang) out[out.length - 1].t += part; else out.push({ lang, t: part });
  }
  return out.map((r) => ({ ...r, t: r.t.trim() })).filter((r) => r.t);
}

/** the SSML Azure reads: one <voice> per run */
export function ssml(text, voice = 'f') {
  const v = VOICES[voice] ?? VOICES.f;
  const body = runs(text).map((r) => `<voice name="${v[r.lang]}"><lang xml:lang="${r.lang === 'bn' ? 'bn-BD' : 'en-US'}">${xml(r.t)}</lang></voice>`).join('');
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="bn-BD">${body}</speak>`;
}

export async function handle(req, env, bad, headers, get = fetch, cache = typeof caches !== 'undefined' ? caches.default : null) {
  if (req.method !== 'POST') return bad(req, 'POST only', 405);
  if (!env.AZURE_SPEECH_KEY || !env.AZURE_SPEECH_REGION) return bad(req, 'AZURE_SPEECH_KEY / AZURE_SPEECH_REGION are not set on the Worker', 503);
  const b = await req.json().catch(() => ({}));
  const text = String(b.text ?? '').replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX);
  if (!text) return bad(req, 'no text');
  const voice = b.voice === 'm' ? 'm' : 'f';
  // a draft's text (ProNotes' Read Aloud) is not kept in the cache: keep: false
  const keep = b.keep !== false;
  // the cache key: the voice and the text's hash (the text itself is not put in any address)
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(voice + '|' + text)))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const key = new Request(`https://speak.cache/${hash}.mp3`);
  const kept = cache && keep ? await cache.match(key).catch(() => null) : null;
  if (kept) return new Response(kept.body, { headers: headers(req, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=86400', 'X-Speak': 'cached' }) });
  const r = await get(`https://${env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', 'User-Agent': 'pronotes-court' },
    body: ssml(text, voice),
  });
  if (r.status === 429) return bad(req, 'the voice service is busy or its free limit is used up', 429);
  if (!r.ok) return bad(req, `the voice service answered ${r.status}`, 502);
  const audio = await r.arrayBuffer();
  if (cache && keep) await cache.put(key, new Response(audio, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=2592000' } })).catch(() => {});
  return new Response(audio, { headers: headers(req, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=86400' }) });
}
