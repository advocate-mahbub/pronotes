// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GeminiLive, BrowserLive, TRANSCRIBE_MODEL, DIALOG_MODEL, DEAF_MS, SILENT_MS, type Mic, type LiveState } from '../../src/ai/live';

/** A WebSocket the test drives: `server` answers setups per model. */
class FakeWS {
  static OPEN = 1;
  static all: FakeWS[] = [];
  static accept: (model: string) => boolean = () => true;
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  model = '';
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((e: { reason: string; code: number }) => void) | null = null;
  constructor(public url: string) {
    FakeWS.all.push(this);
    queueMicrotask(() => { this.readyState = 1; this.onopen?.(); });
  }
  send(s: string) {
    const m = JSON.parse(s);
    this.sent.push(m);
    if (m.setup) {
      this.model = m.setup.model.replace('models/', '');
      queueMicrotask(() => {
        if (FakeWS.accept(this.model)) this.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
        else { this.readyState = 3; this.onclose?.({ reason: 'model not found', code: 1008 }); }
      });
    }
  }
  close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.({ reason: '', code: 1000 }); }
  say(obj: unknown) { this.onmessage?.({ data: JSON.stringify(obj) }); }
}

class FakeMic implements Mic {
  onPiece?: (pcm: Int16Array, level: number) => void;
  onLost?: () => void;
  open = vi.fn(async () => {});
  close = vi.fn(() => {});
  feed(level: number) { this.onPiece?.(new Int16Array(160), level); }
}

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('Gemini Live engine', () => {
  let t = 0;
  let mic: FakeMic;
  let states: string[];
  let finals: string[];
  const ev = () => ({ onInterim: () => {}, onFinal: (s: string) => finals.push(s), onState: (s: LiveState, why?: string) => states.push(why ? s + ':' + why : s) });
  const make = (model?: string) => new GeminiLive('KEY', 'bn-BD', ev(), model, 'wss://x', () => (mic = new FakeMic()), () => t);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeWS);
    FakeWS.all = [];
    FakeWS.accept = () => true;
    t = 0; states = []; finals = [];
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const start = async (e: GeminiLive) => { const p = e.start(); await flush(); await p; };

  it('uses the dedicated transcription model with text output and the chosen language', async () => {
    const e = make();
    await start(e);
    const setup = FakeWS.all[0].sent[0].setup as { model: string; generationConfig: { responseModalities: string[] }; inputAudioTranscription: { languageCodes: string[] } };
    expect(setup.model).toBe('models/' + TRANSCRIBE_MODEL);
    expect(setup.generationConfig.responseModalities).toEqual(['TEXT']);
    expect(setup.inputAudioTranscription.languageCodes).toEqual(['bn-BD']);
    expect(states).toEqual(['starting', 'live']);
  });

  it('falls back to the dialogue model when the key cannot use the transcriber', async () => {
    FakeWS.accept = (m) => m !== TRANSCRIBE_MODEL;
    const e = make();
    await start(e);
    expect(FakeWS.all.map((w) => w.model)).toEqual([TRANSCRIBE_MODEL, DIALOG_MODEL]);
    expect((FakeWS.all[1].sent[0].setup as { model: string; generationConfig: { responseModalities: string[] }; inputAudioTranscription: { languageCodes: string[] } }).generationConfig.responseModalities).toEqual(['AUDIO']);
    expect(e.model).toBe(DIALOG_MODEL);
  });

  it('a model fixed in Settings is used alone', async () => {
    FakeWS.accept = () => false;
    const e = make('some-model');
    await expect(start(e)).rejects.toThrow();
    expect(FakeWS.all.map((w) => w.model)).toEqual(['some-model']);
  });

  it('puts the words in after a pause; interim words count as working', async () => {
    const e = make();
    await start(e);
    const ws = FakeWS.all[0];
    ws.say({ serverContent: { interimInputTranscription: { text: 'আমার' } } });
    await flush();
    ws.say({ serverContent: { inputTranscription: { text: 'আমার সোনার বাংলা' } } });
    await flush();
    vi.advanceTimersByTime(1500);
    expect(finals).toEqual(['আমার সোনার বাংলা']);
  });

  it('speech heard but no text back: one fresh session, then it stops and says why', async () => {
    const e = make();
    await start(e);
    for (let s = 0; s <= DEAF_MS / 1000 + 1; s++) { t += 1000; mic.feed(0.1); vi.advanceTimersByTime(1000); await flush(); }
    expect(FakeWS.all.length).toBe(2); // reconnected once
    expect(states.at(-1)).toBe('live');
    for (let s = 0; s <= DEAF_MS / 1000 + 1; s++) { t += 1000; mic.feed(0.1); vi.advanceTimersByTime(1000); await flush(); }
    expect(states.at(-1)).toBe('cut:deaf');
    expect(mic.close).toHaveBeenCalled();
  });

  // decisions.md 192: back from WhatsApp, the old session hears but gives no text
  it('it worked before, then goes deaf: a fresh microphone and connection before giving up', async () => {
    const e = make();
    await start(e);
    FakeWS.all[0].say({ serverContent: { inputTranscription: { text: 'আগে কাজ করছিল' } } });
    await flush();
    const firstMic = mic;
    for (let s = 0; s <= DEAF_MS / 1000 + 1; s++) { t += 1000; mic.feed(0.1); vi.advanceTimersByTime(1000); await flush(); }
    expect(FakeWS.all.length).toBe(2); // the first retry: a new connection
    for (let s = 0; s <= DEAF_MS / 1000 + 1; s++) { t += 1000; mic.feed(0.1); vi.advanceTimersByTime(1000); await flush(); }
    expect(states.at(-1)).toBe('live'); // not "deaf" yet: started again from scratch
    expect(firstMic.close).toHaveBeenCalled();
    expect(mic.open).toHaveBeenCalledTimes(2);
    expect(FakeWS.all.length).toBe(3);
    for (let s = 0; s <= DEAF_MS / 1000 + 1; s++) { t += 1000; mic.feed(0.1); vi.advanceTimersByTime(1000); await flush(); }
    expect(states.at(-1)).toBe('cut:deaf'); // still nothing: now it says so
  });

  it('pause and a quick ▶: the new connection is not closed by the old pause', async () => {
    const e = make();
    await start(e);
    const p = e.pause();
    await flush();
    const r = e.resume();
    await flush();
    vi.advanceTimersByTime(1300);
    await p; await r; await flush();
    expect(states.at(-1)).toBe('live');
    expect(FakeWS.all.at(-1)!.readyState).toBe(1);
  });

  it('a silent microphone is reported', async () => {
    const e = make();
    await start(e);
    for (let s = 0; s <= SILENT_MS / 1000 + 1; s++) { t += 1000; mic.feed(0); vi.advanceTimersByTime(1000); await flush(); }
    expect(states.at(-1)).toBe('cut:silent');
  });

  it('a session that ends by itself (time limit) is renewed quietly', async () => {
    const e = make();
    await start(e);
    FakeWS.all[0].close();
    await flush();
    expect(FakeWS.all.length).toBe(2);
    expect(states.at(-1)).toBe('live');
  });
});

describe('Browser Live engine (Chrome)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('Android: one sentence per session, a new one after each end; a failed restart is retried', () => {
    const made: { continuous: boolean; onend: (() => void) | null; started: number }[] = [];
    let failNext = 0;
    class SR {
      lang = ''; continuous = false; interimResults = false; started = 0;
      onresult = null; onend: (() => void) | null = null; onerror = null;
      constructor() { made.push(this); }
      start() { if (failNext > 0) { failNext--; throw new Error('InvalidStateError'); } this.started++; }
      stop() {} abort() {}
    }
    const states: string[] = [];
    const e = new BrowserLive('bn-BD', { onInterim: () => {}, onFinal: () => {}, onState: (s) => states.push(s) }, true, () => SR as never);
    void e.start();
    expect(made[0].continuous).toBe(false);
    failNext = 1;
    made[0].onend?.();
    vi.advanceTimersByTime(300); // first try throws
    vi.advanceTimersByTime(300); // retried
    expect(made.at(-1)!.started).toBe(1);
    expect(states).toEqual(['live']);
  });
});
