/**
 * Live voice typing: the words appear while the user speaks (decisions.md 73).
 *
 * Two engines, the same outside:
 * - "gemini": the Gemini Live API (free tier model gemini-3.1-flash-live-preview) with input-audio
 *   transcription, over a WebSocket straight from the browser with the user's own key. Microphone audio
 *   goes as 16 kHz 16-bit PCM in small pieces; the transcription comes back as it is recognised.
 * - "browser": the browser's own speech recognition (Chrome on computers and Android, bn-BD), when there
 *   is no Gemini key. iPhone/iPad Safari has it too, but Apple does not recognise Bangla there.
 *
 * A piece of text is "final" (put into the document) when the speaker pauses; until then it is shown
 * as it grows. Pause closes the connection after the last words are in; ▶ opens a new one. A dropped
 * connection (or a call taking the microphone) pauses by itself: what was written stays.
 */
import { resampleTo16k } from './transcribe';

/**
 * Live models, tried in this order when Settings has no fixed choice. The first is Google's dedicated speech-to-text
 * model for the Live API (text out, interim and final transcripts, bn-BD supported); the second is the older
 * audio-to-audio dialogue model, whose transcript of what was said is only a side product (decisions.md 138).
 */
export const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe-live';
export const DIALOG_MODEL = 'gemini-3.1-flash-live-preview';
export const LIVE_MODELS = [TRANSCRIBE_MODEL, DIALOG_MODEL];
/** The default shown in Settings. */
export const LIVE_MODEL = TRANSCRIBE_MODEL;
const isTranscribeModel = (m: string) => /transcribe/.test(m);
/** Speech heard (mic level) without any text back for this long: the session is not working. */
export const DEAF_MS = 7000;
/** Nothing at all from the microphone for this long after starting. */
export const SILENT_MS = 4000;
const WS = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

export type LiveState = 'starting' | 'live' | 'paused' | 'cut' | 'stopped';
export interface LiveEvents {
  /** The words being heard now (not final yet). */
  onInterim(text: string): void;
  /** Words to put into the document. */
  onFinal(text: string): void;
  onState(s: LiveState, why?: string): void;
}
export interface LiveEngine {
  start(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
}

type SR = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const SRClass = (): (new () => SR) | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const APPLE = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && !/Chrome|CriOS|Edg/.test(navigator.userAgent);
/** The browser's own recognition can do Bangla here (Chrome/Edge; not Apple's Safari). */
export const browserLiveOk = () => Boolean(SRClass()) && !APPLE;

/** Which engine live typing uses here, or null when it cannot work. */
export function liveEngineKind(hasKey: boolean): 'gemini' | 'browser' | null {
  if (hasKey && typeof WebSocket !== 'undefined') return 'gemini';
  if (browserLiveOk()) return 'browser';
  return null;
}

// ---------------------------------------------------------------------------------------------------
/** Microphone → 16 kHz PCM pieces (about 0.25 s each), for streaming. */
export interface Mic {
  onPiece?: (pcm16: Int16Array, level: number) => void;
  onLost?: () => void;
  open(): Promise<void>;
  close(): void;
}

class MicStream implements Mic {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: ScriptProcessorNode | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  onPiece?: (pcm16: Int16Array, level: number) => void;
  onLost?: () => void;
  private lostT?: number;

  async open(): Promise<void> {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = this.ctx ?? new AC();
    this.ctx = ctx;
    const resumed = ctx.resume().catch(() => {}); // inside the tap
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    await resumed;
    for (const t of this.stream.getAudioTracks()) t.onended = () => this.onLost?.();
    // iPhone/iPad: the audio session often blinks to "interrupted"/"suspended" right after the mic opens. Try to resume,
    // and call it lost only when it stays so (a phone call, another app taking the mic).
    ctx.onstatechange = () => {
      clearTimeout(this.lostT);
      if (ctx.state === 'running') return;
      if (ctx.state === 'closed') return;
      void ctx.resume().catch(() => {});
      this.lostT = window.setTimeout(() => { if (this.ctx === ctx && ctx.state !== 'running') this.onLost?.(); }, 1500);
    };
    this.src = ctx.createMediaStreamSource(this.stream);
    this.node = ctx.createScriptProcessor(4096, 1, 1);
    this.node.onaudioprocess = (e) => {
      const f = resampleTo16k(new Float32Array(e.inputBuffer.getChannelData(0)), ctx.sampleRate);
      const out = new Int16Array(f.length);
      let sum = 0;
      for (let i = 0; i < f.length; i++) {
        out[i] = Math.max(-32768, Math.min(32767, Math.round(f[i] * 32767)));
        sum += f[i] * f[i];
      }
      this.onPiece?.(out, f.length ? Math.sqrt(sum / f.length) : 0);
    };
    this.src.connect(this.node);
    this.node.connect(ctx.destination);
  }

