'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';

const ACTIVE_FRAME_INTERVAL_MS = 1_000 / 60;
const MODERATE_FRAME_INTERVAL_MS = 1_000 / 40;
const GENTLE_FRAME_INTERVAL_MS = 1_000 / 30;
const IDLE_FRAME_INTERVAL_MS = 1_000 / 30;
const OVERLOAD_FRAME_INTERVAL_MS = 1_000 / 24;
const REDUCED_ACTIVE_FRAME_INTERVAL_MS = 1_000 / 24;
const REDUCED_MOTION_FRAME_INTERVAL_MS = 1_000 / 4;
const ENERGY_DECAY_MS = 440;
const DEFAULT_STARTUP_DURATION_MS = 1_200;

type HybridFrameGovernorProps = {
  activeRef?: { current: boolean };
  idleFps?: number;
  forceActive?: boolean | (() => boolean);
  reduceMotion?: boolean;
  startupDurationMs?: number;
  suspended?: boolean;
};

/**
 * Match WebGL cost to how much the picture is changing. A lightweight RAF
 * scheduler selects the active, easing or idle interval from real pointer velocity, wheel force,
 * dragging, scrolling, and forced animation, then decays back to idle.
 */
export function HybridFrameGovernor({
  activeRef,
  idleFps,
  forceActive = false,
  reduceMotion = false,
  startupDurationMs = DEFAULT_STARTUP_DURATION_MS,
  suspended = false,
}: HybridFrameGovernorProps) {
  const invalidate = useThree((state) => state.invalidate);
  const forceActiveRef = useRef(forceActive);

  useEffect(() => {
    forceActiveRef.current = forceActive;
  }, [forceActive]);

  useEffect(() => {
    if (suspended) return undefined;

    let disposed = false;
    let frame = 0;
    const idleInterval = idleFps ? 1000 / idleFps : IDLE_FRAME_INTERVAL_MS;
    let nextFrame = Number.NEGATIVE_INFINITY;
    let lastSampleTime = performance.now();
    const startupUntil = lastSampleTime + startupDurationMs;
    let energy = 1;
    let pointerDistance = 0;
    let wheelImpulse = 0;
    let overload = 0;
    let foreground = true;
    let lastPointerX: number | undefined;
    let lastPointerY: number | undefined;

    const addEnergy = (amount: number) => {
      energy = Math.max(energy, Math.min(1, amount));
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (document.pointerLockElement && (event.movementX || event.movementY)) addEnergy(1);
      if (lastPointerX !== undefined && lastPointerY !== undefined) {
        pointerDistance += Math.hypot(
          event.clientX - lastPointerX,
          event.clientY - lastPointerY,
        );
      }
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      if (event.buttons !== 0) addEnergy(0.9);
    };

    const handleWheel = (event: WheelEvent) => {
      wheelImpulse = Math.max(
        wheelImpulse,
        Math.min(1, (Math.abs(event.deltaX) + Math.abs(event.deltaY)) / 1_000),
      );
    };
    const wake = () => {
      // Queue the first response immediately, then let one clock pace the
      // entire gesture. Unbounded scroll invalidations defeat caps at 144 Hz.
      if (energy < 0.72 && !document.hidden && foreground) invalidate();
      addEnergy(1);
    };
    const handlePointerDown = wake;
    const handlePointerUp = () => addEnergy(0.38);
    const handleTouchMove = wake;
    const handleScroll = wake;
    const handleKeyDown = wake;
    const handleFocus = () => {
      foreground = true;
      nextFrame = Number.NEGATIVE_INFINITY;
      lastSampleTime = performance.now();
      addEnergy(0.18);
    };
    const resetPointerSample = () => {
      lastPointerX = undefined;
      lastPointerY = undefined;
      pointerDistance = 0;
    };
    const handleBlur = () => {
      foreground = false;
      resetPointerSample();
    };

    const schedule = (now: number) => {
      if (disposed) return;
      if (!document.hidden && foreground) {
        const sampleDuration = Math.min(100, Math.max(1, now - lastSampleTime));
        lastSampleTime = now;
        energy *= Math.exp(-sampleDuration / ENERGY_DECAY_MS);

        // A slow device must not accumulate WebGL/GPU work while trying to
        // reach a tier it physically cannot sustain. Long rAF gaps raise a
        // short-lived pressure score which caps only the expensive tiers; it
        // recovers automatically as soon as the main thread catches up.
        if (sampleDuration >= 50) overload = Math.min(1, overload + 0.34);
        else if (sampleDuration >= 28) overload = Math.min(1, overload + 0.12);
        else overload = Math.max(0, overload - 0.025);

        const pointerSpeed = pointerDistance / (sampleDuration / 1_000);
        pointerDistance = 0;
        const pointerEnergy = Math.min(1, Math.max(0, (pointerSpeed - 40) / 1_200));
        energy = Math.max(energy, pointerEnergy, wheelImpulse);
        wheelImpulse = 0;

        const force = forceActiveRef.current;
        if ((typeof force === 'function' ? force() : force) || now < startupUntil) energy = 1;
        if (activeRef) activeRef.current = energy >= 0.72 && now >= startupUntil;
        let interval = reduceMotion
          ? energy >= 0.28
            ? REDUCED_ACTIVE_FRAME_INTERVAL_MS
            : REDUCED_MOTION_FRAME_INTERVAL_MS
          : energy >= 0.72
            ? ACTIVE_FRAME_INTERVAL_MS
            : energy >= 0.28
              ? MODERATE_FRAME_INTERVAL_MS
              : energy >= 0.06
                ? GENTLE_FRAME_INTERVAL_MS
                : idleInterval;
        if (!reduceMotion && energy < 0.72) {
          // Never deliberately demote active scrolling/dragging below 60 FPS.
          // A slow device already applies natural back-pressure by completing
          // fewer frames; adding another 24/40 FPS cap here produced visible
          // old/new-frame flashes exactly when the picture changed most.
          if (overload >= 0.65) interval = Math.max(interval, OVERLOAD_FRAME_INTERVAL_MS);
          else if (overload >= 0.25) interval = Math.max(interval, MODERATE_FRAME_INTERVAL_MS);
        }
        // Preserve fractional deadlines. Using elapsed % interval on a tick
        // 0.1 ms early put the previous deadline back an entire frame.
        if (now + 0.5 >= nextFrame || nextFrame - now > interval) {
          const reset = now - nextFrame >= interval || nextFrame > now + 0.5;
          nextFrame = (reset ? now : nextFrame) + interval;
          invalidate();
        }
      }
      frame = window.requestAnimationFrame(schedule);
    };

    const handleVisibility = () => {
      if (!document.hidden) {
        nextFrame = Number.NEGATIVE_INFINITY;
        lastSampleTime = performance.now();
        addEnergy(0.18);
      }
    };

    const passive = { passive: true } as const;
    window.addEventListener('pointerdown', handlePointerDown, passive);
    window.addEventListener('pointermove', handlePointerMove, passive);
    window.addEventListener('pointerup', handlePointerUp, passive);
    window.addEventListener('touchmove', handleTouchMove, passive);
    window.addEventListener('wheel', handleWheel, passive);
    window.addEventListener('scroll', handleScroll, passive);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);
    document.documentElement.addEventListener('pointerleave', resetPointerSample);
    document.addEventListener('visibilitychange', handleVisibility);
    frame = window.requestAnimationFrame(schedule);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
      document.documentElement.removeEventListener('pointerleave', resetPointerSample);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [invalidate, reduceMotion, startupDurationMs, suspended, idleFps, activeRef]);

  return null;
}

/** Eagerly retire a route canvas instead of waiting for R3F's delayed teardown. */
export function WebGLRendererLifecycle() {
  const gl = useThree((state) => state.gl);
  const retirement = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useLayoutEffect(() => {
    // StrictMode replays setup/cleanup on the SAME renderer. Cancel that
    // provisional retirement instead of destroying the live second mount.
    clearTimeout(retirement.current);
    const forceContextLoss = gl.forceContextLoss.bind(gl);
    gl.forceContextLoss = () => {
      if (!gl.getContext().isContextLost()) forceContextLoss();
    };
    return () => {
      retirement.current = setTimeout(() => {
        gl.setAnimationLoop(null);
        gl.renderLists.dispose();
        gl.dispose();
        gl.forceContextLoss();
      }, 0);
    };
  }, [gl]);

  return null;
}
