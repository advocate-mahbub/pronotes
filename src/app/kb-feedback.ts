/**
 * A key's feel and sound (decisions.md 106), both off unless chosen in Settings, both on this device only.
 * Haptic: Android has navigator.vibrate; iPhone Safari has none, but since iOS 18 a tap on a switch-style
 * checkbox gives the system's light tick, so a hidden one is tapped for each key (Apple may stop this; older
 * iOS simply stays still). Sound: a short click made with Web Audio (iOS decides whether the silent switch
 * mutes it).
 */
import { load } from './prefs';

let label: HTMLLabelElement | null = null;
let ctx: AudioContext | null = null;

export function keyHaptic(): void {
  if (!load('device.haptic', false)) return;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') { navigator.vibrate(8); return; }
  if (typeof document === 'undefined') return;
  if (!label) {
    label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:-200px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.tabIndex = -1;
    input.setAttribute('switch', '');
    label.append(input);
    document.body.append(label);
  }
  label.click();
}

export function keySound(): void {
  if (!load('device.keyClick', false)) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    // a short burst of noise through a band filter: closer to a key's click than a beep
    const n = Math.floor(ctx.sampleRate * 0.025);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400;
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(t);
  } catch { /* no sound here */ }
}
