'use client';

import { forwardRef, use, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import type { Quality } from '@/lib/performance';
import { particleCountFor } from '@/lib/performance';
import { ModelRig, type ModelRigHandle } from './ModelRig';
import { partitionSurface } from '@/lib/terrainPatches';
import {prepareTerrain} from '@/lib/prepareTerrain';
import type {GridBuffers} from '@/lib/terrainBuffers';
import { useExpedition } from '../expedition/Expedition';
import { SoilInteraction } from './SoilInteraction';
import { CelestialBackdrop } from './CelestialBackdrop';
import {
  solarDaylightFactorFromPosition,
  solarLightingFromSettings,
  useSolarCalibrationSettings,
  writeAutomaticMarsSunPosition,
  type SolarLightingValues,
} from '@/lib/solarCalibration';
import { disposeTexture } from '@/lib/threeDisposal';
import { MarsArrival } from '@/components/navigation/MarsArrival';
import { useRouteFlight } from '@/components/navigation/RouteFlightContext';
import { LandingAtmosphere } from '@/components/navigation/flight/landingAtmosphere';
import { MARS_RENDER_EXPOSURE, TERRAIN_LOW_COLOR, TERRAIN_HIGH_COLOR, SUSPENDED_DUST_REFLECTANCE } from '@/lib/marsSurfacePalette';

// An equirectangular sky and soil reflection for metal and glass. The
// solar disc is handled by the shadow-casting sun. No studio lights.
function skyReflection(spectrum: string) {
  const width = 128, height = 64;
  const pixels = new Uint8Array(width * height * 4);
  const sun = new THREE.Color(spectrum);
  const dust = SUSPENDED_DUST_REFLECTANCE;
  const sky = sun.clone().lerp(dust, 0.27);
  const soil = sun.clone().multiply(dust).multiplyScalar(0.46);
  const skyBand = new THREE.Color();
  for (let y = 0; y < height; y++) {
    const up = Math.sin(Math.PI * ((y + 0.5) / height - 0.5));
    const path = Math.exp(-Math.abs(up) * 4);
    skyBand.copy(soil).lerp(sky, THREE.MathUtils.smoothstep(up,-0.05,0.12));
    skyBand.multiplyScalar(up > 0 ? 0.55 + path * 0.32 : 0.78 + path * 0.22);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      pixels[i] = Math.round(skyBand.r * 255);
      pixels[i+1] = Math.round(skyBand.g * 255);
      pixels[i+2] = Math.round(skyBand.b * 255);
      pixels[i+3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels,width,height);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.colorSpace = THREE.LinearSRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

const GROUND_TEXTURES: string[] = [
  '/textures/mars-ground/albedo.jpg',
  '/textures/mars-ground/normal.png',
];

const TERRAIN_SEGMENTS: Record<Quality, number> = {
  low: 400,
  medium: 560,
  high: 704,
};

// The visible/deformable terrain needs its dense grid for close interaction,
// but a directional shadow only resolves world-scale silhouettes. Reusing the
// million-triangle interaction mesh as a shadow caster caused a large GPU
// spike on every sun, rover, teardown, or soil update.
const TERRAIN_SHADOW_SEGMENTS: Record<Quality, number> = {
  low: 64,
  medium: 96,
  high: 128,
};

type TerrainData={heights:Float32Array;buffers:GridBuffers};
type TerrainHeightResource = {
  consumers: number;
  promise: Promise<TerrainData>;
  retirementTimer: number | null;
};

const terrainHeightResources = new Map<Quality, TerrainHeightResource>();
const serverTerrainHeightResource: TerrainHeightResource = {
  consumers: 0,
  promise: new Promise<TerrainData>(() => {}),
  retirementTimer: null,
};

function retireTerrainHeightResource(
  quality: Quality,
  resource: TerrainHeightResource,
  delay: number,
) {
  if (resource.retirementTimer !== null) window.clearTimeout(resource.retirementTimer);
  resource.retirementTimer = window.setTimeout(() => {
    resource.retirementTimer = null;
    if (resource.consumers === 0 && terrainHeightResources.get(quality) === resource) {
      terrainHeightResources.delete(quality);
    }
  }, delay);
}

function getTerrainHeightResource(quality: Quality) {
  if (typeof window === 'undefined') return serverTerrainHeightResource;
  const cached = terrainHeightResources.get(quality);
  if (cached) return cached;

  const segments = TERRAIN_SEGMENTS[quality];
  const expectedSamples = (segments + 1) ** 2;
  const resource: TerrainHeightResource = {
    consumers: 0,
    retirementTimer: null,
    promise: serverTerrainHeightResource.promise,
  };
  resource.promise = fetch(`/terrain/mars-heights-${quality}.f32`, { cache: 'force-cache' })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`Unable to load ${quality} terrain heights (${response.status})`);
      }
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength !== expectedSamples * Float32Array.BYTES_PER_ELEMENT) {
        throw new Error(`Invalid ${quality} terrain height data (${buffer.byteLength} bytes)`);
      }
      const heights = new Float32Array(buffer);
      const buffers=await prepareTerrain({heights,segments,size:112,
        low:new THREE.Color(TERRAIN_LOW_COLOR).toArray(),
        high:new THREE.Color(TERRAIN_HIGH_COLOR).toArray()
      });
      // A render abandoned while suspended has no effect cleanup. Bound that
      // edge case so a route change during cold load cannot retain this array.
      retireTerrainHeightResource(quality, resource, 10_000);
      return {heights,buffers};
    })
    .catch((error) => {
      if (terrainHeightResources.get(quality) === resource) {
        terrainHeightResources.delete(quality);
      }
      throw error;
    });
  terrainHeightResources.set(quality, resource);
  return resource;
}

function useTerrainHeights(quality: Quality) {
  const resource = getTerrainHeightResource(quality);
  const heights = use(resource.promise);

  useEffect(() => {
    if (resource.retirementTimer !== null) {
      window.clearTimeout(resource.retirementTimer);
      resource.retirementTimer = null;
    }
    resource.consumers += 1;
    return () => {
      resource.consumers = Math.max(0, resource.consumers - 1);
      if (resource.consumers === 0) retireTerrainHeightResource(quality, resource, 0);
    };
  }, [quality, resource]);

  return heights;
}

const GROUND_NORMAL_SCALE = new THREE.Vector2(1.08, 1.08);

export const HeroScene = forwardRef<
  ModelRigHandle,
  {
    quality: Quality;
    dismantleProgressRef?: RefObject<number>;
    dismantleTimelineRef?: RefObject<number>;
    dismantleActive?: boolean;
  }
