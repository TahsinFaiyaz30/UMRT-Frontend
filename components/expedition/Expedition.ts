'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { audible } from '@/lib/sound';
import { Traverse } from '@/lib/expedition';
import { modelUrl, names, type Rover } from '../vehicle/rover';

// Request inside the originating click. The root survives the change of HUD.
export function captureView(touch = false) {
  if (document.hidden) return;
  if (touch || document.pointerLockElement) return;
  const host = document.querySelector<HTMLElement>('.mission-experience');
  try {
    host?.requestPointerLock?.()?.catch(() => {});
  } catch {
    /* Drag remains available in embeds. */
  }
}
export function freeView() {
  if (document.pointerLockElement?.matches('.mission-experience')) document.exitPointerLock();
}

const key = 'umrt.expedition.vehicle.v1';
let tabChecked = false;
function remembered(): Rover | null {
  try {
    const saved = sessionStorage.getItem(key) as Rover;
    // An opener can clone sessionStorage. A fresh document opened by another
    // window should still get a choice. Reloads and client navigation keep it.
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    if (!tabChecked && window.opener && nav?.type === 'navigate') return null;
    return names.includes(saved) ? saved : null;
  } catch {
    return null;
  }
}
export function useMission() {
  // A laptop may advertise both fine and coarse pointers. Record the input
  // which actually launched the drive, including taps on the vehicle picker.
  const touchInput = useRef(typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches);
  useEffect(() => {
    const pointer = (e: PointerEvent) => { touchInput.current = e.pointerType !== 'mouse'; };
    const keyboard = () => { touchInput.current = false; };
    window.addEventListener('pointerdown', pointer, true);
    window.addEventListener('keydown', keyboard, true);
    return () => {
      window.removeEventListener('pointerdown', pointer, true);
      window.removeEventListener('keydown', keyboard, true);
    };
  }, []);
  const [initial] = useState(remembered);
  const [vehicle, setVehicle] = useState<Rover>(initial ?? 'AURION');
  const [draft, select] = useState(vehicle);
  const [journal, setJournal] = useState(false);
  const [picker, setPicker] = useState(!initial);
  const [first, setFirst] = useState(!initial);
  const [game, setGame] = useState<Traverse | null>(null);
  const [loaded, setLoaded] = useState<Rover | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [flash, blip] = useState(0);
  const name = picker ? draft : vehicle;
  useEffect(() => {
    if (!flash) return;
    const index = names.indexOf(name);
    audible()?.play('press', picker ? 'switch' : 'stopB', picker ? 0.123 : 0.102,
      (index - 2.5) / 7, 0.99, picker ? 6700 : 5000, 0.11);
  }, [flash, picker, name]);
  useEffect(() => {
    tabChecked = true;
    // Let the browser transfer only the chosen asset during the approach,
    // before the terrain's Suspense boundary has committed.
    const hint = document.createElement('link');
    hint.rel = 'preload';
    hint.as = 'fetch';
    hint.crossOrigin = 'anonymous';
    hint.href = modelUrl(initial ?? 'AURION');
    document.head.appendChild(hint);
    return () => hint.remove();
  }, [initial]);
  function open() {
    if (game && (!game.home || game.target >= 0)) return;
    game?.stop();
    freeView();
    select(vehicle);
    setPicker(true);
    blip((n) => n + 1);
  }
  function confirm() {
    try {
      sessionStorage.setItem(key, name);
    } catch {}
    setVehicle(name);
    setFirst(false);
    setPicker(false);
    if (game) captureView(touchInput.current);
    blip((n) => n + 1);
  }
  function cancel() {
    if (first) {
      confirm();
      return;
    }
    select(vehicle);
    setPicker(false);
    blip((n) => n + 1);
  }
  return {
    first,
    touchInput,
    picker,
    journal,
    setJournal,
    game,
    vehicle,
    name,
    loaded,
    setLoaded,
    failed,
    setFailed,
    retry,
    reload: () => setRetry((n) => n + 1),
    flash,
    open,
    confirm,
    cancel,
    choose: (id: Rover) => {
      if (id !== name) {
        select(id);
        blip((n) => n + 1);
      }
    },
    drive: () => {
      captureView(touchInput.current);
      setGame(new Traverse());
      blip((n) => n + 1);
    },
    exit: () => {
      freeView();
      game?.stop();
      setJournal(false);
      setGame(null);
      setPicker(false);
      blip((n) => n + 1);
    },
  };
}
export const MissionContext = createContext<ReturnType<typeof useMission> | null>(null);
export const useExpedition = () => useContext(MissionContext)!;
