/**
 * Read aloud in clear Bangladeshi Bangla and English (decisions.md 213): the court Worker's /speak gives Azure's
 * neural voices (Nabanita, a woman; Pradeep, a man; English in an English voice) as mp3. Used by ProNotes' Read
 * Aloud and by the apps site's chat windows. When the Worker or the voice service is not there, `speak` answers
 * false and the caller uses the device's own voice as before.
 * iPad Safari plays sound only from a tap: `unlock()` is called in the tap itself, before the sound is fetched.
 */
export type VoiceChoice = 'f' | 'm' | 'device';

/** a fraction of a second of silence (WAV), played in the tap so the later sound may play */
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

export interface CloudVoice {
  /** call in the tap (pointer or click handler), before any await */
  unlock(): void;
  /** fetch (or take from memory) and play; false when the cloud voice is not there */
  speak(text: string, o?: { voice?: 'f' | 'm'; rate?: number; onend?: () => void; keep?: boolean }): Promise<boolean>;
  /** fetch ahead, so the next sentence starts without a gap */
  /** `keep: false`: the Worker does not keep the sound in its cache (a draft's text) */
  prefetch(text: string, voice?: 'f' | 'm', keep?: boolean): void;
  stop(): void;
}

export function cloudVoice(api: string): CloudVoice {
  const el = typeof Audio !== 'undefined' ? new Audio() : null;
  const got = new Map<string, Promise<string | null>>();
  const fetchOne = (text: string, voice: 'f' | 'm', keep = true) => {
    const k = voice + '|' + text;
    if (!got.has(k)) {
      got.set(k, fetch(api.replace(/\/$/, '') + '/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voice, ...(keep ? {} : { keep: false }) }), signal: AbortSignal.timeout(30000) })
        .then(async (r) => (r.ok && (r.headers.get('Content-Type') ?? '').includes('audio') ? URL.createObjectURL(await r.blob()) : null))
        .catch(() => null)
        .then((u) => { if (!u) got.delete(k); return u; }));
      // keep the last few in memory
      if (got.size > 40) { const [first] = got.keys(); void got.get(first)?.then((u) => u && URL.revokeObjectURL(u)); got.delete(first); }
    }
    return got.get(k)!;
  };
  let token = 0;
  return {
    unlock() { if (!el) return; try { el.src = SILENT; void el.play().catch(() => {}); } catch { /* nothing to unlock */ } },
    async speak(text, o = {}) {
      if (!api || !el || !text.trim()) return false;
      const mine = ++token;
      const url = await fetchOne(text, o.voice ?? 'f', o.keep ?? true);
      if (!url || mine !== token) return !!url;
      el.src = url;
      el.playbackRate = o.rate ?? 1;
      el.onended = () => { if (mine === token) o.onend?.(); };
      el.onerror = () => { if (mine === token) o.onend?.(); };
      try { await el.play(); return true; } catch { return false; }
    },
    prefetch(text, voice = 'f', keep = true) { if (api && text.trim()) void fetchOne(text, voice, keep); },
    stop() { token++; if (el) { el.pause(); el.onended = null; } },
  };
}

/** the voice chosen on this device; ProNotes' own default is the device's voice (a draft's text goes to Microsoft
 *  only when the owner chooses a cloud voice), the chat windows' default is Nabanita */
export function voiceChoice(key: string, dflt: VoiceChoice): VoiceChoice {
  try { const v = localStorage.getItem(key); return v === 'f' || v === 'm' || v === 'device' ? v : dflt; } catch { return dflt; }
}
export function setVoiceChoice(key: string, v: VoiceChoice): void { try { localStorage.setItem(key, v); } catch { /* storage off */ } }
