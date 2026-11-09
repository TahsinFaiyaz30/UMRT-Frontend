'use client';

import { Component, Suspense, useRef, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useGLTF, Environment, Float } from '@react-three/drei';
import { useRouteFlight, useRouteReady } from '@/components/navigation/RouteFlightContext';
import { HybridFrameGovernor, WebGLRendererLifecycle } from '@/components/performance/HybridFrameGovernor';
import { AsyncShaderWarmup, SceneRenderLoop } from '@/components/performance/AsyncShaderWarmup';
import { useOwnedModel } from '@/components/performance/useOwnedModel';

function Model() {
  // Load the Curiosity Rover GLB file from public/models
  const { scene } = useGLTF('/models/curiosity_v4_semantic_external.glb');
  useOwnedModel(scene, '/models/curiosity_v4_semantic_external.glb');
  
  return (
    <Float speed={1.5} rotationIntensity={0.2} floatIntensity={0.5}>
      <primitive object={scene} scale={2} position={[0, -1, 0]} rotation={[0, Math.PI / 4, 0]} />
    </Float>
  );
}

export function JoinModelViewer() {
  const { covered } = useRouteFlight();
  const [ready, setReady] = useState(false);
  const shaderReady = useRef(false);
  useRouteReady('model', ready);
  return (
    <div style={{ width: '100%', height: '100%', position: 'absolute', inset: 0, zIndex: 5 }}>
      <ModelBoundary onFailure={() => setReady(true)}>
      <Canvas frameloop="demand" camera={{ position: [5, 2, 5], fov: 45 }} fallback={<span>3D rover unavailable.</span>}>
        <HybridFrameGovernor forceActive suspended={covered && ready} />
        <WebGLRendererLifecycle />
        <SceneRenderLoop readyRef={shaderReady} />
        <ambientLight intensity={0.5} />
        <directionalLight position={[10, 10, 5]} intensity={1} />
        <Suspense fallback={null}>
          <Environment preset="city" />
          <Model />
          <AsyncShaderWarmup readyRef={shaderReady} onReady={() => setReady(true)} />
        </Suspense>

        <OrbitControls 
          enableZoom={true} 
          enablePan={false}
          autoRotate={true}
          autoRotateSpeed={1}
          maxPolarAngle={Math.PI / 2}
          minPolarAngle={Math.PI / 3}
        />
      </Canvas>
      </ModelBoundary>
    </div>
  );
}

class ModelBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}