>(function HeroScene(
  { quality, dismantleProgressRef, dismantleActive },
  ref,
) {
  // Begin the height-data request alongside the already-preloaded rover GLB.
  // CinematicGround consumes the same resource below once its textures resolve.
  getTerrainHeightResource(quality);
  const { gl, scene } = useThree();
  const { landing } = useRouteFlight();
  const groundRef = useRef<THREE.Mesh>(null);
  const solarSettings = useSolarCalibrationSettings();
  const solar = useMemo(() => solarLightingFromSettings(solarSettings), [solarSettings]);
  const liveSunPositionRef = useRef<[number, number, number]>([...solar.position]);
  const liveSunDaylightRef = useRef(1);
  const sunlightRef = useRef(solarSettings.intensity);
  const liveSunRevisionRef = useRef(0);
  const autoSunScratchRef = useRef({
    azimuth: solarSettings.azimuth,
    elevation: solarSettings.elevation,
    localSolarTimeHours: 0,
  });
  const [spectrum, setSpectrum] = useState(solar.color);
  const { game, picker } = useExpedition();

  useEffect(() => () => {
    scene.environmentIntensity = 1;
    gl.toneMappingExposure = MARS_RENDER_EXPOSURE;
  }, [scene, gl]);

  useEffect(() => {
    // Moving the teardown slider changes the set of
    // shadow casters even when their animation progress is exactly zero.
    gl.shadowMap.needsUpdate = true;
  }, [dismantleActive, gl]);

  // Publish one lighting snapshot before the atmosphere, rover, headlights
  // and camera read it. The presentation clock is continuous, including when
  // the frame governor changes cadence. Manual settings stay authoritative.
  useFrame(() => {
    const livePosition = liveSunPositionRef.current;
    if (solarSettings.autoSunCycle) {
      writeAutomaticMarsSunPosition(performance.now(), livePosition, autoSunScratchRef.current);
    } else {
      livePosition[0] = solar.position[0];
      livePosition[1] = solar.position[1];
      livePosition[2] = solar.position[2];
    }
    const daylight = solarSettings.autoSunCycle ? solarDaylightFactorFromPosition(livePosition) : 1;
    liveSunDaylightRef.current = daylight;
    liveSunRevisionRef.current++;
    sunlightRef.current = daylight * solarSettings.intensity;
    // Camera sensitivity follows sunset only. Never compensate for the
    // visitor lowering their own intensity in the solar panel.
    gl.toneMappingExposure = MARS_RENDER_EXPOSURE * (1 + 1.45 * (1 - daylight) ** 3);
    // Keep the calibrated intensity live during the automatic orbit too.
    // Scattered skylight survives twilight, then falls to a faint night level.
    scene.environmentIntensity = solarSettings.intensity * (0.105 + 0.895 * Math.sqrt(daylight));
    if (!landing && scene.fog) {
      scene.fog.color.set(solar.color).multiply(SUSPENDED_DUST_REFLECTANCE)
        .multiplyScalar(0.009 + 0.47 * sunlightRef.current);
    }
  }, -3);

  // Only spectral changes need a new reflection map. Intensity and sun
  // motion are uniform changes and never allocate a render target.
  useEffect(() => {
    const timeout = window.setTimeout(() => setSpectrum(solar.color), 160);
    return () => window.clearTimeout(timeout);
  }, [solar.color]);

  useEffect(() => {
    const map = skyReflection(spectrum);
    const saved = scene.environment;
    scene.environment = map;
    return () => {
      if (scene.environment === map) scene.environment = saved;
      map.dispose();
    };
  }, [scene, spectrum]);

  return (
    <>
      <color attach="background" args={['#050201']} />
      <fog attach="fog" args={['#160604', 18, 58]} />

      <CalibratedSun
        solar={solar}
        quality={quality}
        sunPositionRef={liveSunPositionRef}
        sunDaylightRef={liveSunDaylightRef}
      />
      <group visible={!landing}><CelestialBackdrop
        quality={quality}
        sunDirectionRef={liveSunPositionRef}
        sunRevisionRef={liveSunRevisionRef}
        sunColor={solar.color}
      /></group>

      {landing ? <LandingAtmosphere
        quality={quality}
        sunDirectionRef={liveSunPositionRef}
        sunDaylightRef={liveSunDaylightRef}
        sunColor={solar.color}
        sunGlow={solar.glow}
        sunStrength={solar.intensity / 3.25}
        dustReflectance={SUSPENDED_DUST_REFLECTANCE}
      /> : <DustStorm
        quality={quality}
        sunDirectionRef={liveSunPositionRef}
        sunDaylightRef={liveSunDaylightRef}
        sunRevisionRef={liveSunRevisionRef}
        sunColor={solar.color}
        sunGlow={solar.glow}
        sunStrength={solar.intensity / 3.25}
      />}
      <CinematicGround quality={quality} groundRef={groundRef} />
      <MarsArrival groundRef={groundRef} />
      <SoilInteraction
        groundRef={groundRef}
        quality={quality}
        sunDirectionRef={liveSunPositionRef}
        sunDaylightRef={liveSunDaylightRef}
        sunRevisionRef={liveSunRevisionRef}
        sunColor={solar.color}
        sunStrength={solar.intensity / 3.25}
      />
      <group visible={!landing&&!game&&!picker}><SignalRings /></group>
      <DustField
        count={particleCountFor(quality)}
        sunDirectionRef={liveSunPositionRef}
        sunDaylightRef={liveSunDaylightRef}
        sunRevisionRef={liveSunRevisionRef}
        sunColor={solar.color}
        sunGlow={solar.glow}
        sunStrength={solar.intensity / 3.25}
      />

      <group visible={!landing}>
        <ModelRig ref={ref} groundRef={groundRef} progress={dismantleProgressRef} sunlight={sunlightRef} />
      </group>
    </>
  );
});

const SURFACE_BUMPS: Array<[number, number, number, number]> = [
  [-10, -6, 2.7, 0.78],
  [12, -9, 3.2, 0.96],
  [8, 8, 2.3, 0.62],
  [-15, 13, 4.1, 1.38],
  [17, 18, 4.6, 1.72],
  [-6, 21, 3.3, 1.24],
  [3.5, 15, 1.8, 0.46],
];

function hash2(x: number, y: number) {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

function valueNoise(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(a, b, ux),
    THREE.MathUtils.lerp(c, d, ux),
    uy,
  );
}

