'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import type { Group } from 'three';
import { MARS_RENDER_EXPOSURE } from '@/lib/marsSurfacePalette';
import { detectQuality, type Quality, getReducedMotion } from '@/lib/performance';
import { useExpedition } from '../expedition/Expedition';
import { useRouteFlight } from '@/components/navigation/RouteFlightContext';
import { HybridFrameGovernor, WebGLRendererLifecycle } from '@/components/performance/HybridFrameGovernor';
import { sampleSurfaceCost, surfaceBudget } from '@/lib/surfaceBudget';
import { AsyncShaderWarmup } from '@/components/performance/AsyncShaderWarmup';
import { useResponsiveDpr } from '@/components/performance/useResponsiveDpr';
import { HeroScene } from './HeroScene';
import { RoverFraming } from './RoverFraming';
import { ScrollDirector } from './ScrollDirector';
import { FreeExploreControls } from './FreeExploreControls';
import type { ModelRigHandle } from './ModelRig';

/**
 * R3F Canvas + scene root.
 *
 * The picker preloads just the selected compressed rover. The surface
 * and flight share this WebGL context for the entire landing and drive.
 *
 * - WebGL2 with ACES Filmic tone mapping
 * - Capability-selected quality with a bounded, stable render DPR
 * - Hybrid rendering: 60 FPS while active, low cadence while idle, paused hidden
 */
export function SceneCanvas({
  progressRef,
  pointerRef,
  reduceMotion,
  dismantleProgressRef,
  dismantleActive,
  suspended = false,
  onReady,
}: {
  progressRef: RefObject<number>;
  pointerRef: RefObject<{ x: number; y: number }>;
  reduceMotion: boolean;
  /** 0..1 progress of the 6-second teardown animation. Null = idle. */
  dismantleProgressRef: RefObject<number>;
  /** 0..1 elapsed time through the full teardown animation. */
  dismantleTimelineRef: RefObject<number>;
  /** True while the teardown scene is mounted (during the 6 s window). */
  dismantleActive: boolean;
  /**
   * Stop rendering while the canvas is fully occluded. The context and every
   * compiled program stay alive, so returning to the mission costs nothing.
   */
  suspended?: boolean;
  onReady?: () => void;
}) {
  const quality = useMemo<Quality>(() => detectQuality(), []);
  const { landing, visible: inFlight } = useRouteFlight();
  const { picker, game, journal } = useExpedition();
  const cameraGroupRef = useRef<Group | null>(null);
  const rigRef = useRef<ModelRigHandle | null>(null);
  const shaderReadyRef = useRef(false);

  const [scale, setScale] = useState(1);
  const active = useRef(false);
  // Cap the actual pixel count even on ultrawide displays. One owner of
  // DPR prevents context updates from bouncing between two buffer sizes.
  const pixels = quality === 'low' ? 1_350_000 : quality === 'medium' ? 2_000_000 : 2_850_000;
  const dpr = useResponsiveDpr(quality, pixels);
  const prefersReduced = reduceMotion || getReducedMotion();

  return (
    <Canvas
      shadows
      dpr={dpr * scale}
      gl={{
        antialias: quality !== 'low' && dpr <= 1.25,
        powerPreference: 'high-performance',
        alpha: false,
        // R3F reapplies these on configure. Leave exposure entirely to the
        // solar clock to prevent brightness resets on scroll or resize.
        toneMapping: THREE.ACESFilmicToneMapping,
        outputColorSpace: THREE.SRGBColorSpace,
      }}
      camera={{ position: [5.45, 1.55, 7.0], fov: 32, near: 0.1, far: 200 }}
      style={{ background: '#080302' }}
      frameloop="demand"
      flat={false}
      onCreated={(state) => {
        const gl = state.gl;
        // Three's production default still synchronously asks WebGL for every
        // program/shader info log on first use. On Chromium this forces the
        // driver to finish the whole scene's parallel shader compilation in a
        // single multi-second task. All custom shaders remain checked in dev;
        // skip only that diagnostic readback in the tested production build.
        if (process.env.NODE_ENV === 'production') gl.debug.checkShaderErrors = false;
        gl.sortObjects = true;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = MARS_RENDER_EXPOSURE;
        gl.setClearColor('#080302', 1);
        // Camera motion does not change a directional light's world-space
        // shadow map. Re-render it only when the sun, terrain, or a shadow-
        // casting model actually moves; the relevant scene components set
        // needsUpdate at those exact moments.
        gl.shadowMap.autoUpdate = false;
        gl.shadowMap.needsUpdate = true;
      }}
    >
      <HybridFrameGovernor
        forceActive={dismantleActive || landing || (game && !picker ? () => game.moving : false)}
        reduceMotion={prefersReduced}
        suspended={suspended || journal}
        activeRef={active}
        idleFps={20}
      />
      <WebGLRendererLifecycle />
      {/* Outside the Suspense boundary on purpose: this is what keeps drawing
          while anything below re-suspends. */}
      <SurfaceDraw
        ready={shaderReadyRef}
        active={active}
        monitor={!landing && !picker && !journal && !suspended && !prefersReduced}
        setScale={setScale}
      />
      <ArrivalFrameReady readyRef={shaderReadyRef} />
      <PerspectiveCamera
        makeDefault
        position={[5.45, 1.55, 7.0]}
        fov={32}
        near={0.1}
        far={200}
        onUpdate={(camera) => camera.layers.enable(1)}
      />

      {/* Live HeroScene is mounted immediately. While its resources parse,
          keep the existing Mars canvas background visible without inserting
          temporary geometry into the final composition. */}
      <Suspense fallback={null}>
        <HeroScene
          ref={rigRef as unknown as RefObject<ModelRigHandle>}
          quality={quality}
          dismantleProgressRef={dismantleProgressRef}

          dismantleActive={dismantleActive}
        />
        <AsyncShaderWarmup readyRef={shaderReadyRef} />
        <ScrollDirector
          progressRef={progressRef}
          pointerRef={pointerRef}
          cameraGroupRef={cameraGroupRef}
          reduceMotion={prefersReduced}
        />
        {!inFlight && <RoverFraming rigRef={rigRef} />}
        {!picker && !game && <FreeExploreControls progressRef={progressRef} />}
        <SceneReadySignal shaderReadyRef={shaderReadyRef} onReady={onReady} />
      </Suspense>

      <object3D ref={cameraGroupRef} />
    </Canvas>
  );
}

