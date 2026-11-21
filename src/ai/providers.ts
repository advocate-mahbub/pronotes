/**
 * Text AI from more than one service (decisions.md 103). The AI assistant's text tasks can go to
 * Gemini, Claude (Anthropic API), DeepSeek or Ollama (a model running on this computer). Voice stays
 * on Gemini. Every call goes straight from the device with the owner's own key; ProNotes has no server.
 */
import { AiError, geminiGenerate } from './gemini';

export type TextProvider = 'gemini' | 'claude' | 'deepseek' | 'ollama';
export const PROVIDERS: TextProvider[] = ['gemini', 'claude', 'deepseek', 'ollama'];
export const PROVIDER_NAME: Record<TextProvider, string> = { gemini: 'Gemini', claude: 'Claude', deepseek: 'DeepSeek', ollama: 'Ollama' };
export const OLLAMA_URL = 'http://localhost:11434';
export const DEEPSEEK_MODEL = 'deepseek-chat';

export interface TextAiConfig {
  provider: TextProvider;
  gemini: { key: string; model: string; setModel?: (m: string) => void };
  claude: { key: string; model: string };
  deepseek: { key: string; model: string };
  ollama: { url: string; model: string };
}

/** Whether the chosen service has what it needs to be called. */
export function providerReady(c: TextAiConfig): boolean {
  switch (c.provider) {
    case 'gemini': return !!c.gemini.key;
    case 'claude': return !!c.claude.key;
    case 'deepseek': return !!c.deepseek.key;
    case 'ollama': return !!c.ollama.model;
  }
}

const base = (u: string) => (u.trim() || OLLAMA_URL).replace(/\/+$/, '');

async function call(url: string, init: RequestInit, fetchImpl: typeof fetch): Promise<unknown> {
  let r: Response;
  try {
    r = await fetchImpl(url, init);
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    // no answer at all: offline, the service refuses browsers (CORS), or Ollama is not running
    throw new AiError('network', (e as Error).message);
  }
  if (r.ok) return r.json();
  let msg = r.statusText;
  try {
    const j = (await r.json()) as { error?: { message?: string } | string };
    msg = (typeof j.error === 'string' ? j.error : j.error?.message) || msg;
  } catch { /* not JSON */ }
  if (r.status === 401 || r.status === 403) throw new AiError('key', msg);
  if (r.status === 429 || r.status === 402) throw new AiError('quota', msg);
  if (r.status === 404 || /model/i.test(msg)) throw new AiError('model', msg);
  throw new AiError('other', `${r.status}: ${msg}`);
}

const claudeHeaders = (key: string) => ({
  'content-type': 'application/json',
  'x-api-key': key,
  'anthropic-version': '2023-06-01',
  // Anthropic answers a browser only when asked this way; the key is the owner's own, on their device
  'anthropic-dangerous-direct-browser-access': 'true',
});

/** The Claude models this key may use, newest first (as the API lists them). */
export async function claudeModels(key: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const j = (await call('https://api.anthropic.com/v1/models?limit=100', { headers: claudeHeaders(key) }, fetchImpl)) as { data?: { id: string }[] };
  return (j.data ?? []).map((m) => m.id);
}
/** With no model chosen: the first Haiku (quick and cheap), else the first listed. */
export const pickClaude = (list: string[]) => list.find((m) => /haiku/.test(m)) ?? list[0] ?? '';

export async function deepseekModels(key: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const j = (await call('https://api.deepseek.com/models', { headers: { authorization: 'Bearer ' + key } }, fetchImpl)) as { data?: { id: string }[] };
  return (j.data ?? []).map((m) => m.id);
}

/** The models already on this computer's Ollama. */
export async function ollamaModels(url: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const j = (await call(base(url) + '/api/tags', {}, fetchImpl)) as { models?: { name: string }[] };
  return (j.models ?? []).map((m) => m.name);
}
/** Downloads a model into Ollama (it can take minutes; the answer comes when it is done). */
export async function ollamaPull(url: string, model: string, fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<void> {
  const j = (await call(base(url) + '/api/pull', { method: 'POST', body: JSON.stringify({ model, name: model, stream: false }), signal }, fetchImpl)) as { status?: string; error?: string };
  if (j.error) throw new AiError('model', j.error);
}

/** The answer to one prompt from the chosen service. */
export async function generateText(prompt: string, c: TextAiConfig, o: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<string> {
  const f = o.fetchImpl ?? fetch;
  switch (c.provider) {
    case 'gemini':
      return geminiGenerate(prompt, { key: c.gemini.key, model: c.gemini.model, signal: o.signal, onModelChange: c.gemini.setModel, fetchImpl: o.fetchImpl });
    case 'claude': {
      const model = c.claude.model || pickClaude(await claudeModels(c.claude.key, f));
      const j = (await call('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: claudeHeaders(c.claude.key), signal: o.signal,
        body: JSON.stringify({ model, max_tokens: 8000, messages: [{ role: 'user', content: prompt }] }),
      }, f)) as { content?: { type: string; text?: string }[] };
      return (j.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
    }
    case 'deepseek': {
      const j = (await call('https://api.deepseek.com/chat/completions', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + c.deepseek.key }, signal: o.signal,
        body: JSON.stringify({ model: c.deepseek.model || DEEPSEEK_MODEL, messages: [{ role: 'user', content: prompt }], stream: false }),
      }, f)) as { choices?: { message?: { content?: string } }[] };
      return j.choices?.[0]?.message?.content ?? '';
    }
    case 'ollama': {
      const j = (await call(base(c.ollama.url) + '/api/chat', {
        method: 'POST', signal: o.signal,
        body: JSON.stringify({ model: c.ollama.model, messages: [{ role: 'user', content: prompt }], stream: false }),
      }, f)) as { message?: { content?: string } };
      return j.message?.content ?? '';
    }
  }
}