function terrainFbm(x: number, y: number, octaves = 4) {
  let total = 0;
  let amplitude = 0.54;
  let frequency = 1;
  let normalizer = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    total += valueNoise(x * frequency, y * frequency) * amplitude;
    normalizer += amplitude;
    frequency *= 2.03;
    amplitude *= 0.5;
  }
  return total / normalizer;
}

function terrainHeight(x: number, y: number) {
  const distance = Math.sqrt(x * x + y * y);
  const centerMask = THREE.MathUtils.smoothstep(distance, 5.2, 9.5);
  const warpX = (terrainFbm(x * 0.045 + 11.2, y * 0.045 - 7.4, 3) - 0.5) * 5.4;
  const warpY = (terrainFbm(x * 0.045 - 19.1, y * 0.045 + 4.8, 3) - 0.5) * 5.4;
  const localRelief = THREE.MathUtils.lerp(0.22, 1, THREE.MathUtils.smoothstep(distance, 9, 22));
  const broad = (terrainFbm((x + warpX) * 0.09, (y + warpY) * 0.09, 5) - 0.5) * 0.96 * localRelief;
  const brokenRidges = Math.abs(terrainFbm((x - warpY) * 0.19 + 2.7, (y + warpX) * 0.19 - 8.3, 4) - 0.5) * 0.32 * localRelief;
  const gravel = (terrainFbm(x * 0.73 + warpX, y * 0.73 + warpY, 3) - 0.5) * 0.13;
  const craterA = -0.52 * Math.exp(-(((x + 10) ** 2 + (y + 5) ** 2) / 11));
  const craterB = -0.34 * Math.exp(-(((x - 13) ** 2 + (y - 7) ** 2) / 18));
  const angle = Math.atan2(y, x);
  const nearRidgeCenter = 27
    + Math.sin(angle * 3) * 2.7
    + Math.sin(angle * 7 + 0.8) * 1.25;
  const farRidgeCenter = 38
    + Math.sin(angle * 2 + 1.2) * 2.8
    + Math.sin(angle * 5 - 0.5) * 1.1;
  const nearRidgeBand = Math.exp(-((distance - nearRidgeCenter) ** 2) / 22);
  const nearRidgeProfile = Math.max(0, 1.65
    + Math.sin(angle * 5 + 1.3) * 1.05
    + Math.sin(angle * 11 - 0.4) * 0.58);
  const farRidgeBand = Math.exp(-((distance - farRidgeCenter) ** 2) / 18);
  const farRidgeProfile = Math.max(0, 1.05
    + Math.sin(angle * 4 - 0.7) * 0.66
    + Math.sin(angle * 9 + 0.2) * 0.34);
  const rim = Math.max(0, distance - 20) * 0.018;
  const ridges = nearRidgeBand * nearRidgeProfile + farRidgeBand * farRidgeProfile;
  const bumps = SURFACE_BUMPS.reduce((height, [bumpX, bumpY, radius, amplitude]) => {
    const dx = x - bumpX;
    const dy = y - bumpY;
    return height + Math.exp(-(dx * dx + dy * dy) / (radius * radius)) * amplitude;
  }, 0);
  return (broad + brokenRidges + gravel + craterA + craterB + rim + ridges + bumps) * centerMask - 0.12;
}

