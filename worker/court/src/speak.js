/* global fetch, caches, crypto, TextEncoder, Request, Response, atob -- a Cloudflare Worker: its built-ins */
/**
 * Read aloud in clear Bangladeshi Bangla and English (decisions.md 213, 214), instead of the device's own voice (on iPad
 * only an Indian Bangla voice, which reads Bangla badly).
 *   POST /speak { text, voice: 'f' | 'm', keep } → audio (mp3 from Azure, wav from Gemini)
 * Two services, the first that is set up:
 *   1. Microsoft Azure's neural voices, Bangla (Bangladesh) Nabanita / Pradeep and an English voice — Worker secrets
 *      AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (optional; the owner could not open an Azure account, so for now:)
 *   2. Gemini's speech models with the Worker's GEMINI_API_KEY — no new account; voices Kore (woman) / Charon (man),
 *      told to read standard Bangladeshi Bangla and English clearly. Model: GEMINI_TTS_MODEL, else the newest that
 *      answers. Preview models: their free limits are small, and Bangla may come back without sound — then 502 and
 *      the page reads in the device's voice.
 * A text read once is kept in Cloudflare's cache for a month, so reading it again costs nothing — except a draft's
 * text (keep: false).
 */
export const VOICES = {
  f: { bn: 'bn-BD-NabanitaNeural', en: 'en-US-JennyNeural' },
  m: { bn: 'bn-BD-PradeepNeural', en: 'en-US-GuyNeural' },
};
const MAX = 3000;
export const GEMINI_TTS = ['gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'];
export const GEMINI_VOICES = { f: 'Kore', m: 'Charon' };
/** what Gemini is asked to say: the reading instruction, then the text */
export const geminiPrompt = (text) => `Read the following aloud, exactly as written, in a calm, clear voice at an even pace. Bangla in standard Bangladeshi Bangla pronunciation (as spoken in Dhaka, not Kolkata); English words and sentences in clear English; numbers in the language they are written in. Do not add anything.\n\n${text}`;

/** 16-bit mono PCM (Gemini's audio) as a WAV file the browser can play */
export function wav(pcm, rate = 24000) {
  const h = new DataView(new ArrayBuffer(44));
  const str = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); h.setUint32(4, 36 + pcm.length, true); str(8, 'WAVE'); str(12, 'fmt ');
  h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, rate, true);
  h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); str(36, 'data'); h.setUint32(40, pcm.length, true);
  const out = new Uint8Array(44 + pcm.length);
  out.set(new Uint8Array(h.buffer), 0);
  out.set(pcm, 44);
  return out;
}

/** Gemini's speech: { audio, type } or { status, error } */
async function gemini(env, text, voice, get) {
  const order = [...new Set([env.GEMINI_TTS_MODEL, ...GEMINI_TTS].filter(Boolean))];
  let last = { status: 502, error: 'no speech model answered' };
  for (const model of order) {
    const r = await get(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: geminiPrompt(text) }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_VOICES[voice] } } } } }),
    });
    if (r.status === 404 || r.status === 403 || r.status === 400) { last = { status: 502, error: `${model}: ${r.status}` }; continue; }
    if (r.status === 429) { last = { status: 429, error: 'the voice service is busy or its free limit is used up' }; continue; }
    if (!r.ok) return { status: 502, error: `the voice service answered ${r.status}` };
    const b = await r.json();
    const part = b?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data || p.inline_data?.data);
    const data = part?.inlineData ?? part?.inline_data;
    if (!data?.data) { last = { status: 502, error: `${model}: no sound came back` }; continue; }
    const bin = atob(data.data);
    const pcm = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) pcm[i] = bin.charCodeAt(i);
    const mime = String(data.mimeType ?? data.mime_type ?? '');
    if (/wav|mpeg|mp3|ogg/i.test(mime)) return { audio: pcm, type: mime.split(';')[0] };
    const rate = +(mime.match(/rate=(\d+)/)?.[1] ?? 24000);
    return { audio: wav(pcm, rate), type: 'audio/wav' };
  }
  return last;
}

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
  const azure = !!(env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION);
  if (!azure && !env.GEMINI_API_KEY) return bad(req, 'no voice service is set on the Worker (GEMINI_API_KEY or AZURE_SPEECH_KEY)', 503);
  const b = await req.json().catch(() => ({}));
  const text = String(b.text ?? '').replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX);
  if (!text) return bad(req, 'no text');
  const voice = b.voice === 'm' ? 'm' : 'f';
  // a draft's text (ProNotes' Read Aloud) is not kept in the cache: keep: false
  const keep = b.keep !== false;
  // the cache key: the voice and the text's hash (the text itself is not put in any address)
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(voice + '|' + text)))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const key = new Request(`https://speak.cache/${azure ? 'az' : 'gm'}/${hash}`);
  const kept = cache && keep ? await cache.match(key).catch(() => null) : null;
  if (kept) return new Response(kept.body, { headers: headers(req, { 'Content-Type': kept.headers.get('Content-Type') ?? 'audio/mpeg', 'Cache-Control': 'private, max-age=86400', 'X-Speak': 'cached' }) });
  let audio, type;
  if (azure) {
    const r = await get(`https://${env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', 'User-Agent': 'pronotes-court' },
      body: ssml(text, voice),
    });
    if (r.status === 429) return bad(req, 'the voice service is busy or its free limit is used up', 429);
    if (!r.ok) return bad(req, `the voice service answered ${r.status}`, 502);
    audio = await r.arrayBuffer();
    type = 'audio/mpeg';
  } else {
    const g = await gemini(env, text, voice, get);
    if (!g.audio) return bad(req, g.error, g.status);
    ({ audio, type } = g);
  }
  if (cache && keep) await cache.put(key, new Response(audio, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=2592000' } })).catch(() => {});
  return new Response(audio, { headers: headers(req, { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400', 'X-Speak': azure ? 'azure' : 'gemini' }) });
}
