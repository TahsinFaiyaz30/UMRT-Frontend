'use client';

import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Quality } from '@/lib/performance';
import { writeMarsHazeColor } from './marsLighting';

const VERTEX = `
  varying vec3 vDirection;
  void main() {
    vDirection = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

function fragmentShader(quality: Quality) {
  return `
    uniform float uTime;
    uniform vec3 uHorizonColor;
    uniform vec3 uSunDirection;
    uniform vec3 uSunColor;
    uniform float uSunStrength;
    uniform float uSunGlow;
    varying vec3 vDirection;
    #include <common>
    #include <dithering_pars_fragment>

    float hash3(vec3 p) {
      return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
    }
    float noise3(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      vec3 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), u.x),
            mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), u.x), u.y),
        mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), u.x),
            mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), u.x), u.y), u.z);
    }
    float fbm(vec3 p) {
      float value = 0.0, amplitude = 0.57, total = 0.0;
      for (int i = 0; i < ${quality === 'low' ? 2 : 3}; i++) {
        value += noise3(p) * amplitude;
        total += amplitude;
        p = p * 2.03 + vec3(7.1, 3.7, 5.9);
        amplitude *= 0.5;
      }
      return value / total;
    }
    void main() {
      vec3 direction = normalize(vDirection);
      float height = max(direction.y, 0.0);
      float elevation = pow(smoothstep(0.0, 0.82, height), 0.65);
      vec3 color = uHorizonColor * mix(1.0, 0.54, elevation);

      // Two slowly advected layers create broad dust banks and finer wisps.
      // They share the regolith's solar response, including the night cycle.
      vec3 drift = vec3(uTime * 0.014, 0.0, uTime * 0.006);
      float broad = fbm(direction * vec3(4.0, 10.0, 4.0) + drift);
      float wisps = fbm(direction * vec3(9.0, 23.0, 9.0) - drift * 0.7);
      float cloud = smoothstep(0.35, 0.74, broad * 0.8 + wisps * 0.2);
      float bank = smoothstep(0.005, 0.065, height)
        * (1.0 - smoothstep(0.15, 0.42, height));
      color *= 1.0 + (cloud - 0.5) * 0.24 * bank;

      float towardSun = max(dot(direction, normalize(uSunDirection)), 0.0);
      color += uSunColor * pow(towardSun, 48.0)
        * 0.012 * uSunGlow * uSunStrength;
      gl_FragColor = vec4(color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <dithering_fragment>
    }
  `;
}

/** Mounted only for the final landing. Own fog/background objects prevent the
 * film from changing the existing homepage's atmosphere or solar settings. */
export function LandingAtmosphere({
  quality, sunDirectionRef, sunDaylightRef, sunColor, sunGlow, sunStrength, dustReflectance,
}: {
  quality: Quality;
  sunDirectionRef: RefObject<readonly [number, number, number]>;
  sunDaylightRef: RefObject<number>;
  sunColor: string;
  sunGlow: number;
  sunStrength: number;
  dustReflectance: THREE.Color;
}) {
  const { scene } = useThree();
  const meshRef = useRef<THREE.Mesh>(null);
  const atmosphere = useMemo(() => ({
    background: new THREE.Color(),
    fog: new THREE.Fog(0, 18, 58),
    spectrum: new THREE.Color(),
  }), []);
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uHorizonColor: { value: atmosphere.background },
    uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color() },
    uSunStrength: { value: 1 },
    uSunGlow: { value: 1 },
  }), [atmosphere]);
  const shader = useMemo(() => fragmentShader(quality), [quality]);

  useLayoutEffect(() => {
    const background = scene.background;
    const fog = scene.fog;
    scene.background = atmosphere.background;
    scene.fog = atmosphere.fog;
    return () => {
      if (scene.background === atmosphere.background) scene.background = background;
      if (scene.fog === atmosphere.fog) scene.fog = fog;
    };
  }, [scene, atmosphere]);

  useFrame((state) => {
    meshRef.current?.position.copy(state.camera.position);
    const strength = THREE.MathUtils.clamp(sunStrength * sunDaylightRef.current, 0, 2.5);
    const spectrum = atmosphere.spectrum.set(sunColor);
    const horizon = writeMarsHazeColor(atmosphere.background, dustReflectance, spectrum, sunStrength, sunDaylightRef.current);
    atmosphere.fog.color.copy(horizon);
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uSunDirection.value.set(...sunDirectionRef.current).normalize();
    uniforms.uSunColor.value.set(sunColor);
    uniforms.uSunStrength.value = strength;
    uniforms.uSunGlow.value = sunGlow;
  });

  return (
    <mesh ref={meshRef} renderOrder={-10} frustumCulled={false}>
      <icosahedronGeometry args={[100, quality === 'low' ? 3 : 4]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={VERTEX}
        fragmentShader={shader}
        side={THREE.BackSide}
        transparent
        depthWrite={false}
        depthTest
        fog={false}
        toneMapped={false}
        dithering
      />
    </mesh>
  );
}