const DUST_VERTEX_SHADER = `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// A filtered single-channel lattice retains all four animated noise octaves
// and both independent drifts. Computing 112 trigonometric hashes for every
// sky pixel costs considerably more than this 256 KiB repeating volume.
function buildDensityLattice() {
  const side = 64;
  const field = new Uint8Array(side ** 3);
  for (let i = 0; i < field.length; i++) {
    const x = i % side, y = (i >> 6) % side, z = i >> 12;
    const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
    field[i] = Math.round(255 * (n - Math.floor(n)));
  }
  const texture = new THREE.Data3DTexture(field, side, side, side);
  texture.format = THREE.RedFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function dustFragmentShaderFor(quality: Quality) {
  // The atmosphere is silhouette-critical behind the rover's mast and sensor
  // head. Medium/high tiers therefore retain the four-octave structure that
  // gave the original scene its crisp billows; only the low tier drops one
  // octave. This is deliberately independent from the interactive soil dust.
  const octaves = quality === 'low' ? 3 : 4;

  return `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uRegolithReflectance;
  uniform float uSunGlow;
  uniform float uSunStrength;
  varying vec3 vDirection;

  uniform highp sampler3D uDensity;
  float noise3(vec3 p) {
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return texture(uDensity, (floor(p) + u + 0.5) / 64.0).r;
  }

  float fbm3(vec3 p) {
    float value = 0.0;
    float amplitude = 0.52;
    float normalization = 0.0;
    for (int i = 0; i < ${octaves}; i++) {
      value += amplitude * noise3(p);
      normalization += amplitude;
      p = p * 2.03 + vec3(7.1, 3.7, 5.9);
      amplitude *= 0.5;
    }
    return value / max(normalization, 0.001);
  }

  float detailNoise3(vec3 p) {
    // Two compact octaves are sufficient for erosion at the cloud rim. The
    // broad volume still uses the full FBM stack, while this cheaper branch
    // avoids paying for four additional octaves over the entire viewport.
    float primary = noise3(p);
    float secondary = noise3(p * 2.07 + vec3(4.7, 11.3, 2.9));
    return primary * 0.68 + secondary * 0.32;
  }

  vec2 analyticCurl(vec2 p, float time) {
    return vec2(
      sin(p.y * 0.83 + time * 0.071)
        + 0.43 * sin(p.x * 1.37 - time * 0.047),
      cos(p.x * 0.79 - time * 0.063)
        - 0.39 * cos(p.y * 1.21 + time * 0.052)
    ) * 0.23;
  }

  float henyeyGreenstein(float cosTheta, float anisotropy) {
    float anisotropySquared = anisotropy * anisotropy;
    float denominator = max(
      1.0 + anisotropySquared - 2.0 * anisotropy * cosTheta,
      0.001
    );
    return (1.0 - anisotropySquared)
      / (12.5663706144 * pow(denominator, 1.5));
  }

  void main() {
    vec3 direction = normalize(vDirection);
    float height = direction.y;
    if (height < -0.2 || height > 0.52) discard;

    // Hybrid atmosphere: retain the current coherent curl/advection field,
    // but advect full 3D domain-warped FBM instead of projecting noise onto a
    // narrow spherical strip. The latter was responsible for the stretched,
    // nearly empty sky. Two differently moving volumes keep the billows alive
    // without making their silhouettes boil or slide as one flat layer.
    vec2 sphericalPlane = direction.xz * (5.4 + max(height, 0.0) * 2.8);
    vec2 curl = analyticCurl(sphericalPlane * 0.7 + vec2(3.8, -6.1), uTime);
    vec3 curlWarp = vec3(curl.x, (curl.x + curl.y) * 0.18, curl.y);
    vec3 lowDrift = vec3(uTime * 0.018, -uTime * 0.0025, uTime * 0.009);
    vec3 detailDrift = vec3(-uTime * 0.027, uTime * 0.0035, uTime * 0.014);
    float warp = fbm3(
      direction * 2.35
      + lowDrift * 0.42
      + curlWarp * 0.72
      + vec3(9.4, 1.8, 6.7)
    );
    vec3 domainWarp = vec3(1.25, -0.74, 0.92) * (warp - 0.5) * 2.1
      + curlWarp * 0.58;
    float broad = fbm3(
      direction * 6.2
      + domainWarp
      + lowDrift
      + vec3(4.3, 9.7, 2.1)
    );
    float detail = fbm3(
      direction * 14.2
      - domainWarp * 0.68
      + detailDrift
      + vec3(17.1, 2.4, 11.8)
    );
    float highWisp = detailNoise3(
      direction * 28.0
      + domainWarp * 0.32
      + vec3(-detailDrift.z, detailDrift.x, detailDrift.y) * 0.72
      + vec3(2.8, 14.1, 21.7)
    );

    // Density is deliberately sparse. Fine noise erodes the broad body and
    // breaks its rim instead of adding a second blanket of opacity. This keeps
    // real black sky between cells while preserving detailed illuminated
    // tendrils at their edges.
    float billow = smoothstep(0.54, 0.73, broad * 0.84 + detail * 0.24);
    float edgeCarving = smoothstep(0.4, 0.72, detail * 0.68 + highWisp * 0.38);
    billow *= mix(0.28, 1.0, edgeCarving);
    float detachedWisp = smoothstep(0.64, 0.8, detail * 0.7 + highWisp * 0.34);
    float bottomFade = smoothstep(-0.18, 0.015, height);
    float topFade = 1.0 - smoothstep(0.08, 0.36, height);
    float horizonBand = exp(-pow((height - 0.075) * 3.15, 2.0));
    float middleBand = smoothstep(0.02, 0.1, height)
      * (1.0 - smoothstep(0.25, 0.44, height));
    float aerosolDensity = (
      billow * mix(0.46, 0.76, horizonBand)
      + detachedWisp * middleBand * 0.055
    ) * bottomFade * topFade;

    // Preserve the current physical response to the calibration panel:
    // Beer-Lambert extinction controls coverage while HG scattering controls
    // how strongly the same cloud is illuminated toward the movable sun.
    float horizonPath = 0.72 + 1.12 * exp(-abs(height - 0.035) * 8.5);
    // Treat the quality opacity as a density calibration, then use the actual
    // Beer-Lambert transmittance for compositing. Multiplying the final alpha
    // by an artistic opacity let bright stars remain unnaturally crisp through
    // optically thick dust even though the scattering color looked dense.
    float densityCalibration = 0.82 + uOpacity * 0.5;
    float opticalDepth = clamp(
      aerosolDensity * horizonPath * densityCalibration,
      0.0,
      2.2
    );
    // A grazing sightline crosses more suspended fines than a zenith ray.
    float column = exp(-max(0.,height)*5.1)*(1.-smoothstep(.29,.51,height));
    opticalDepth += column*(.6+.31*broad)*bottomFade;
    float transmittance = exp(-opticalDepth);
    float alpha = 1.0 - transmittance;

    const float anisotropy = 0.673;
    const float singleScatteringAlbedo = 0.95;
    float cosTheta = dot(direction, normalize(uSunDirection));
    float phase = henyeyGreenstein(cosTheta, anisotropy);
    float forwardLobe = smoothstep(0.35, 1.0, cosTheta);
    float illumination = clamp(uSunStrength, 0.0, 2.5);
    float solarLuminance = dot(uSunColor, vec3(0.2126, 0.7152, 0.0722));
    vec3 diffuseSpectrum = mix(uSunColor, vec3(solarLuminance), 0.14);
    vec3 diffuseIrradiance = diffuseSpectrum * sqrt(illumination) * 0.38;
    vec3 directIrradiance = uSunColor
      * illumination
      * singleScatteringAlbedo
      * (0.32 + phase * (1.95 + uSunGlow * forwardLobe * 0.34));
    float selfShadow = exp(-opticalDepth * 1.65);
    vec3 fineDustReflectance = pow(
      max(uRegolithReflectance, vec3(0.001)),
      vec3(0.72)
    );
    vec3 color = fineDustReflectance * (diffuseIrradiance + directIrradiance)
      * mix(0.46, 1.0, selfShadow);
    color += fineDustReflectance * uSunColor
      * forwardLobe * phase * uSunGlow * illumination * 0.34;

    // Shorter wavelengths stay in a narrow forward lobe at sunset.
    float dusk = 1.-smoothstep(.015,.18,normalize(uSunDirection).y);
    float aureole = pow(max(cosTheta,0.),95.)*dusk;
    color = mix(color,vec3(.24,.34,.46)*illumination,aureole*.74);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.94));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
}

function updateDustSolarUniforms(
  material: THREE.ShaderMaterial | null,
  sunDirection: readonly [number, number, number],
  sunColor: string,
  sunGlow: number,
  sunStrength: number,
) {
  if (!material) return;
  const materialUniforms = material.uniforms;
  (materialUniforms.uSunDirection.value as THREE.Vector3).set(...sunDirection).normalize();
  (materialUniforms.uSunColor.value as THREE.Color).set(sunColor);
  materialUniforms.uSunGlow.value = sunGlow;
  materialUniforms.uSunStrength.value = sunStrength;
}