/** Report after the destination draw, so an unloaded/clear framebuffer can
 * never be exposed by the orbit-to-terrain handoff. No second render pass. */
function ArrivalFrameReady({ readyRef }: { readyRef: RefObject<boolean> }) {
  const { landing, report } = useRouteFlight();
  const reported = useRef(false);
  useFrame(() => {
    if (!landing) {
      reported.current = false;
      return;
    }
    if (!readyRef.current || reported.current) return;
    reported.current = true;
    report('surface-frame', true);
  }, 2.1);
  return null;
}

function SceneReadySignal({
  shaderReadyRef,
  onReady,
}: {
  shaderReadyRef: RefObject<boolean>;
  onReady?: () => void;
}) {
  const frames = useRef(0);
  const fired = useRef(false);

  useFrame(() => {
    if (fired.current) return;
    if (!shaderReadyRef.current) return;
    frames.current += 1;
    if (frames.current < 3) return;
    fired.current = true;
    onReady?.();
  });

  return null;
}

// Draw exactly once. Only sample active frames, so intentional slow idle
// frames never trigger a downgrade. Keep the meter out of the warm-up path.
function SurfaceDraw({ ready, active, monitor, setScale }: {
  ready: RefObject<boolean>;
  active: RefObject<boolean>;
  monitor: boolean;
  setScale: (value: number) => void;
}) {
  const gl = useThree(state => state.gl);
  const budget = useMemo(() => surfaceBudget(setScale), [setScale]);
  const meter = useRef<ReturnType<typeof sampleSurfaceCost> | null>(null);
  useEffect(() => {
    const canvas = gl.domElement;
    const reset = () => {
      meter.current?.dispose();
      meter.current = null;
    };
    canvas.addEventListener('webglcontextlost', reset);
    return () => {
      canvas.removeEventListener('webglcontextlost', reset);
      reset();
    };
  }, [gl]);
  useFrame(({ scene, camera }, dt) => {
    if (!ready.current) return;
    if (monitor && !document.hidden) {
      meter.current ??= sampleSurfaceCost(gl.getContext() as WebGL2RenderingContext);
      const ms = meter.current.begin(active.current);
      try {
        gl.render(scene, camera);
      } finally {
        meter.current.end();
      }
      budget(dt, active.current, ms);
    } else {
      gl.render(scene, camera);
    }
  }, 2);
  return null;
}