  close(): void {
    clearTimeout(this.lostT);
    try { this.src?.disconnect(); this.node?.disconnect(); } catch { /* gone */ }
    if (this.node) this.node.onaudioprocess = null;
    if (this.ctx) this.ctx.onstatechange = null;
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    void this.ctx?.close().catch(() => {});
    this.ctx = null; this.stream = null; this.node = null; this.src = null;
  }
}

const b64 = (pcm: Int16Array) => {
  const u8 = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};

/** RMS level above which the microphone is taken to carry speech (roughly normal talking at arm's length). */
const SPEECH_LEVEL = 0.02;

/** Gemini Live: words as they are spoken. */
export class GeminiLive implements LiveEngine {
  private ws: WebSocket | null = null;
  private mic: Mic;
  private ready = false;
  private heard = '';      // final-to-be text of the current utterance
  private idle?: number;   // puts `heard` into the document after a pause in the words
  private state: LiveState = 'stopped';
  private models: string[];
  /** Time speech was first heard since the last text came back (0 = none pending). */
  private speechSince = 0;
  private anySound = false;
  private startedAt = 0;
  private retried = false;
  private reconnects = 0;
  private watch?: number;
  constructor(private key: string, private lang: string, private ev: LiveEvents, model?: string, private url = WS,
    micFactory: () => Mic = () => new MicStream(), private now: () => number = () => Date.now()) {
    // a model fixed in Settings is used alone; otherwise the dedicated transcriber first, the dialogue model after it
    this.models = model ? [model] : [...LIVE_MODELS];
    this.mic = micFactory();
  }

  /** The model of the current session. */
  get model() { return this.models[0]; }

  private set(s: LiveState, why?: string) { this.state = s; this.ev.onState(s, why); }
  private flush() {
    clearTimeout(this.idle);
    const t = this.heard.replace(/\s+/g, ' ').trim();
    this.heard = '';
    this.ev.onInterim('');
    if (t) this.ev.onFinal(t);
  }
  /** Any text from the server shows the session works. */
  private gotText() { this.speechSince = 0; this.retried = false; this.everText = true; }