function DustStorm({
  quality,
  sunDirectionRef,
  sunDaylightRef,
  sunRevisionRef,
  sunColor,
  sunGlow,
  sunStrength,
}: {
  quality: Quality;
  sunDirectionRef: RefObject<readonly [number, number, number]>;
  sunDaylightRef: RefObject<number>;
  sunRevisionRef: RefObject<number>;
  sunColor: string;
  sunGlow: number;
  sunStrength: number;
}) {
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const appliedSunRevisionRef = useRef(-1);
  const density = useMemo(buildDensityLattice, []);
  useEffect(() => () => density.dispose(), [density]);
  const fragmentShader = useMemo(() => dustFragmentShaderFor(quality), [quality]);
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uDensity: { value: density },
    uOpacity: { value: quality === 'high' ? 0.74 : quality === 'medium' ? 0.66 : 0.56 },
    uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color('#ffb078') },
    uRegolithReflectance: { value: SUSPENDED_DUST_REFLECTANCE.clone() },
    uSunGlow: { value: 1 },
    uSunStrength: { value: 1 },
  }), [density, quality]);

  useEffect(() => {
    updateDustSolarUniforms(
      materialRef.current,
      sunDirectionRef.current,
      sunColor,
      sunGlow,
      sunStrength * sunDaylightRef.current,
    );
    if (materialRef.current) {
      materialRef.current.uniforms.uOpacity.value = quality === 'high'
        ? 0.74
        : quality === 'medium'
          ? 0.66
          : 0.56;
    }
  }, [quality, sunColor, sunDaylightRef, sunDirectionRef, sunGlow, sunStrength]);

  useFrame((state) => {
    if (!materialRef.current) return;
    const materialUniforms = materialRef.current.uniforms;
    materialUniforms.uTime.value = state.clock.elapsedTime;
    if (appliedSunRevisionRef.current !== sunRevisionRef.current) {
      appliedSunRevisionRef.current = sunRevisionRef.current;
      const sunDirection = sunDirectionRef.current;
      (materialUniforms.uSunDirection.value as THREE.Vector3).set(...sunDirection).normalize();
      materialUniforms.uSunStrength.value = sunStrength * sunDaylightRef.current;
    }
  });

  return (
    <mesh position={[0, 0, 0]} renderOrder={-6}>
      <icosahedronGeometry args={[52, quality === 'low' ? 4 : 5]} />
      <shaderMaterial
        ref={materialRef}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.NormalBlending}
        fog={false}
        side={THREE.BackSide}
        vertexShader={DUST_VERTEX_SHADER}
        fragmentShader={fragmentShader}
      />
    </mesh>
  );
}

// One tiled detail lookup from the existing normal map adds grain at
// wheel scale without a second 4K texture or another draw pass.
function soilDetail(shader:Parameters<THREE.MeshStandardMaterial['onBeforeCompile']>[0]){
  // The photographic albedo already contains iron oxides. Use the vertex
  // colors to vary mineral content without applying the same tint twice.
  shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>',
    '#include <color_vertex>\n vColor.rgb = mix(vec3(1.),vColor.rgb,.67);');
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec2 fineUV=mat2(.8,.6,-.6,.8)*vNormalMapUv*3.27;
    vec2 dx=dFdx(fineUV), dy=dFdy(fineUV);
    float nearSoil=1.-smoothstep(2.2,9.,vViewPosition.z);
    vec2 pebbles=vec2(0.);
    if(nearSoil>0.) pebbles=textureGrad(normalMap,fineUV,dx,dy).rg*2.-1.;
    diffuseColor.rgb*=clamp(1.+nearSoil*dot(pebbles,vec2(.73,.49)),.58,1.56);
  `).replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    normal=normalize(normal+tbn*vec3(pebbles*.44*nearSoil,0.));
  `);
}

