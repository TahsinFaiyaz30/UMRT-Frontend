'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * useMegaMenu — engineered hover state for the Unity-style mega-menu.
 *
 *   INTENT  DELAY (open)  : wait `openDelayMs` after pointerenter when
 *                            cold so brushing past the navbar doesn't
 *                            pop a panel open by accident.
 *   INSTANT SWITCH        : once any mega-menu is open, moving across
 *                            triggers switches the active menu immediately
 *                            (0ms) just like unity.com.
 *   EXIT  GRACE  (close)  : wait `closeDelayMs` after pointerleave
 *                            before closing so diagonal cursor travel
 *                            into the dropdown panel stays smooth.
 */
export function useMegaMenu({
  openDelayMs = 90,
  closeDelayMs = 220,
}: { openDelayMs?: number; closeDelayMs?: number } = {}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const [mounted, setMounted] = useState(false);

  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const updateActiveId = useCallback((nextId: string | null) => {
    activeIdRef.current = nextId;
    setActiveId(nextId);
  }, []);

  const setOpen = useCallback(
    (id: string | null) => {
      clearTimers();
      if (id) {
        if (activeIdRef.current !== null) {
          updateActiveId(id);
          return;
        }
        openTimer.current = setTimeout(() => {
          openTimer.current = null;
          updateActiveId(id);
        }, openDelayMs);
      } else {
        closeTimer.current = setTimeout(() => {
          closeTimer.current = null;
          updateActiveId(null);
        }, closeDelayMs);
      }
    },
    [clearTimers, openDelayMs, closeDelayMs, updateActiveId],
  );

  const cancel = useCallback(() => {
    clearTimers();
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      updateActiveId(null);
    }, closeDelayMs);
  }, [clearTimers, closeDelayMs, updateActiveId]);

  useEffect(() => {
    if (activeId) {
      const raf = requestAnimationFrame(() => setMounted(true));
      return () => cancelAnimationFrame(raf);
    }
    setMounted(false);
    return undefined;
  }, [activeId]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    if (!activeId) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearTimers();
        updateActiveId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeId, clearTimers, updateActiveId]);

  const onCloseNow = useCallback(() => {
    clearTimers();
    updateActiveId(null);
  }, [clearTimers, updateActiveId]);

  const onToggle = useCallback(
    (id: string) => {
      clearTimers();
      if (activeIdRef.current === id) {
        updateActiveId(null);
      } else {
        updateActiveId(id);
      }
    },
    [clearTimers, updateActiveId],
  );

  return {
    activeId,
    mounted,
    isOpen: (id: string) => activeId === id,
    onTriggerEnter: (id: string) => setOpen(id),
    onTriggerLeave: () => cancel(),
    onPanelEnter: (id: string) => setOpen(id),
    onPanelLeave: () => cancel(),
    onToggle,
    onCloseNow,
  };
}
