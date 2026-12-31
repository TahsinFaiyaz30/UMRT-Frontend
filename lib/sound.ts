import { sounds, type Bank, type Sound } from './foley';

type Voice = {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode;
  last: number;
};

const preference = 'umrt.sound.enabled';
const listeners = new Set<() => void>();
let enabled = true;
let foreground = true;
let mixer: Mixer | undefined;
let mediaPlaying = false;
let route = '';
const clamp = (v: number, low = 0, high = 1) => Math.max(low, Math.min(high, v));
const notify = () => listeners.forEach(fn => fn());

// One mixer for the whole site. Only contact and instrument events play audio.
// The audio clock owns envelopes, including release if a visual frame stalls.
class Mixer {
  private master: GainNode;
  private samples: Partial<Record<Bank, AudioBuffer>> = {};
  private loading = new Set<Bank>();
  private live = new Map<string, Voice>();
  private gates = new Map<string, number>();
  private lastTake = new Map<string, Sound>();
  private voices = new Set<Voice>();
  private retire?: number;
  private suspend?: number;
  private abort = new AbortController();

  constructor(readonly ctx: AudioContext) {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.16;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const rumble = ctx.createBiquadFilter();
    rumble.type = 'highpass';
    rumble.frequency.value = 38;
    this.master.connect(rumble).connect(limiter).connect(ctx.destination);
    ctx.onstatechange = notify;
  }

  preload(bank: Bank) {
    if (this.samples[bank] || this.loading.has(bank)) return;
    this.loading.add(bank);
    const signal = this.abort.signal;
    void fetch('/sound/' + bank + '.mp3', { signal })
      .then(res => {
        if (!res.ok) throw new Error('Audio unavailable');
        return res.arrayBuffer();
      })
      .then(bytes => this.ctx.decodeAudioData(bytes))
      .then(buffer => { if (!signal.aborted) this.samples[bank] = buffer; })
      .catch(() => {
        // Stay quiet when offline. Avoid a new request on every animation frame.
        if (!signal.aborted) window.setTimeout(() => this.loading.delete(bank), 15000);
      });
  }

  prepare(path: string) {
    this.preload('panel');
    if (path === '/') {
      this.preload('flight');
      this.preload('surface');
    }
    if (path === '/submissions') this.preload('binding');
  }

  wake(gesture: boolean) {
    clearTimeout(this.suspend);
    // A fresh context starts automatically wherever playback is permitted.
    // A blocked tab resumes inside the first genuine input event.
    if (this.ctx.state !== 'running' && gesture) void this.ctx.resume().catch(() => {});
    this.master.gain.setTargetAtTime(0.8, this.ctx.currentTime, 0.009);
  }

  quiet(sleep = false) {
    const t = this.ctx.currentTime;
    if (sleep) this.master.gain.setTargetAtTime(0, t, 0.008);
    for (const v of this.voices) {
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(0, t, 0.009);
      v.source.stop(t + 0.052);
    }
    this.live.clear();
    this.gates.clear();
    if (sleep) {
      clearTimeout(this.suspend);
      this.suspend = window.setTimeout(() => { void this.ctx.suspend().catch(() => {}); }, 90);
    }
  }

  dispose() {
    this.abort.abort();
    clearTimeout(this.retire);
    clearTimeout(this.suspend);
    this.voices.clear();
    this.live.clear();
    this.ctx.onstatechange = null;
    void this.ctx.close().catch(() => {});
  }

  private voice(take: Sound, loop: boolean, speed: number, level: number, cutoff: number, pan: number) {
    const [bank, start, length] = sounds[take];
    const buffer = this.samples[bank];
    if (!buffer) {
      this.preload(bank);
      return;
    }
    if (this.voices.size >= 20) return;
    const ctx = this.ctx;
    const gain = ctx.createGain(), filter = ctx.createBiquadFilter(), position = ctx.createStereoPanner();
    filter.type = 'lowpass';
    filter.Q.value = -3;
    filter.frequency.value = cutoff;
    position.pan.value = clamp(pan, -1, 1);
    gain.gain.value = level;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    source.connect(filter).connect(gain).connect(position).connect(this.master);
    const v = { source, filter, pan: position, gain, last: -1 };
    this.voices.add(v);
    source.onended = () => {
      this.voices.delete(v);
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
      position.disconnect();
    };
    if (loop) {
      source.loop = true;
      source.loopStart = start;
      source.loopEnd = start + length;
      source.start(ctx.currentTime, start + Math.random() * length);
    } else {
      // Duration is in source time. The natural attack and decay stay intact.
      source.start(ctx.currentTime, start, length);
    }
    return v;
  }