function CinematicGround({
  quality,
  groundRef,
}: {
  quality: Quality;
  groundRef: RefObject<THREE.Mesh | null>;
}) {
  const gl = useThree(state => state.gl);
  const [albedo, normal] = useTexture(GROUND_TEXTURES);
  const {heights:baseHeights,buffers}=useTerrainHeights(quality);

  // Configure maps before drei's passive upload, avoiding a second full
  // mip chain when repeat wrapping or the color space changes.
  useLayoutEffect(() => {
    const anisotropy = Math.min(quality === 'low' ? 2 : 6, gl.capabilities.getMaxAnisotropy());
    [albedo, normal].forEach((texture) => {
      const colorSpace = texture === albedo ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (texture.wrapS === THREE.RepeatWrapping && texture.wrapT === THREE.RepeatWrapping &&
          texture.anisotropy === anisotropy && texture.colorSpace === colorSpace) return;
      texture.colorSpace = colorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = anisotropy;
      texture.center.set(0.5, 0.5);
      texture.needsUpdate = true;
    });
    albedo.repeat.set(6.2, 6.2);
    albedo.rotation = 0.17;
    normal.repeat.set(34, 34);
    normal.rotation = -0.29;
  }, [albedo, gl, normal, quality]);

  const surfaceGeometry = useMemo(() => {
    // The rendered ground and the interactive ground must be the same mesh.
    // The former 36 m patch sat over an 86 m visual-only base, which created
    // large dead zones after orbiting or panning. A single adaptive surface
    // keeps every visible soil pixel deformable without a seam or proxy hit.
    // Overscan beyond the largest supported camera frustum so orbiting and
    // panning never reveal a visual-only strip at the terrain boundary.
    const size = 112;
    // Scale tessellation with the 112 m overscan so the deformation grid
    // retains approximately the original 86 m surface's spatial resolution.
    const segments = TERRAIN_SEGMENTS[quality];
    const plane=new THREE.BufferGeometry();
    const {positions,normals,colors,uv,indices}=buffers;
    plane.setAttribute('position',new THREE.BufferAttribute(positions,3));
    plane.setAttribute('normal',new THREE.BufferAttribute(normals,3));
    plane.setAttribute('uv',new THREE.BufferAttribute(uv,2,true));
    plane.setAttribute('color',new THREE.BufferAttribute(colors,3,true));
    plane.setIndex(new THREE.BufferAttribute(indices,1));
    const deformations=new Float32Array(baseHeights.length);
    plane.userData.surfaceMeta={size,segments,baseHeights,deformations};
    (plane.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    (plane.getAttribute('normal') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    plane.computeBoundingBox();
    plane.computeBoundingSphere();
    return plane;
  }, [baseHeights,buffers,quality]);

  useLayoutEffect(() => {
    const surface = groundRef.current;
    if (!surface) return;
    const tiles = partitionSurface(surfaceGeometry, TERRAIN_SEGMENTS[quality]).map(geometry => {
      const mesh = new THREE.Mesh(geometry, surface.material);
      mesh.name = 'soil-patch';
      mesh.receiveShadow = true;
      // Shade the soil after opaque hardware has populated depth.
      mesh.renderOrder = 1;
      mesh.raycast = () => {};
      surface.add(mesh);
      return mesh;
    });
    return () => {
      for (const tile of tiles) {
        tile.removeFromParent();
        tile.geometry.dispose();
      }
    };
  }, [groundRef, quality, surfaceGeometry]);

  const shadowGeometry = useMemo(() => {
    const size = 112;
    const sourceSegments = TERRAIN_SEGMENTS[quality];
    const shadowSegments = TERRAIN_SHADOW_SEGMENTS[quality];
    const plane = new THREE.PlaneGeometry(size, size, shadowSegments, shadowSegments);
    const position = plane.getAttribute('position') as THREE.BufferAttribute;

    // Bilinear sampling preserves the dense terrain's broad silhouette while
    // removing sub-pixel tessellation that a shadow map cannot display.
    for (let index = 0; index < position.count; index += 1) {
      const sourceX = (position.getX(index) / size + 0.5) * sourceSegments;
      const sourceY = (0.5 - position.getY(index) / size) * sourceSegments;
      const x0 = Math.max(0, Math.min(sourceSegments, Math.floor(sourceX)));
      const y0 = Math.max(0, Math.min(sourceSegments, Math.floor(sourceY)));
      const x1 = Math.min(sourceSegments, x0 + 1);
      const y1 = Math.min(sourceSegments, y0 + 1);
      const tx = sourceX - x0;
      const ty = sourceY - y0;
      const stride = sourceSegments + 1;
      const top = THREE.MathUtils.lerp(
        baseHeights[y0 * stride + x0],
        baseHeights[y0 * stride + x1],
        tx,
      );
      const bottom = THREE.MathUtils.lerp(
        baseHeights[y1 * stride + x0],
        baseHeights[y1 * stride + x1],
        tx,
      );
      position.setZ(index, THREE.MathUtils.lerp(top, bottom, ty));
    }

    plane.computeBoundingBox();
    plane.computeBoundingSphere();
    // Shadow-only draw. A no-color material alone still submitted this
    // entire triangle grid to the main depth/raster pass.
    plane.setDrawRange(0, 0);
    return plane;
  }, [baseHeights, quality]);

  useEffect(() => () => {
    // Strict Mode reuses the memoized plane after a simulated unmount.
    // Release GPU storage; the height metadata dies with the geometry.
    surfaceGeometry.dispose();
  }, [surfaceGeometry]);

  useEffect(() => () => shadowGeometry.dispose(), [shadowGeometry]);

  // StrictMode replays setup on the same pair. Clearing drei's cache during
  // that replay caused a second decode and left the rocks using the old maps.
  const retirement = useRef<number | undefined>(undefined);
  useEffect(() => {
    window.clearTimeout(retirement.current);
    return () => {
      retirement.current = window.setTimeout(() => {
        const disposed = new Set<THREE.Texture>();
        disposeTexture(albedo, disposed);
        disposeTexture(normal, disposed);
        useTexture.clear(GROUND_TEXTURES);
      }, 0);
    };
  }, [albedo, normal]);

  return (
    <>
      <mesh
        ref={groundRef}
        name="mars-ground-surface"
        geometry={surfaceGeometry}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.079, 0]}
        receiveShadow
        frustumCulled={false}
      >
        <meshStandardMaterial
          onBeforeCompile={soilDetail}
          map={albedo}
          normalMap={normal}
          normalScale={GROUND_NORMAL_SCALE}
          vertexColors
          roughness={1}
          metalness={0}
          envMapIntensity={0.06}
        />
      </mesh>
      <mesh
        name="mars-ground-shadow-caster"
        geometry={shadowGeometry}
        onBeforeShadow={() => shadowGeometry.setDrawRange(0, Infinity)}
        onAfterShadow={() => shadowGeometry.setDrawRange(0, 0)}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.079, 0]}
        castShadow
      >
        {/* Invisible in the colour pass; Three still uses its compact depth
            geometry in the directional-light shadow pass. */}
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
    </>
  );
}

function CalibratedSun({
  solar,
  quality,
  sunPositionRef,
  sunDaylightRef,
}: {
  solar: SolarLightingValues;
  quality: Quality;
  sunPositionRef: RefObject<readonly [number, number, number]>;
  sunDaylightRef: RefObject<number>;
}) {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const sunGroupRef = useRef<THREE.Group>(null);
  const glowRef = useRef<THREE.Sprite>(null);
  const glowMaterialRef = useRef<THREE.SpriteMaterial>(null);
  const coreMaterialRef = useRef<THREE.SpriteMaterial>(null);
  const mapDirection = useMemo(() => new THREE.Vector3(), []);
  const resolution = quality === 'low' ? 1024 : 1536;
  const glowTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const context = canvas.getContext('2d');
    if (!context) return new THREE.CanvasTexture(canvas);
    const gradient = context.createRadialGradient(256, 256, 0, 256, 256, 256);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.045, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.11, 'rgba(255,255,255,0.94)');
    gradient.addColorStop(0.24, 'rgba(255,255,255,0.6)');
    gradient.addColorStop(0.52, 'rgba(255,255,255,0.16)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 512, 512);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);

  useEffect(() => () => glowTexture.dispose(), [glowTexture]);

  // Run after all world transforms, before SurfaceDraw. Reuse a map only
  // for stationary casters while the solar ray has moved less than a fraction
  // of a shadow texel across the rover. Camera motion alone does not dirty it.
  useFrame((state) => {
    const light = lightRef.current;
    if (!light) return;
    const daylight = sunDaylightRef.current;
    const power = solar.intensity * daylight;
    light.position.set(...sunPositionRef.current);
    light.intensity = power;
    const shadow = light.shadow;
    const maps = state.gl.shadowMap;
    if (power > 0) {
      const limit = (28 / resolution) * 0.22 * light.position.length() / 5;
      if (maps.needsUpdate || !shadow.autoUpdate || !shadow.map ||
          mapDirection.distanceToSquared(light.position) >= limit * limit) {
        mapDirection.copy(light.position);
        maps.needsUpdate = true;
      }
      shadow.autoUpdate = true;
    } else {
      // A headlight refresh must never also render a midnight solar pass.
      shadow.autoUpdate = false;
      shadow.needsUpdate = false;
    }
    // The sun is at optical infinity. Its apparent direction is independent of
    // translations of the chase camera and of the rover's suspension.
    sunGroupRef.current?.position.copy(state.camera.position).add(light.position);
    if (glowMaterialRef.current) {
      glowMaterialRef.current.opacity = Math.min(1, solar.glow * 0.92 * visualStrength) * daylight;
    }
    if (coreMaterialRef.current) {
      coreMaterialRef.current.opacity = Math.min(1, (0.72 + solar.glow * 0.14) * visualStrength) * daylight;
    }
    if (!glowRef.current) return;
    const pulse = 1 + Math.sin(state.clock.elapsedTime * 0.38) * 0.018;
    const outerScale = 2.7 + solar.glow * 2;
    glowRef.current.scale.set(outerScale * pulse, outerScale * pulse, 1);
  }, 0.5);

  const outerScale = 2.7 + solar.glow * 2;
  const coreScale = 1 + solar.glow * 0.35;
  const visualStrength = Math.sqrt(THREE.MathUtils.clamp(solar.intensity / 3.25, 0, 2.5));

  return (
    <>
      <directionalLight
        ref={lightRef}
        color={solar.color}
        castShadow
        shadow-mapSize-width={resolution}
        shadow-mapSize-height={resolution}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-camera-near={0.5}
        shadow-camera-far={72}
        shadow-bias={-0.00018}
        shadow-normalBias={0.006}
      />
      <group ref={sunGroupRef}>
      <sprite ref={glowRef} scale={[outerScale, outerScale, 1]} renderOrder={-8}>
        <spriteMaterial
          ref={glowMaterialRef}
          map={glowTexture}
          color={solar.color}
          transparent
          depthWrite={false}
          depthTest
          blending={THREE.AdditiveBlending}
          toneMapped={false}
          fog={false}
        />
      </sprite>
      <sprite scale={[coreScale, coreScale, 1]} renderOrder={-5}>
        <spriteMaterial
          ref={coreMaterialRef}
          map={glowTexture}
          color={solar.color}
          transparent
          depthWrite={false}
          depthTest
          blending={THREE.AdditiveBlending}
          toneMapped={false}
          fog={false}
        />
      </sprite>
      </group>
    </>
  );
}

