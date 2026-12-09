// Sounds made in the browser: knocks, glass, and two short tones. There are no sound files.
import type { Sound } from './world';

let context: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
let muted = false;
let recent = 0;
let recentAt = 0;

/** Call from a click or a key press: browsers let sound start only then. */
export function wake(): void {
  if (context) {
    if (context.state === 'suspended') void context.resume();
    return;
  }
  const Maker = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Maker) return;
  context = new Maker();
  const squash = context.createDynamicsCompressor();
  out = context.createGain();
  out.gain.value = muted ? 0 : 0.6;
  out.connect(squash).connect(context.destination);
  noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

export function mute(on: boolean): void {
  muted = on;
  if (out && context) out.gain.setTargetAtTime(on ? 0 : 0.6, context.currentTime, 0.02);
}

/** At most eight sounds in a tenth of a second, so that a falling shelf does not roar. */
function room(): { c: AudioContext; to: GainNode; t: number } | null {
  if (!context || !out || muted || context.state !== 'running') return null;
  const t = context.currentTime;
  if (t - recentAt > 0.1) {
    recentAt = t;
    recent = 0;
  }
  return ++recent > 8 ? null : { c: context, to: out, t };
}

function hiss(c: AudioContext, to: AudioNode, t: number, type: BiquadFilterType, from: number, until: number, level: number, length: number): void {
  if (!noise) return;
  const source = c.createBufferSource();
  source.buffer = noise;
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(until, t + length);
  const gain = c.createGain();
  gain.gain.setValueAtTime(level, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  source.connect(filter).connect(gain).connect(to);
  source.start(t, Math.random() * 0.5, length + 0.02);
}

function tone(c: AudioContext, to: AudioNode, t: number, type: OscillatorType, from: number, until: number, level: number, length: number): void {
  const source = c.createOscillator();
  source.type = type;
  source.frequency.setValueAtTime(from, t);
  source.frequency.exponentialRampToValueAtTime(until, t + length);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(level, t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  source.connect(gain).connect(to);
  source.start(t);
  source.stop(t + length + 0.02);
}

/** A thing hits something. strength is 0 to 1. */
export function knock(sound: Sound, strength: number, broke: boolean): void {
  const r = room();
  if (!r) return;
  const { c, to, t } = r;
  const level = 0.15 + strength * 0.5;
  if (broke && (sound === 'glass' || sound === 'ceramic')) {
    hiss(c, to, t, 'highpass', sound === 'glass' ? 3200 : 1800, 900, 0.5, 0.32);
    for (let i = 0; i < 5; i++) tone(c, to, t + i * 0.022 + Math.random() * 0.02, 'sine', 2200 + Math.random() * 4200, 1800 + Math.random() * 2500, 0.1, 0.12 + Math.random() * 0.18);
  } else if (sound === 'glass' || sound === 'ceramic' || sound === 'metal') {
    const pitch = sound === 'glass' ? 2600 : sound === 'ceramic' ? 1500 : 900;
    tone(c, to, t, 'sine', pitch * (0.9 + Math.random() * 0.3), pitch * 0.85, level * 0.3, 0.1);
    tone(c, to, t, 'sine', pitch * 2.3, pitch * 2.1, level * 0.14, 0.07);
    hiss(c, to, t, 'bandpass', pitch, pitch * 0.6, level * 0.25, 0.04);
  } else {
    const soft = sound === 'soft' || sound === 'paper';
    hiss(c, to, t, 'lowpass', soft ? 500 : 900, 120, level * (soft ? 0.5 : 0.8), soft ? 0.09 : 0.12);
    if (!soft) tone(c, to, t, 'sine', 140, 70, level * 0.6, 0.12);
  }
}

export function leap(): void {
  const r = room();
  if (r) hiss(r.c, r.to, r.t, 'bandpass', 500, 1500, 0.12, 0.16);
}

/** The cat lands on its paws. */
export function paws(perfect: boolean): void {
  const r = room();
  if (!r) return;
  hiss(r.c, r.to, r.t, 'lowpass', 500, 150, 0.3, 0.08);
  tone(r.c, r.to, r.t, 'triangle', 660, 660, 0.14, 0.09);
  tone(r.c, r.to, r.t + 0.08, 'triangle', perfect ? 990 : 880, perfect ? 990 : 880, 0.14, 0.14);
}

/** The cat lands on its back. */
export function thump(): void {
  const r = room();
  if (!r) return;
  hiss(r.c, r.to, r.t, 'lowpass', 700, 90, 0.7, 0.18);
  tone(r.c, r.to, r.t, 'sine', 150, 55, 0.6, 0.22);
  tone(r.c, r.to, r.t + 0.05, 'triangle', 330, 165, 0.16, 0.35);
}
