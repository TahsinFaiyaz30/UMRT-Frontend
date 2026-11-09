'use client';

import { createContext, useContext, useEffect } from 'react';
import type { FlightDestination } from '@/lib/routeFlight';
import type { Mesh } from 'three';

export const RouteFlightContext = createContext({
  visible: false,
  covered: false,
  landing: false,
  ready: false,
  reduced: false,
  destination: 'generic' as FlightDestination,
  surface: { current: null as Mesh | null },
  setStage: (_stage: string) => {},
  finish: () => {},
  report: (_part: string, _ready: boolean) => {},
});

/** Report this route's real data / GPU readiness, including an error fallback. */
export function useRouteReady(part: string, ready: boolean) {
  const { report } = useContext(RouteFlightContext);
  useEffect(() => {
    report(part, ready);
    return () => report(part, false);
  }, [part, ready, report]);
}

export function useRouteFlight() { return useContext(RouteFlightContext); }