function SignalRings() {
  const groupRef = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (groupRef.current) groupRef.current.rotation.z = state.clock.elapsedTime * 0.025;
  });

  return (
    <group ref={groupRef} position={[0, -0.178, 0]} rotation={[Math.PI / 2, 0, 0]}>
      {[3.25, 4.7, 6.8].map((radius, index) => (
        <mesh key={radius}>
          <torusGeometry args={[radius, index === 0 ? 0.012 : 0.006, 6, 128]} />
          <meshBasicMaterial
            color={index === 0 ? '#d8ff4f' : '#ff5a1f'}
            transparent
            opacity={index === 0 ? 0.38 : 0.16}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

const HORIZON_ROCKS: Array<[number, number, number, number]> = [
  [-15, 0.6, -16, 3.8],
  [-9, 0.35, -20, 2.5],
  [12, 0.5, -18, 3.2],
  [18, 0.7, -23, 4.5],
  [-23, 0.8, -28, 5.2],
  [27, 0.5, -31, 4.0],
  [0, 0.45, -30, 3.2],
  [-7, 0.12, -8, 0.7],
  [8, 0.1, -10, 0.9],
];

function HorizonForms() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.DodecahedronGeometry(1, 1), []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    if (!meshRef.current) return;
    const dummy = new THREE.Object3D();
    HORIZON_ROCKS.forEach(([x, y, z, scale], index) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(index * 0.17, index * 0.61, index * 0.09);
      dummy.scale.set(scale, scale * 0.34, scale * 0.78);
      dummy.updateMatrix();
      meshRef.current?.setMatrixAt(index, dummy.matrix);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, []);

  return (
    <instancedMesh ref={meshRef} args={[geometry, undefined, HORIZON_ROCKS.length]} castShadow receiveShadow>
      <meshStandardMaterial color="#240705" roughness={1} flatShading />
    </instancedMesh>
  );
}

const DUST_FIELD_VERTEX_SHADER = `
  uniform float uTime;
  uniform vec3 uSunDirection;
  attribute float aAgeOffset;
  attribute float aScale;
  attribute float aLayer;
  attribute float aTone;
  varying float vCosTheta;
  varying float vAnisotropy;
  varying float vOpticalDepth;
  varying float vTone;
  varying float vVisibility;

  void main() {
    vec3 advectedPosition = position;
    vec2 windDirection = normalize(vec2(0.93, 0.37));
    const float lifeTime = 9.2;
    float age = mod(uTime + aAgeOffset * lifeTime, lifeTime);
    float windSpeed = mix(4.25, 5.35, aLayer);
    vec2 wind = windDirection * age * windSpeed;

    // An Eulerian curl field bends all particles through the same air mass;
    // random birth age only staggers injection, never the wind direction.
    vec2 flowSample = position.xz + wind;
    vec2 curl = vec2(
      sin(flowSample.y * 0.17 + uTime * 0.16)
        + 0.46 * sin(flowSample.x * 0.11 - uTime * 0.09),
      cos(flowSample.x * 0.15 - uTime * 0.13)
        + 0.42 * cos(flowSample.y * 0.09 + uTime * 0.07)
    );
    advectedPosition.xz += wind + curl * mix(0.12, 0.58, aLayer);

    const float fieldRadius = 31.5;
    advectedPosition.x = mod(advectedPosition.x + fieldRadius, fieldRadius * 2.0) - fieldRadius;
    advectedPosition.z = mod(advectedPosition.z + fieldRadius, fieldRadius * 2.0) - fieldRadius;
    float verticalEddy = sin(
      flowSample.x * 0.21 + flowSample.y * 0.16 + uTime * mix(0.18, 0.34, aLayer)
    );
    verticalEddy += 0.43 * cos(flowSample.y * 0.29 - uTime * 0.12);
    advectedPosition.y += verticalEddy * mix(0.018, 0.19, aLayer);
    advectedPosition.y -= age * mix(0.012, 0.0018, aLayer);
    // Re-evaluate a cheap local floor after advection. The previous birth-
    // position floor travelled with the particle and buried most motes as
    // they crossed uneven terrain.
    float advectedFloor = -0.105
      + sin(advectedPosition.x * 0.31) * 0.035
      + cos(advectedPosition.z * 0.27) * 0.028
      + sin((advectedPosition.x + advectedPosition.z) * 0.11) * 0.022;
    advectedPosition.y = max(advectedPosition.y, advectedFloor + 0.025);

    vec4 worldPosition = modelMatrix * vec4(advectedPosition, 1.0);
    vec4 viewPosition = viewMatrix * worldPosition;
    float viewDepth = max(0.01, -viewPosition.z);
    vec3 viewRay = normalize(worldPosition.xyz - cameraPosition);
    vCosTheta = dot(viewRay, normalize(uSunDirection));
    vAnisotropy = mix(0.42, 0.67, aLayer);
    vTone = aTone;
    vOpticalDepth = mix(0.24, 0.11, aLayer) * mix(0.82, 1.16, aTone);
    float lifeFade = smoothstep(0.0, 0.42, age)
      * (1.0 - smoothstep(8.35, lifeTime, age));
    vVisibility = lifeFade
      * smoothstep(0.8, 3.0, viewDepth)
      * (1.0 - smoothstep(28.0, 48.0, viewDepth));

    gl_PointSize = clamp(aScale * (245.0 / viewDepth), 1.0, 5.5);
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const DUST_FIELD_FRAGMENT_SHADER = `
  uniform vec3 uSunColor;
  uniform vec3 uRegolithReflectance;
  uniform float uSunGlow;
  uniform float uSunStrength;
  varying float vCosTheta;
  varying float vAnisotropy;
  varying float vOpticalDepth;
  varying float vTone;
  varying float vVisibility;

  float henyeyGreenstein(float cosTheta, float anisotropy) {
    float anisotropySquared = anisotropy * anisotropy;
    float denominator = max(
      1.0 + anisotropySquared - 2.0 * anisotropy * cosTheta,
      0.001
    );
    return (1.0 - anisotropySquared)
      / (12.5663706144 * pow(denominator, 1.5));
  }

  void main() {
    vec2 point = gl_PointCoord * 2.0 - 1.0;
    float radiusSquared = dot(point, point);
    if (radiusSquared > 1.0) discard;

    float radialDensity = exp(-radiusSquared * 3.8)
      * (1.0 - smoothstep(0.68, 1.0, sqrt(radiusSquared)));
    float opticalDepth = vOpticalDepth * radialDensity;
    float alpha = (1.0 - exp(-opticalDepth)) * vVisibility;

    const float singleScatteringAlbedo = 0.95;
    float phase = henyeyGreenstein(vCosTheta, vAnisotropy);
    float forwardLobe = smoothstep(0.35, 1.0, vCosTheta);
    float illumination = clamp(uSunStrength, 0.0, 2.5);
    vec3 regolithReflectance = uRegolithReflectance * mix(0.82, 1.13, vTone);
    float solarLuminance = dot(uSunColor, vec3(0.2126, 0.7152, 0.0722));
    vec3 diffuseSpectrum = mix(uSunColor, vec3(solarLuminance), 0.16);
    vec3 diffuseIrradiance = diffuseSpectrum * sqrt(illumination) * 0.29;
    vec3 directIrradiance = uSunColor
      * illumination
      * singleScatteringAlbedo
      * (0.27 + phase * (1.55 + uSunGlow * forwardLobe * 0.2));
    float selfShadow = exp(-opticalDepth * 5.0);
    vec3 color = regolithReflectance * (diffuseIrradiance + directIrradiance)
      * mix(0.48, 1.0, selfShadow);

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.3));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function DustField({
  count,
  sunDirectionRef,
  sunDaylightRef,
  sunRevisionRef,
  sunColor,
  sunGlow,
  sunStrength,
}: {
  count: number;
  sunDirectionRef: RefObject<readonly [number, number, number]>;
  sunDaylightRef: RefObject<number>;
  sunRevisionRef: RefObject<number>;
  sunColor: string;
  sunGlow: number;
  sunStrength: number;
}) {
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const appliedSunRevisionRef = useRef(-1);
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color('#ffb078') },
    uRegolithReflectance: { value: SUSPENDED_DUST_REFLECTANCE.clone() },
    uSunGlow: { value: 1 },
    uSunStrength: { value: 1 },
  }), []);
  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const ageOffsets = new Float32Array(count);
    const scales = new Float32Array(count);
    const layers = new Float32Array(count);
    const tones = new Float32Array(count);
    for (let index = 0; index < count; index += 1) {
      const angle = hash2(index + 3.1, 7.4) * Math.PI * 2;
      const radius = 1.8 + Math.sqrt(hash2(index + 8.3, 19.7)) * 29;
      const altitudeSeed = hash2(index + 11.7, 3.9);
      const layer = altitudeSeed < 0.78
        ? Math.pow(altitudeSeed / 0.78, 2.4) * 0.38
        : 0.38 + ((altitudeSeed - 0.78) / 0.22) * 0.62;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const terrainFloor = terrainHeight(x, -z) - 0.079;
      positions[index * 3] = x;
      positions[index * 3 + 1] = terrainFloor + 0.035 + Math.pow(layer, 1.7) * 4.8;
      positions[index * 3 + 2] = z;
      ageOffsets[index] = hash2(index + 29.3, 41.7);
      scales[index] = 0.065 + Math.pow(hash2(index + 71.2, 5.4), 1.85) * 0.14;
      layers[index] = layer;
      tones[index] = hash2(index + 17.9, 83.1);
    }
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute('aAgeOffset', new THREE.BufferAttribute(ageOffsets, 1));
    buffer.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    buffer.setAttribute('aLayer', new THREE.BufferAttribute(layers, 1));
    buffer.setAttribute('aTone', new THREE.BufferAttribute(tones, 1));
    return buffer;
  }, [count]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    updateDustSolarUniforms(
      materialRef.current,
      sunDirectionRef.current,
      sunColor,
      sunGlow,
      sunStrength * sunDaylightRef.current,
    );
  }, [sunColor, sunDaylightRef, sunDirectionRef, sunGlow, sunStrength]);

  useFrame((state) => {
    if (materialRef.current) {
      const materialUniforms = materialRef.current.uniforms;
      materialUniforms.uTime.value = state.clock.elapsedTime;
      if (appliedSunRevisionRef.current !== sunRevisionRef.current) {
        appliedSunRevisionRef.current = sunRevisionRef.current;
        const sunDirection = sunDirectionRef.current;
        (materialUniforms.uSunDirection.value as THREE.Vector3).set(...sunDirection).normalize();
        materialUniforms.uSunStrength.value = sunStrength * sunDaylightRef.current;
      }
    }
  });

  return (
    <points geometry={geometry}>
      <shaderMaterial
        ref={materialRef}
        uniforms={uniforms}
        vertexShader={DUST_FIELD_VERTEX_SHADER}
        fragmentShader={DUST_FIELD_FRAGMENT_SHADER}
        transparent
        depthWrite={false}
        blending={THREE.NormalBlending}
      />
    </points>
  );
}
