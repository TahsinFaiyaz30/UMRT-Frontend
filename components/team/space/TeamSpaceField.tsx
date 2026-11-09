'use client';

import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { HybridFrameGovernor, WebGLRendererLifecycle } from '@/components/performance/HybridFrameGovernor';
import { useRouteFlight, useRouteReady } from '@/components/navigation/RouteFlightContext';
import { SpaceFlightRig } from './SpaceFlightRig';
import { RealisticStarfield } from './RealisticStarfield';
import { CelestialVoyage } from './CelestialVoyage';
import { SpacePostProcessing } from './SpacePostProcessing';
import { TransitDebris } from './TransitDebris';
import { TeamTransitCraft } from './TeamTransitCraft';

class SpaceBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function SpaceFirstFrame({ onReady }: { onReady: (ready: boolean) => void }) {
  const rendered = useRef(false);
  useEffect(() => {
    rendered.current = false;
    onReady(false);
    return () => onReady(false);
  }, [onReady]);
  // SpacePostProcessing owns the actual render at priority 1.
  useFrame(({ gl }) => {
    if (rendered.current || gl.getContext().isContextLost() || gl.info.render.frame === 0) return;
    rendered.current = true;
    onReady(true);
  }, 2);
  return null;
}

function SpaceScene({ reduced, suspended, onOpeningReady, onCanvasReady }: {
  reduced: boolean;
  suspended: boolean;
  onOpeningReady: (ready: boolean) => void;
  onCanvasReady: (ready: boolean) => void;
}) {
  const gl = useThree((state) => state.gl);
  const [lostContext, setLostContext] = useState(false);
  useEffect(() => {
    const canvas = gl.domElement;
    // Unmount owned GPU resources while the context is lost. Recreating the
    // whole Canvas after restoration would dispose old framebuffers against
    // the restored context; rebuilding just this subtree avoids stale handles.
    const lost = (event: Event) => {
      event.preventDefault();
      setLostContext(true);
      window.dispatchEvent(new Event('team-space-reset'));
    };
    const restored = () => {
      setLostContext(false);
      window.dispatchEvent(new Event('team-space-reset'));
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
    return () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
    };
  }, [gl]);
  if (lostContext) return null;
  return (
    <>
      <HybridFrameGovernor forceActive={!reduced} reduceMotion={reduced} suspended={suspended} />
      <SpaceFlightRig />
      <TeamTransitCraft />
      <RealisticStarfield />
      <CelestialVoyage onOpeningReady={onOpeningReady} />
      <TransitDebris />
      <SpacePostProcessing suspended={suspended} />
      <SpaceFirstFrame onReady={onCanvasReady} />
    </>
  );
}

/** One visual specification on every device; only work scheduling is adaptive. */
export function TeamSpaceField() {
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [openingReady, setOpeningReady] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const { covered, ready: routeReady, visible, finish } = useRouteFlight();
  const fail = useCallback(() => setFailed(true), []);
  useRouteReady('space', openingReady || failed);
  useRouteReady('canvas', canvasReady);
  useEffect(() => {
    if (failed && routeReady && visible) finish();
  }, [failed, routeReady, visible, finish]);
  useEffect(() => {
    // A future page-loading animation can wait for this event or data attribute.
    window.dispatchEvent(new CustomEvent('team-space-ready', { detail: { ready: openingReady } }));
  }, [openingReady]);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    setReady(true);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  if (!ready) return null;

  return (
    <div className="team-space" aria-hidden="true" data-space-ready={openingReady} data-canvas-ready={canvasReady}>
      <SpaceBoundary onFailure={fail}>
        <Canvas
          dpr={[1, 2]}
          gl={{
            antialias: true, alpha: false, powerPreference: 'high-performance',
            depth: true, stencil: false, toneMapping: THREE.NoToneMapping,
            outputColorSpace: THREE.SRGBColorSpace,
          }}
          camera={{ position: [0, 0, 0], fov: 45, near: 0.5, far: 42000 }}
          frameloop="demand"
          fallback={<span>3D space is unavailable in this browser.</span>}
          onCreated={({ gl }) => {
            gl.setClearColor('#000104', 1);
            gl.toneMappingExposure = 1;
          }}
        >
          <WebGLRendererLifecycle />
          <SpaceScene reduced={reduced} suspended={covered && openingReady} onOpeningReady={setOpeningReady} onCanvasReady={setCanvasReady} />
        </Canvas>
      </SpaceBoundary>
    </div>
  );
}
