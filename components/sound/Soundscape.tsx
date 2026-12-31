'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import {
  audible, enterSoundScene, initializeSound, onSoundChange, setAudibility, soundEnabled, soundBlocked, toggleSound, unlockSound,
} from '@/lib/sound';

export function SoundSwitch({ game = false, flight = false }: { game?: boolean; flight?: boolean }) {
  const on = useSyncExternalStore(onSoundChange, soundEnabled, () => true);
  const blocked = useSyncExternalStore(onSoundChange, soundBlocked, () => false);
  const label = on ? 'Mute sound' : 'Unmute sound';
  return (
    <>
      <button type="button" data-sound="" aria-label={label} title={label + ' (M)'}
        aria-keyshortcuts="M" onClick={toggleSound}>
        {game && <kbd aria-hidden="true">M</kbd>}
        <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19"
          stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" fill="none" strokeWidth="1.65">
          <path d="M3 9h4l5-4v14l-5-4H3z" />
          <path d={on ? 'M16 8q4 4 0 8M19 5q7 7 0 14' : 'M16 9l6 6m0-6-6 6'} />
        </svg>
        {flight && <span>{on ? 'Sound on' : 'Sound off'}</span>}
      </button>
      {flight && blocked && <button type="button" className="flight-listen" onClick={unlockSound}>Tap to hear arrival</button>}
    </>
  );
}

const limit = (v: number) => Math.min(1, Math.max(0, v));
const side = (x: number) => ((x / innerWidth) * 2 - 1) * 0.78;
export function Soundscape() {
  const path = usePathname();
  useEffect(() => initializeSound(), []);
  useEffect(() => {
    const abort = new AbortController();
    const listen = { capture: true, passive: true, signal: abort.signal };
    enterSoundScene(path);
    let down = 0, pressure = 0;
    const video = () => {
      const playing = Array.from(document.querySelectorAll('video,audio'))
        .some(el => el instanceof HTMLMediaElement && !el.paused && !el.ended && !el.muted && el.volume > 0);
      setAudibility(!document.hidden, playing);
    };
    video();
    for (const type of ['visibilitychange', 'play', 'pause', 'ended', 'emptied', 'volumechange']) {
      document.addEventListener(type, video, listen);
    }
    window.addEventListener('pagehide', () => setAudibility(false, false), listen);
    window.addEventListener('pageshow', video, listen);
    window.addEventListener('pointerdown', event => {
      down = performance.now();
      pressure = event.pressure;
      if (!(event.target instanceof Element && event.target.closest('button[data-sound]'))) unlockSound();
    }, listen);
    window.addEventListener('pointerup', event => {
      // iOS grants activation on touch release.
      if (event.pointerType !== 'mouse' && !(event.target instanceof Element && event.target.closest('[data-sound]'))) unlockSound();
    }, listen);
    window.addEventListener('keydown', event => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey ||
          event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.code === 'KeyM') {
        toggleSound();
        return;
      }
      if (!(event.target instanceof Element && event.target.closest('[data-sound]'))) unlockSound();
    }, listen);
    window.addEventListener('click', event => {
      const el = event.target instanceof Element && event.target.closest('button, a, [role="tab"], [role="switch"], summary, select');
      if (!el || el.closest('[data-sound], .flight-listen, [disabled], [aria-disabled="true"]')) return;
      unlockSound();
      // The animated object owns these contacts. A second generic button
      // click would disconnect the sound from its visible point of impact.
      if (el.closest('[data-foley], [data-instrument] [aria-pressed]')) return;
      const pan = event.detail ? side(event.clientX) * 0.6 : 0;
      const force = event.detail ? 0.4 + 0.24 * pressure + 0.22 * limit((performance.now() - down) / 420) : 0.58;
      const closing = el.getAttribute('aria-expanded') === 'true' || el.getAttribute('aria-pressed') === 'true';
      audible()?.play('press', closing ? 'release' : ['pressA','pressB','pressC'],
        0.135 * force, pan, closing ? 0.95 : 1, 5500 + force * 3900, 0.06);
    }, listen);

    // Give physical controls tactile stops, never sonify ordinary scrolling,
    // pointer travel, passive animation, hover or typing.
    const steps = new WeakMap<HTMLInputElement, number>();
    document.addEventListener('input', event => {
      const slider = event.target;
      if (!(slider instanceof HTMLInputElement) || slider.type !== 'range') return;
      const amount = limit((slider.valueAsNumber - Number(slider.min)) /
        Math.max(0.001, Number(slider.max || 100) - Number(slider.min)));
      const mark = Math.round(amount * 10);
      const last = steps.get(slider);
      if (last === mark) return;
      steps.set(slider, mark);
      const force = Math.min(0.042, Math.abs(mark - (last ?? mark)) * 0.009);
      audible()?.play('scale', 'detent', 0.043 + force, (amount - 0.5) * 0.44, 1, 5400, 0.13);
    }, listen);
    return () => {
      abort.abort();
      audible()?.quiet();
    };
  }, [path]);
  return null;
}
