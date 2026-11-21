import { describe, it, expect } from 'vitest';
import { generateText, claudeModels, pickClaude, ollamaModels, ollamaPull, providerReady, type TextAiConfig } from '../../src/ai/providers';

// decisions.md 103: the AI assistant's text tasks on Claude, DeepSeek or Ollama, straight from the device
const cfg = (provider: TextAiConfig['provider'], o: Partial<TextAiConfig> = {}): TextAiConfig => ({
  provider, gemini: { key: '', model: 'auto' }, claude: { key: 'ck', model: 'claude-x' }, deepseek: { key: 'dk', model: '' }, ollama: { url: '', model: 'qwen' }, ...o,
});
function fake(answer: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit = {}) => { calls.push({ url, init }); return new Response(JSON.stringify(answer), { status }); }) as unknown as typeof fetch;
  return { f, calls };
}

describe('text services', () => {
  it('Claude: messages API with the browser header, text blocks joined', async () => {
    const { f, calls } = fake({ content: [{ type: 'text', text: 'উত্তর ' }, { type: 'text', text: 'এক' }] });
    expect(await generateText('প্রশ্ন', cfg('claude'), { fetchImpl: f })).toBe('উত্তর এক');
    expect(calls[0].url).toBe('https://api.anthropic.com/v1/messages');
    const h = calls[0].init.headers as Record<string, string>;
    expect(h['x-api-key']).toBe('ck');
    expect(h['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(JSON.parse(calls[0].init.body as string)).toMatchObject({ model: 'claude-x', messages: [{ role: 'user', content: 'প্রশ্ন' }] });
  });
  it('Claude with no model chosen picks a Haiku from the list', async () => {
    expect(pickClaude(['claude-opus-x', 'claude-haiku-y'])).toBe('claude-haiku-y');
    const { f } = fake({ data: [{ id: 'a' }, { id: 'b' }] });
    expect(await claudeModels('k', f)).toEqual(['a', 'b']);
  });
  it('DeepSeek: chat completions with the default model', async () => {
    const { f, calls } = fake({ choices: [{ message: { content: 'ঠিক আছে' } }] });
    expect(await generateText('x', cfg('deepseek'), { fetchImpl: f })).toBe('ঠিক আছে');
    expect(calls[0].url).toBe('https://api.deepseek.com/chat/completions');
    expect(JSON.parse(calls[0].init.body as string).model).toBe('deepseek-chat');
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer dk');
  });
  it('Ollama: chat on localhost, models from /api/tags, pull', async () => {
    const a = fake({ message: { content: 'হ্যাঁ' } });
    expect(await generateText('x', cfg('ollama'), { fetchImpl: a.f })).toBe('হ্যাঁ');
    expect(a.calls[0].url).toBe('http://localhost:11434/api/chat');
    const b = fake({ models: [{ name: 'qwen' }, { name: 'llama3' }] });
    expect(await ollamaModels('http://127.0.0.1:11434/', b.f)).toEqual(['qwen', 'llama3']);
    expect(b.calls[0].url).toBe('http://127.0.0.1:11434/api/tags');
    const c = fake({ status: 'success' });
    await ollamaPull('', 'qwen', c.f);
    expect(JSON.parse(c.calls[0].init.body as string)).toMatchObject({ model: 'qwen', stream: false });
  });
  it('errors: a bad key, no answer at all', async () => {
    const { f } = fake({ error: { message: 'invalid x-api-key' } }, 401);
    await expect(generateText('x', cfg('claude'), { fetchImpl: f })).rejects.toMatchObject({ code: 'key' });
    const down = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(generateText('x', cfg('ollama'), { fetchImpl: down })).rejects.toMatchObject({ code: 'network' });
  });
  it('ready only with what the service needs', () => {
    expect(providerReady(cfg('gemini'))).toBe(false);
    expect(providerReady(cfg('claude'))).toBe(true);
    expect(providerReady(cfg('ollama', { ollama: { url: '', model: '' } }))).toBe(false);
  });
});
