import { test, expect, type Page } from '@playwright/test';
import { section } from './settings-tab';

// decisions.md 103: more Settings groups folded; own dictionaries in suggestions; hidden words added in
// Settings; the AI assistant on Claude, DeepSeek or Ollama as well as Gemini

// the services answer a browser only with these headers (the real ones do; a mock must too)
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const json = (body: unknown) => ({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function openTab(page: Page, tab: 'voice' | 'words' | 'font' | 'app') {
  if (!(await page.getByTestId('settings-panel').isVisible())) await page.getByTestId('settings').click();
  await page.getByTestId('stab-' + tab).click();
}

test('the new groups start folded and open with a tap', async ({ page }) => {
  await page.goto('./');
  await openTab(page, 'voice');
  for (const id of ['ai', 'voice-typing', 'hidden-words']) await expect(page.getByTestId(id + '-fold')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('ai-fold')).toContainText('Gemini'); // the folded line says which service is in use
  await openTab(page, 'words');
  await expect(page.getByTestId('word-bank-fold')).toHaveAttribute('aria-expanded', 'false');
  await page.getByTestId('word-bank-fold').click();
  await expect(page.getByTestId('dict-on')).toBeVisible();
  await openTab(page, 'font');
  await expect(page.getByTestId('bijoy-fold')).toHaveAttribute('aria-expanded', 'false');
  await openTab(page, 'app');
  await expect(page.getByTestId('app-fonts-fold')).toHaveAttribute('aria-expanded', 'false');
});

test('a word added in Settings is always hidden from the AI', async ({ page }) => {
  await page.goto('./');
  await section(page, 'voice');
  await page.getByTestId('hidden-word-in').fill('চরকান্দি');
  await page.getByTestId('hidden-word-in').press('Enter');
  await expect(page.getByTestId('ai-words')).toContainText('চরকান্দি');
  await page.getByTestId('settings').click();
  await page.getByTestId('editor').click();
  await page.keyboard.insertText('সাকিন চরকান্দি');
  await page.getByTestId('tab-review').click();
  await page.getByTestId('ai').click();
  await expect(page.getByTestId('ai-prompt')).not.toContainText('চরকান্দি');
});

test('own dictionary file: added, turned off, moved up, kept after reload, removed', async ({ page }) => {
  await page.goto('./');
  await section(page, 'words');
  await page.getByTestId('dict-add-file').setInputFiles({ name: 'আমার শব্দ.txt', mimeType: 'text/plain', buffer: Buffer.from('ঝঞ্ঝাবাত\nঝঞ্ঝাট, নালিশী\n') });
  const list = page.getByTestId('dict-list');
  await expect(list.locator('li')).toHaveCount(2);
  await expect(list.locator('li').nth(1)).toContainText('আমার শব্দ');
  await expect(list.locator('li').nth(1)).toContainText('৩টা শব্দ');
  await page.getByTestId('dict-up-1').click();
  await expect(list.locator('li').nth(0)).toContainText('আমার শব্দ');
  await page.getByTestId('dict-src-on-0').uncheck();
  await page.reload();
  await section(page, 'words');
  await expect(list.locator('li').nth(0)).toContainText('আমার শব্দ');
  await expect(page.getByTestId('dict-src-on-0')).not.toBeChecked();
  await page.getByTestId('dict-del-0').click();
  await page.getByTestId('dict-del-0').click();
  await expect(list.locator('li')).toHaveCount(1);
});

test('Claude by API key: models listed, the AI assistant sends masked text after asking', async ({ page }) => {
  const bodies: string[] = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.url().includes('/v1/models')) return route.fulfill(json({ data: [{ id: 'claude-opus-test' }, { id: 'claude-haiku-test' }] }));
    bodies.push(req.postData() ?? '');
    expect(req.headers()['x-api-key']).toBe('sk-ant-test');
    return route.fulfill(json({ content: [{ type: 'text', text: 'বাদী [ব্যক্তি-১]।' }] }));
  });
  await page.goto('./');
  await section(page, 'voice');
  await page.getByTestId('ai-provider').selectOption('claude');
  await page.getByTestId('ai-claude-key-in').fill('sk-ant-test');
  await page.getByTestId('ai-claude-key-save').click();
  await page.getByTestId('ai-claude-key-test').click();
  await expect(page.getByTestId('ai-claude-status')).toContainText('২');
  await expect(page.getByTestId('ai-claude-model')).toHaveValue('claude-haiku-test');
  await page.getByTestId('settings').click();
  await page.getByTestId('editor').click();
  await page.keyboard.insertText('বাদী মোঃ আব্দুল করিম।');
  await page.getByTestId('tab-review').click();
  await page.getByTestId('ai').click();
  await page.getByTestId('ai-send').click();
  await expect(page.getByTestId('ai-confirm')).toContainText('Anthropic');
  await page.getByTestId('ai-confirm-ok').click();
  await expect(page.getByTestId('ai-result')).toHaveText('বাদী মোঃ আব্দুল করিম।');
  expect(bodies.length).toBe(1);
  expect(bodies[0]).not.toContain('করিম');
  expect(JSON.parse(bodies[0]).model).toBe('claude-haiku-test');
});

test('Ollama: found on this computer, a model downloaded and chosen', async ({ page }) => {
  let pulled = '';
  await page.route('http://localhost:11434/**', async (route) => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (url.endsWith('/api/tags')) return route.fulfill(json({ models: pulled ? [{ name: pulled }] : [] }));
    if (url.endsWith('/api/pull')) { pulled = JSON.parse(route.request().postData() ?? '{}').model; return route.fulfill(json({ status: 'success' })); }
    return route.abort();
  });
  await page.goto('./');
  await section(page, 'voice');
  await page.getByTestId('ai-provider').selectOption('ollama');
  await page.getByTestId('ai-ollama-find').click();
  await expect(page.getByTestId('ai-ollama-status')).toContainText('কোনো মডেল নেই');
  await page.getByTestId('ai-ollama-pull-in').fill('qwen2.5:7b');
  await page.getByTestId('ai-ollama-pull').click();
  await expect(page.getByTestId('ai-ollama-model')).toHaveValue('qwen2.5:7b');
  await expect(page.getByTestId('ai-ollama-status')).toContainText('১টা মডেল');
});