  private connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${this.url}?key=${encodeURIComponent(this.key)}`);
      this.ws = ws;
      this.ready = false;
      let opened = false;
      const model = this.model;
      ws.onopen = () => {
        ws.send(JSON.stringify({ setup: {
          model: 'models/' + model,
          // the transcriber answers in text; the dialogue model only speaks back (its answer is ignored)
          generationConfig: { responseModalities: [isTranscribeModel(model) ? 'TEXT' : 'AUDIO'] },
          inputAudioTranscription: { languageCodes: [this.lang] },
        } }));
      };
      ws.onmessage = async (m) => {
        let msg: Record<string, unknown>;
        try { msg = JSON.parse(typeof m.data === 'string' ? m.data : await (m.data as Blob).text()); } catch { return; }
        if (msg.setupComplete) { opened = true; this.ready = true; resolve(); return; }
        const sc = msg.serverContent as { inputTranscription?: { text?: string }; interimInputTranscription?: { text?: string }; turnComplete?: boolean } | undefined;
        if (sc?.inputTranscription?.text) {
          this.gotText();
          this.heard += sc.inputTranscription.text;
          this.ev.onInterim(this.heard);
          clearTimeout(this.idle);
          this.idle = window.setTimeout(() => this.flush(), 1400);
        } else if (sc?.interimInputTranscription?.text) {
          this.gotText();
          this.ev.onInterim((this.heard + ' ' + sc.interimInputTranscription.text).trim());
        }
        if (sc?.turnComplete) this.flush();
        if (msg.goAway) void this.renew(); // the session is ending: carry on in a new one
      };
      ws.onerror = () => { if (!opened) reject(new Error('connect')); };
      ws.onclose = (e) => {
        if (!opened) return reject(new Error(e.reason || 'closed ' + e.code));
        if (this.ws !== ws || this.state !== 'live') return;
        // a session ends by itself (time limit, a short network drop): open a new one quietly, a few times
        this.flush();
        if (this.reconnects < 3) {
          this.reconnects++;
          void this.connect().catch(() => { if (this.state === 'live') { this.mic.close(); this.set('cut', e.reason || 'network'); } });
          return;
        }
        this.mic.close();
        this.set('cut', e.reason || 'network');
      };
    });
  }

  /** Connect with the first model that sets up; a model the key cannot use is dropped from the list. */
  private async connectAny(): Promise<void> {
    for (;;) {
      try {
        return await this.connect();
      } catch (e) {
        if (this.models.length < 2) throw e;
        this.models.shift();
      }
    }
  }

  /** A new session in place of one that is ending (sessions are limited in length). */
  private async renew() {
    const old = this.ws;
    this.flush();
    try { await this.connect(); } catch { /* the old one goes on until it closes */ }
    try { old?.close(); } catch { /* gone */ }
  }

  /** Every second while live: speech without any text back, or a silent microphone, means it is not working. */
  private check() {
    if (this.state !== 'live') return;
    const t = this.now();
    if (!this.anySound && t - this.startedAt > SILENT_MS) {
      this.stopQuiet('silent');
      return;
    }
    if (this.speechSince && t - this.speechSince > DEAF_MS) {
      if (!this.retried) {
        // once: a fresh session (and the next model when the default list is in use)
        this.retried = true;
        this.speechSince = t;
        const old = this.ws;
        this.ws = null;
        try { old?.close(); } catch { /* gone */ }
        if (this.models.length > 1 && this.models[0] === TRANSCRIBE_MODEL && !this.everText) this.models.shift();
        void this.connectAny().catch(() => this.stopQuiet('network'));
        return;
      }
      // It worked earlier in this session (text came back) and now does not: the session went stale, most often after
      // the phone left the app for a while (WhatsApp, a call) and came back. Not the free limit: once more from
      // scratch, a new microphone and a new connection, before saying it does not work (decisions.md 192).
      if (this.everText && !this.fresh) {
        this.fresh = true;
        void this.restartAll();
        return;
      }
      this.stopQuiet('deaf');
    }
  }
  private everText = false;
  /** A from-scratch restart was tried in this session (decisions.md 192). */
  private fresh = false;

  /** Close the microphone and the connection, open both again, and listen on. */
  private async restartAll() {
    this.flush();
    this.mic.close();
    const old = this.ws;
    this.ws = null;
    try { old?.close(); } catch { /* gone */ }
    clearInterval(this.watch);
    this.set('starting');
    this.hookMic();
    try {
      await Promise.all([this.mic.open(), this.connectAny()]);
      this.goLive();
      this.retried = true; // the fresh session counts as the one retry
    } catch (e) {
      this.mic.close();
      this.set('cut', (e as Error).message || 'network');
    }
  }

  private stopQuiet(why: string) {
    this.flush();
    this.mic.close();
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(); } catch { /* gone */ }
    clearInterval(this.watch);
    this.set('cut', why);
  }

  private hookMic() {
    this.mic.onPiece = (pcm, level) => {
      if (this.state !== 'live') return;
      if (level > 0.0005) this.anySound = true;
      if (level > SPEECH_LEVEL && !this.speechSince) this.speechSince = this.now();
      if (this.ready && this.ws?.readyState === WebSocket.OPEN)
        this.ws.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: b64(pcm) } } }));
    };
    this.mic.onLost = () => { if (this.state === 'live') this.stopQuiet('mic'); };
  }

  private goLive() {
    this.startedAt = this.now();
    this.anySound = false;
    this.speechSince = 0;
    this.retried = false;
    this.reconnects = 0;
    this.set('live');
    clearInterval(this.watch);
    this.watch = window.setInterval(() => this.check(), 1000);
  }

  async start() {
    this.set('starting');
    this.hookMic();
    try {
      await Promise.all([this.mic.open(), this.connectAny()]);
    } catch (e) {
      this.mic.close();
      this.ws?.close();
      this.set('stopped', (e as Error).message);
      throw e;
    }
    this.goLive();
  }

  /** Let the last words arrive, then close. */
  private async wind() {
    clearInterval(this.watch);
    // the connection being closed is the one open now: a ▶ during the wait opens a new one, which must stay
    const ws = this.ws;
    try { ws?.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })); } catch { /* closed */ }
    await new Promise((r) => setTimeout(r, 1200));
    this.flush();
    if (this.ws === ws) this.ws = null;
    try { ws?.close(); } catch { /* gone */ }
  }

  async pause() {
    if (this.state !== 'live') return;
    this.state = 'paused';
    this.mic.close();
    await this.wind();
    // a ▶ during the wait has started it again: that stays (decisions.md 192)
    if (this.state === 'paused') this.set('paused');
  }

  async resume() {
    this.set('starting');
    this.fresh = false;
    this.hookMic();
    try {
      await Promise.all([this.mic.open(), this.connectAny()]);
      this.goLive();
    } catch (e) {
      this.mic.close();
      this.set('cut', (e as Error).message);
    }
  }

  async stop() {
    const was = this.state;
    this.state = 'stopped';
    clearInterval(this.watch);
    this.mic.close();
    if (was === 'live') await this.wind(); else { this.flush(); this.ws?.close(); this.ws = null; }
    this.set('stopped');
  }
}

/** The browser's own recognition (Chrome/Edge): free, no key; audio goes to the browser maker's service. */
export class BrowserLive implements LiveEngine {
  private r: SR | null = null;
  private want = false;
  private again?: ReturnType<typeof setTimeout>;
  private fails = 0;
  constructor(private lang: string, private ev: LiveEvents, private android = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent),
    private make: () => (new () => SR) | null = SRClass) {}

  private open() {
    const C = this.make();
    if (!C) throw new Error('unsupported');
    const r = new C();
    r.lang = this.lang;
    // Chrome on Android repeats or drops words in continuous mode: there, one sentence per session, started again
    r.continuous = !this.android;
    r.interimResults = true;
    r.onresult = (e) => {
      this.fails = 0;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) this.ev.onFinal(res[0].transcript.trim());
        else interim += res[0].transcript;
      }
      this.ev.onInterim(interim.trim());
    };
    // Chrome ends a session after silence (Android after every sentence): while wanted, a new one after a moment.
    // Starting the ended one again at once often throws, which used to stop Live without a word.
    r.onend = () => {
      if (this.r !== r || !this.want) return;
      this.ev.onInterim('');
      this.restart();
    };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      this.want = false;
      clearTimeout(this.again);
      this.ev.onState(e.error === 'network' ? 'cut' : 'stopped', e.error);
    };
    this.r = r;
    r.start();
  }

  private restart() {
    clearTimeout(this.again);
    this.again = setTimeout(() => {
      if (!this.want) return;
      try {
        this.open();
      } catch {
        if (++this.fails > 3) { this.want = false; this.ev.onState('cut', 'ended'); }
        else this.restart();
      }
    }, this.android ? 250 : 120);
  }

  private end() { this.want = false; clearTimeout(this.again); const r = this.r; this.r = null; try { r?.stop(); } catch { /* ended */ } this.ev.onInterim(''); }
  async start() { this.want = true; this.fails = 0; this.open(); this.ev.onState('live'); }
  async pause() { this.end(); this.ev.onState('paused'); }
  async resume() { this.want = true; this.fails = 0; this.open(); this.ev.onState('live'); }
  async stop() { this.end(); this.ev.onState('stopped'); }
}
