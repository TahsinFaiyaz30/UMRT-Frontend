'use client';

import { Component, type ReactNode, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { HybridFrameGovernor, WebGLRendererLifecycle } from '@/components/performance/HybridFrameGovernor';
import type { FlightDestination } from '@/lib/routeFlight';
import { FlightScene } from './FlightScene';
import { MARS_RENDER_EXPOSURE } from '@/lib/marsSurfacePalette';

type Props = { destination: FlightDestination; ready: boolean; reducedMotion: boolean; onComplete: () => void; onStage: (stage: string) => void; onFailure: () => void; onSurface: () => void };
function ContextMonitor({ notify }: { notify: () => void }) {
  const gl = useThree(state => state.gl);
  useEffect(() => {
    const lost = (event: Event) => { event.preventDefault(); notify(); };
    gl.domElement.addEventListener('webglcontextlost', lost);
    return () => gl.domElement.removeEventListener('webglcontextlost', lost);
  }, [gl, notify]);
  return null;
}
class FlightBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}
export default function FlightCanvas(props: Props) {
  return <FlightBoundary onFailure={props.onFailure}>
    <Canvas dpr={[1, 2]} frameloop="demand" camera={{ position: [0, 2, 14], fov: 43, near: 0.05, far: 100000 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance', toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace }}
      fallback={<span>3D flight is unavailable in this browser.</span>} onCreated={({ gl }) => { gl.setClearColor('#000104'); gl.toneMappingExposure = props.destination === 'mars' ? MARS_RENDER_EXPOSURE : 1; }}>
      <HybridFrameGovernor forceActive reduceMotion={props.reducedMotion} />
      <WebGLRendererLifecycle />
      <ContextMonitor notify={props.onFailure} />
      <FlightScene {...props} />
    </Canvas>
  </FlightBoundary>;
}
