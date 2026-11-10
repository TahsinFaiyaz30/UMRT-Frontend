'use client';

import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { useRouteFlight, useRouteReady } from '@/components/navigation/RouteFlightContext';
import { HybridFrameGovernor, WebGLRendererLifecycle } from '@/components/performance/HybridFrameGovernor';
import { AsyncShaderWarmup, SceneRenderLoop } from '@/components/performance/AsyncShaderWarmup';
import { useOwnedModel } from '@/components/performance/useOwnedModel';

function Model() {
  const { scene } = useGLTF('/models/curiosity_v4_semantic_external.glb');
  useOwnedModel(scene, '/models/curiosity_v4_semantic_external.glb');

  return (
    <primitive
      object={scene}
      scale={2.05}
      position={[0, -0.92, 0]}
      rotation={[0, Math.PI / 4, 0]}
    />
  );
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
      { threshold: 0.05 }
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
          <hemisphereLight args={['#fff0e0', '#180d07', 0.95]} />
          <directionalLight position={[8, 11, 6]} intensity={1.65} color="#fff2e6" />
          <directionalLight position={[-7, 4, -6]} intensity={0.9} color="#ff5a1f" />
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
