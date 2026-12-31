'use client';
import { SoundSwitch } from '../sound/Soundscape';

import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flightReady, routeFlight } from '@/lib/routeFlight';
import { RouteFlightContext } from './RouteFlightContext';
import { MARS_REVEAL_MS } from './flight/arrivalTiming';
import './routeFlight.css';
import type { Mesh } from 'three';

const FlightCanvas = dynamic(() => import('./FlightCanvas'), { ssr: false });
const stageLabels: Record<string, string> = {
  cruise: 'Coasting through space', approach: 'Destination in sight', descent: 'Powered descent',
  touchdown: 'Touchdown confirmed', deploying: 'Deploying solar arrays', ramp: 'Lowering rover ramp', arrived: 'Arrival complete',
  handoff: 'Welcome to Mars',
  entry: 'Atmospheric entry', parachute: 'Parachute descent', shield: 'Heat shield separation', powered: 'Powered descent',
};

function shouldSkipLoader(path: string): boolean {
  return (
    path.startsWith('/projects') ||
    path.startsWith('/learning') ||
    path.startsWith('/submissions') ||
    path.startsWith('/sponsors')
  );
}

function FlightSession({ path, children }: { path: string; children: ReactNode }) {
  const skip = shouldSkipLoader(path);
  const route = useMemo(() => routeFlight(path), [path]);
  const [reports, setReports] = useState<Record<string, boolean>>({});
  const [documentReady, setDocumentReady] = useState(skip);
  const [visible, setVisible] = useState(!skip);
  const [exiting, setExiting] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const [stage, setStage] = useState('cruise');
  const [landing, setLanding] = useState(false);
  const [manualCover, setManualCover] = useState(false);
  const [orbitVisible, setOrbitVisible] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const content = useRef<HTMLDivElement>(null);
  const surfaceMesh = useRef<Mesh | null>(null);
  const ready = flightReady(route.parts, reports, documentReady);
  const surfaceReady = reports['surface-frame'] === true;
  const nativeSpace = route.destination === 'solar';
  const report = useCallback((part: string, value: boolean) => {
    setReports((old) => old[part] === value ? old : { ...old, [part]: value });
  }, []);
  const finish = useCallback(() => setExiting(true), []);
  const fail = useCallback(() => setFailed(true), []);
  const surface = useCallback(() => {
    // A deep link retains its requested scroll/camera destination.
    if (window.location.hash) { finish(); return; }
    setLanding(true); setStage('descent');
  }, [finish]);

  useEffect(() => {
    if (skip) return undefined;
    let cancelled = false;
    let frame = 0;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener('change', update);
    // The route reports readiness separately; font completion is not a proxy
    // for texture decoding, shader compilation, or database responses.
    document.fonts.ready.then(() => {
      if (!cancelled) frame = requestAnimationFrame(() => setDocumentReady(true));
    });
    const slowTimer = setTimeout(() => setSlow(true), 30_000);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      clearTimeout(slowTimer);
      media.removeEventListener('change', update);
    };
  }, [skip]);

  useLayoutEffect(() => {
    if (!visible) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    document.documentElement.dataset.flightLoading = 'true';
    return () => {
      document.body.style.overflow = previousOverflow;
      delete document.documentElement.dataset.flightLoading;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [visible]);

  useEffect(() => {
    if (!exiting) return;
    timer.current = setTimeout(() => setVisible(false), reduced ? 120 : route.destination === 'mars' ? MARS_REVEAL_MS : 650);
    return () => clearTimeout(timer.current);
  }, [exiting, reduced, route.destination]);

  useEffect(() => {
    if (failed && ready) finish();
  }, [failed, ready, finish]);

  useEffect(() => {
    if (!manualCover) return;
    // The landing scene is already visible behind the overlay. Cover it
    // before releasing its camera, including an exit during powered descent.
    const cover = setTimeout(finish, reduced ? 0 : 400);
    return () => clearTimeout(cover);
  }, [manualCover, reduced, finish]);

  useEffect(() => {
    if (!landing || !surfaceReady) return;
    const handoff = setTimeout(() => setOrbitVisible(false), 350);
    return () => clearTimeout(handoff);
  }, [landing, surfaceReady]);

  const value = useMemo(() => ({ visible, ready, reduced, surface: surfaceMesh, destination: route.destination, covered: visible && !exiting && !landing && !nativeSpace, landing: landing && visible && !exiting, report, setStage, finish }), [visible, ready, reduced, route.destination, exiting, landing, nativeSpace, report, finish]);
  return (
    <RouteFlightContext.Provider value={value}>
      <div ref={content} className="route-content" data-flight-active={visible} data-flight-reveal={exiting || !visible} data-flight-destination={route.destination} inert={visible || undefined} aria-busy={visible || undefined}>
        {children}
      </div>
      {visible && (
        <div className="route-flight" data-destination={route.destination} data-stage={manualCover ? 'handoff' : stage} data-ready={ready} data-canvas-ready={reports.canvas === true} data-exiting={exiting} data-landing={landing} data-surface-ready={surfaceReady}>
          <div className="flight-first-light" aria-hidden="true" />
          {!nativeSpace && !failed && orbitVisible && <div className="route-flight-viewport"><FlightCanvas destination={route.destination} ready={ready} reducedMotion={reduced} onComplete={finish} onStage={setStage} onFailure={fail} onSurface={surface} /></div>}
          <div className="route-flight-shade" aria-hidden="true" />
          <div className="route-flight-handoff" aria-hidden="true" />
          <SoundSwitch flight />
          <div className="route-flight-top" aria-hidden="true"><span>UMRT / TRANSIT</span><span>{route.label}</span></div>
          <div className="route-flight-status" role="status" aria-live="polite" aria-atomic="true">
            <span>{failed ? 'Flight visual unavailable' : stageLabels[stage] ?? stageLabels.cruise}</span>
            <p>{!ready ? (slow ? 'The destination is taking longer to prepare.' : 'Preparing your destination') : route.destination === 'mars' ? 'Autonomous landing sequence' : 'Final approach'}</p>
          </div>
          {((ready && !nativeSpace) || slow || failed) && <button className="route-flight-enter" type="button" onClick={() => landing ? setManualCover(true) : finish()}>Continue to page <span aria-hidden="true">↗</span></button>}
          <span className="route-flight-caption">{nativeSpace ? 'Solar System · distances compressed' : 'NASA-referenced flight · simulated dynamics · time compressed'}</span>
        </div>
      )}
    </RouteFlightContext.Provider>
  );
}

/** A keyed session owns all readiness, timers and scene assets for ONE visit. */
export function RouteFlight({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return <FlightSession key={pathname} path={pathname ?? '/'}>{children}</FlightSession>;
}
