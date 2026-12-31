'use client';

import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useRouteFlight, useRouteReady } from '@/components/navigation/RouteFlightContext';
import { HybridFrameGovernor, WebGLRendererLifecycle } from '@/components/performance/HybridFrameGovernor';
import { AsyncShaderWarmup, SceneRenderLoop } from '@/components/performance/AsyncShaderWarmup';
import { articulate } from '../vehicle/articulation';
import { loadRover, release } from '../vehicle/rover';
import type { Group } from 'three';

function Model() {
  const [scene, setScene] = useState<Group | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    const request = new AbortController();
    let model: Group | undefined;
    void loadRover('AURION', request.signal)
      .then((root) => {
        if (request.signal.aborted) {
          release(root);
          return;
        }
        articulate(root, 'AURION');
        model = root;
        setScene(root);
      })
      .catch((err) => {
        if (!request.signal.aborted) setError(err);
      });
    return () => {
      request.abort();
      if (model) release(model);
    };
  }, []);
  if (error) throw error;
  if (!scene) return null;

  return <primitive object={scene} scale={2.68} position={[0.19, -1.1, 0]} rotation={[0, 0.12, 0]} />;
}

function StaticPedestal() {
  return (
    <group position={[0, -0.98, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh>
        <ringGeometry args={[2.28, 2.31, 64]} />
        <meshBasicMaterial color="#ff5a1f" transparent opacity={0.34} />
      </mesh>
      <mesh>
        <ringGeometry args={[1.68, 1.7, 48]} />
        <meshBasicMaterial color="#d8ff4f" transparent opacity={0.26} />
      </mesh>
      <mesh position={[0, 0, -0.02]}>
        <circleGeometry args={[2.28, 48]} />
        <meshBasicMaterial color="#0e0906" transparent opacity={0.5} />
      </mesh>
    </group>
  );
}

export function JoinModelViewer() {
  const { covered } = useRouteFlight();
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState(true);
  const shaderReady = useRef(false);
  useRouteReady('model', ready);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
      },
      { threshold: 0.05 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const suspended = (covered && ready) || !inView;

  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height: '100%', position: 'absolute', inset: 0, zIndex: 2 }}
    >
      <ModelBoundary onFailure={() => setReady(true)}>
        <Canvas
          frameloop="demand"
          dpr={[1, 1.5]}
          gl={{ powerPreference: 'high-performance', antialias: true }}
          camera={{ position: [4.5, 2.05, 4.5], fov: 40 }}
          fallback={<span>3D rover unavailable.</span>}
        >
          <HybridFrameGovernor suspended={suspended} />
          <WebGLRendererLifecycle />
          <SceneRenderLoop readyRef={shaderReady} />

          {/* Lightweight native lighting — zero external HDRI network fetch */}
          <hemisphereLight args={['#fff0e0', '#180d07', 1.76]} />
          <directionalLight position={[8, 11, 6]} intensity={3.05} color="#fff2e6" />
          <directionalLight position={[-7, 4, -6]} intensity={1.8} color="#ff9158" />
          <directionalLight position={[0, 5, -7]} intensity={0.55} color="#d8ff4f" />

          <Suspense fallback={null}>
            <StaticPedestal />
            <Model />
            <AsyncShaderWarmup readyRef={shaderReady} onReady={() => setReady(true)} />
          </Suspense>

          <OrbitControls
            enableZoom={false}
            enablePan={false}
            autoRotate={inView}
            autoRotateSpeed={0.55}
            maxPolarAngle={Math.PI / 2.08}
            minPolarAngle={Math.PI / 3.3}
          />
        </Canvas>
      </ModelBoundary>
    </div>
  );
}

class ModelBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFailure();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
