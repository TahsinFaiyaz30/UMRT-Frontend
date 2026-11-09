'use client';

import { Suspense, useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { PerspectiveCamera, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { Group } from 'three';
import { MARS_RENDER_EXPOSURE } from '@/lib/marsSurfacePalette';
import { detectQuality, type Quality, getReducedMotion } from '@/lib/performance';
import { modelConfig } from '@/lib/modelConfig';
import { useOwnedModel } from '@/components/performance/useOwnedModel';
import { useRouteFlight } from '@/components/navigation/RouteFlightContext';
import {
  HybridFrameGovernor,
  WebGLRendererLifecycle,
} from '@/components/performance/HybridFrameGovernor';
import { AsyncShaderWarmup, SceneRenderLoop } from '@/components/performance/AsyncShaderWarmup';
import { useResponsiveDpr } from '@/components/performance/useResponsiveDpr';
import { HeroScene } from './HeroScene';
import { ScrollDirector } from './ScrollDirector';
import { FreeExploreControls } from './FreeExploreControls';
import type { ModelRigHandle } from './ModelRig';

/**
 * R3F Canvas + scene root.
 *
 * No component-quality staging. The Canvas paints the live Mars background colour
 * (set both via `style.background` and `gl.setClearColor`) on the very
 * first frame. Inside the Canvas we render `HeroScene` immediately —
 * it owns the GLB load via `useGLTF` (with `useGLTF.preload()` at
 * module scope on ModelRig) so the network fetch starts during JS
 * parse, not after any "ready" signal. While GLB parses, the R3F
 * `<Suspense>` leaves the existing Mars canvas background visible. Once
 * resources resolve, the complete scene is shader-warmed
 * behind the existing loader before its first full draw, so there is no
 * reduced-detail intermediate frame or shader-compile freeze.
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
  dismantleTimelineRef,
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
  const { landing } = useRouteFlight();
  const cameraGroupRef = useRef<Group | null>(null);
  const rigRef = useRef<ModelRigHandle | null>(null);
  const shaderReadyRef = useRef(false);

  const dprMax = useResponsiveDpr(quality);
  const prefersReduced = reduceMotion || getReducedMotion();

  return (
    <Canvas
      shadows
      dpr={[Math.min(1, dprMax), dprMax]}
      gl={{
        antialias: dprMax <= 1.25,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.1,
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
        forceActive={dismantleActive || landing}
        reduceMotion={prefersReduced}
        suspended={suspended}
      />
      <WebGLRendererLifecycle />
      {/* Outside the Suspense boundary on purpose: this is what keeps drawing
          while anything below re-suspends. */}
      <SceneRenderLoop readyRef={shaderReadyRef} />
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
        <ModelResourceLifecycle />
        <HeroScene
          ref={rigRef as unknown as RefObject<ModelRigHandle>}
          quality={quality}
          dismantleProgressRef={dismantleProgressRef}
          dismantleTimelineRef={dismantleTimelineRef}
          dismantleActive={dismantleActive}
        />
        <AsyncShaderWarmup readyRef={shaderReadyRef} />
        <ScrollDirector
          progressRef={progressRef}
          pointerRef={pointerRef}
          rigRef={rigRef}
          cameraGroupRef={cameraGroupRef}
          reduceMotion={prefersReduced}
        />
        <FreeExploreControls progressRef={progressRef} />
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
    if (!landing) { reported.current = false; return; }
    if (!readyRef.current || reported.current) return;
    reported.current = true;
    report('surface-frame', true);
  }, 2.1);
  return null;
}

/** Keep the shared GLTF alive for scene swaps, then release its cache on route exit. */
function ModelResourceLifecycle() {
  const gltf = useGLTF(modelConfig.mainPath);
  useOwnedModel(gltf.scene, modelConfig.mainPath);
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