  private sweep = () => {
    const t = this.ctx.currentTime;
    for (const [channel, v] of this.live) {
      if (t - v.last < 0.43) continue;
      this.live.delete(channel);
      v.source.stop();
    }
    this.retire = this.live.size ? window.setTimeout(this.sweep, 220) : undefined;
  };

  stop(channel: string, fade = 0.016) {
    const v = this.live.get(channel);
    if (!v) return;
    const now = this.ctx.currentTime;
    this.live.delete(channel);
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, fade);
    v.source.stop(now + fade * 6);
  }

  roll(channel: string, take: Sound, speed: number, level: number, cutoff: number, pan = 0) {
    if (level < 0.001 || !Number.isFinite(speed + level + cutoff + pan)) return;
    const now = this.ctx.currentTime;
    let v = this.live.get(channel);
    if (v && now - v.last < 0.022) return;
    const rate = clamp(speed, 0.45, 1.8);
    if (!v) {
      if (this.live.size >= 8) return;
      v = this.voice(take, true, rate, 0, cutoff, pan);
      if (!v) return;
      this.live.set(channel, v);
      this.retire ??= window.setTimeout(this.sweep, 220);
    }
    v.last = now;
    v.source.playbackRate.setTargetAtTime(rate, now, 0.042);
    v.filter.frequency.setTargetAtTime(cutoff, now, 0.035);
    v.pan.pan.setTargetAtTime(clamp(pan, -1, 1), now, 0.045);
    const amp = v.gain.gain;
    amp.cancelScheduledValues(now);
    amp.setTargetAtTime(clamp(level, 0, 0.65), now, 0.023);
    amp.setTargetAtTime(0, now + 0.105, 0.047);
  }

  // Timing comes from the scene, with a short refractory interval to reject
  // repeat events from the same contact. Never chop a phrase into random grains.
  play(id: string, takes: Sound | readonly Sound[], level: number, pan = 0, rate = 1,
    cutoff = 14000, gap = 0.082) {
    if (level < 0.002 || !Number.isFinite(level + pan + rate + cutoff)) return;
    const t = this.ctx.currentTime;
    if (t < (this.gates.get(id) ?? -1)) return;
    let take: Sound;
    if (typeof takes === 'string') take = takes;
    else {
      let i = Math.floor(Math.random() * takes.length);
      if (takes[i] === this.lastTake.get(id)) i = (i + 1) % takes.length;
      take = takes[i];
    }
    const variation = take === 'receiver' ? 1 : 0.983 + Math.random() * 0.034;
    const speed = clamp(rate * variation, 0.55, 1.55);
    if (this.voice(take, false, speed, clamp(level, 0, 0.88), cutoff, pan)) {
      this.lastTake.set(id, take);
      this.gates.set(id, t + gap);
    }
  }
}

export function audible() {
  return enabled && foreground && !mediaPlaying && mixer?.ctx.state === 'running' ? mixer : undefined;
}
export const soundEnabled = () => enabled;
export const soundBlocked = () => enabled && foreground && !mediaPlaying && mixer?.ctx.state === 'suspended';
export function onSoundChange(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function prepare(gesture: boolean) {
  if (!foreground || !enabled || mediaPlaying || typeof window === 'undefined' || !window.AudioContext) return;
  try {
    if (!mixer) {
      mixer = new Mixer(new AudioContext({ latencyHint: 'interactive' }));
      mixer.prepare(route);
      notify();
    }
    mixer.wake(gesture);
  } catch { /* Restricted contexts stay silent. */ }
}
export function unlockSound() {
  if (mixer?.ctx.state !== 'running') prepare(true);
}
export function enterSoundScene(path: string) {
  route = path;
  if (enabled) mixer?.prepare(path);
}
export function toggleSound() {
  enabled = !enabled;
  try { localStorage.setItem(preference, String(enabled)); } catch {}
  if (!enabled) mixer?.quiet(true);
  else {
    prepare(true);
    mixer?.prepare(route);
  }
  notify();
}
export function setAudibility(visible: boolean, media: boolean) {
  const resume = !foreground || mediaPlaying;
  foreground = visible;
  mediaPlaying = media;
  if (!enabled || !visible || media) mixer?.quiet(true);
  else if (resume) prepare(true);
  notify();
}
export function initializeSound() {
  enabled = true;
  try { enabled = localStorage.getItem(preference) !== 'false'; } catch {}
  foreground = !document.hidden;
  route = location.pathname;
  prepare(false);
  notify();
  return () => {
    mixer?.dispose();
    mixer = undefined;
    mediaPlaying = false;
  };
}
