// decisions.md 213: read aloud in Azure's Bangladeshi Bangla and English voices, through the court Worker
import { describe, it, expect } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { handle, runs, ssml, wav } from '../../worker/court/src/speak.js';

const bad = (_req: Request, msg: string, status = 400) => new Response(JSON.stringify({ error: msg }), { status });
const headers = (_req: Request, extra = {}) => ({ 'Access-Control-Allow-Origin': 'https://apps.mahbuburrahman.bd', ...extra });
const req = (body: unknown) => new Request('https://w.test/speak', { method: 'POST', body: JSON.stringify(body) });
const env = { AZURE_SPEECH_KEY: 'az', AZURE_SPEECH_REGION: 'southeastasia' };

describe('read aloud: the voices', () => {
  it('splits Bangla and English, numbers staying with their run', () => {
    expect(runs('দেওয়ানি কার্যবিধির section 11 অনুযায়ী res judicata প্রযোজ্য, ২০২৪ সালে।')).toEqual([
      { lang: 'bn', t: 'দেওয়ানি কার্যবিধির' }, { lang: 'en', t: 'section 11' }, { lang: 'bn', t: 'অনুযায়ী' }, { lang: 'en', t: 'res judicata' }, { lang: 'bn', t: 'প্রযোজ্য, ২০২৪ সালে।' }]);
  });
  it('one voice element per run: Nabanita / Pradeep for Bangla, an English voice for English; text escaped', () => {
    const x = ssml('আপিল মঞ্জুর Appeal <allowed> & costs', 'm');
    expect(x).toContain('<voice name="bn-BD-PradeepNeural"><lang xml:lang="bn-BD">আপিল মঞ্জুর</lang></voice>');
    expect(x).toContain('<voice name="en-US-GuyNeural"><lang xml:lang="en-US">Appeal &lt;allowed&gt; &amp; costs</lang></voice>');
    expect(ssml('রায়')).toContain('bn-BD-NabanitaNeural');
  });
  it('asks Azure once; the same text again comes from the cache; a draft is never cached', async () => {
    const store = new Map<string, Response>();
    const cache = { match: async (k: Request) => store.get(k.url)?.clone() ?? undefined, put: async (k: Request, r: Response) => { store.set(k.url, r); } };
    const calls: { url: string; key: string; body: string }[] = [];
    const get = async (url: string, init: RequestInit) => { calls.push({ url, key: (init.headers as Record<string, string>)['Ocp-Apim-Subscription-Key'], body: String(init.body) }); return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'audio/mpeg' } }); };
    const r1 = await handle(req({ text: 'রায় [1] মঞ্জুর', voice: 'f' }), env, bad, headers, get, cache);
    expect(r1.headers.get('Content-Type')).toBe('audio/mpeg');
    expect(new Uint8Array(await r1.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(calls[0].url).toBe('https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1');
    expect(calls[0].key).toBe('az');
    expect(calls[0].body).not.toContain('[1]');
    const r2 = await handle(req({ text: 'রায় [1] মঞ্জুর', voice: 'f' }), env, bad, headers, get, cache);
    expect(r2.headers.get('X-Speak')).toBe('cached');
    expect(calls).toHaveLength(1);
    await handle(req({ text: 'মক্কেলের খসড়া', keep: false }), env, bad, headers, get, cache);
    expect(store.size).toBe(1);
  });
  it('without Azure: Gemini speech with the Worker key, its PCM made a WAV; a model without sound is passed over', async () => {
    const asked: { model: string; body: { contents: { parts: { text: string }[] }[]; generationConfig: { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: string } } } } } }[] = [];
    const pcm = btoa(String.fromCharCode(1, 0, 2, 0));
    const get = async (url: string, init: RequestInit) => {
      const model = url.match(/models\/([^:]+):/)![1];
      asked.push({ model, body: JSON.parse(String(init.body)) });
      if (model === 'gemini-3.1-flash-tts-preview') return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'no audio' }] } }] }));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm } }] } }] }));
    };
    const r = await handle(req({ text: 'আপিল মঞ্জুর', voice: 'm' }), { GEMINI_API_KEY: 'g' }, bad, headers, get, null);
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toBe('audio/wav');
    expect(r.headers.get('X-Speak')).toBe('gemini');
    const out = new Uint8Array(await r.arrayBuffer());
    expect(String.fromCharCode(...out.slice(0, 4))).toBe('RIFF');
    expect([...out.slice(44)]).toEqual([1, 0, 2, 0]);
    expect(asked.map((a) => a.model)).toEqual(['gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts']);
    expect(asked[0].body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Charon');
    expect(asked[0].body.contents[0].parts[0].text).toMatch(/Bangladeshi Bangla[\s\S]*আপিল মঞ্জুর$/);
    expect(wav(new Uint8Array(2)).length).toBe(46);
  });
  it('Gemini at its free limit: 429, the page reads in the device voice', async () => {
    const r = await handle(req({ text: 'x' }), { GEMINI_API_KEY: 'g' }, bad, headers, async () => new Response('{}', { status: 429 }), null);
    expect(r.status).toBe(429);
  });
  it('no voice service at all: 503, and the page falls back to the device voice', async () => {
    expect((await handle(req({ text: 'x' }), {}, bad, headers)).status).toBe(503);
  });
});
