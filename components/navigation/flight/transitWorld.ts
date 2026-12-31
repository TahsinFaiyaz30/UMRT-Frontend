import * as THREE from 'three';
import { createMarsBackdrop } from './marsBackdrop';
import type { MarsFlightLighting } from './marsLighting';

// Metres, matching the cruise vehicle. Camera-relative placement avoids
// carrying an astronomical world translation into the small spacecraft mesh.
export const MARS_RADIUS = 3_389_500;

const starVertexShader = /* glsl */ `
  attribute vec3 stellarColor;
  attribute float stellarBrightness;
  attribute float stellarSize;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vBrightness;

  void main() {
    vColor = stellarColor;
    vBrightness = stellarBrightness;
    // Celestial directions respond to the camera's angular motion. Translation
    // is deliberately excluded: a metre-scale coast cannot move distant stars.
    vec3 direction = mat3(viewMatrix) * position;
    gl_Position = projectionMatrix * vec4(direction, 1.0);
    // Exact far-plane depth lets even the distant Mars limb occlude stars.
    gl_Position.z = gl_Position.w;
    gl_PointSize = stellarSize * uPixelRatio;
  }
`;

const starFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vBrightness;

  void main() {
    vec2 point = gl_PointCoord * 2.0 - 1.0;
    float radius2 = dot(point, point);
    if (radius2 >= 1.0) discard;
    // A compact circular point-spread function; no square pixels, decorative
    // rays or atmospheric twinkling in vacuum. Only the brightest stars bloom.
    float core = exp(-4.5 * radius2);
    float halo = 0.07 * vBrightness * exp(-1.6 * radius2);
    float edge = 1.0 - smoothstep(0.65, 1.0, radius2);
    gl_FragColor = vec4(vColor, (core + halo) * edge * vBrightness * uOpacity);
    #include <colorspace_fragment>
  }
`;

/** Immediate, bounded navigation scenery. No Solar System shaders or decoder. */
export function createTransitWorld(mars: boolean) {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [], materials: THREE.Material[] = [];
  const geo = <T extends THREE.BufferGeometry>(g: T) => { geometries.push(g); return g; };
  const mat = <T extends THREE.Material>(m: T) => { materials.push(m); return m; };
  let seed = 817, disposed = false;
  const random = () => { seed = Math.imul(seed, 1664525) + 1013904223 | 0; return (seed >>> 0) / 4294967296; };
  const positions = new Float32Array(1200 * 3), colors = new Float32Array(1200 * 3);
  const brightness = new Float32Array(1200), pointSizes = new Float32Array(1200);
  const stellarColor = new THREE.Color();
  for (let i = 0; i < 1200; i++) {
    const latitude = random() * 2 - 1, longitude = random() * Math.PI * 2;
    const ring = Math.sqrt(1 - latitude * latitude);
    positions.set([ring * Math.cos(longitude), latitude, ring * Math.sin(longitude)], i * 3);
    const magnitude = Math.pow(random(), 4), spectral = random();
    brightness[i] = .28 + magnitude * .72;
    pointSizes[i] = 1.9 + magnitude * 2.1;
    stellarColor.set(spectral < .12 ? '#bdd3ff' : spectral < .68 ? '#f1f4ff' : spectral < .92 ? '#fff0d8' : '#ffd4ae');
    colors.set([stellarColor.r, stellarColor.g, stellarColor.b], i * 3);
  }
  const starGeometry = geo(new THREE.BufferGeometry());
  starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeometry.setAttribute('stellarColor', new THREE.BufferAttribute(colors, 3));
  starGeometry.setAttribute('stellarBrightness', new THREE.BufferAttribute(brightness, 1));
  starGeometry.setAttribute('stellarSize', new THREE.BufferAttribute(pointSizes, 1));
  const starMaterial = mat(new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 1 }, uPixelRatio: { value: 1 } },
    vertexShader: starVertexShader, fragmentShader: starFragmentShader,
    transparent: true, depthWrite: false, toneMapped: false,
  }));
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.name = 'Distant stellar directions';
  stars.onBeforeRender = renderer => { starMaterial.uniforms.uPixelRatio.value = renderer.getPixelRatio(); };
  stars.frustumCulled = false; stars.renderOrder = -20; group.add(stars);
  const grains = new THREE.InstancedMesh(geo(new THREE.IcosahedronGeometry(1, 1)), mat(new THREE.MeshStandardMaterial({
    color: '#9aa8b7', roughness: .92, emissive: '#151b25', emissiveIntensity: .4,
  })), 64);
  grains.name = 'Sparse foreground transit motes';
  grains.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  grains.frustumCulled = false; group.add(grains);
  const locations = new Float32Array(64 * 3), sizes = new Float32Array(64);
  for (let i = 0; i < 64; i++) {
    locations.set([(random() - .5) * 110, (random() - .5) * 64, random() * 300], i * 3);
    // Keep the central flight corridor empty and most of the pool inactive.
    // The few visible, centimetre-scale grains provide parallax, not a tunnel.
    if (Math.abs(locations[i * 3]) < 6) locations[i * 3] += locations[i * 3] < 0 ? -8 : 8;
    sizes[i] = i < 28 ? .018 + Math.pow(random(), 2) * .036 : 0;
  }
  const transform = new THREE.Object3D();
  const planet = new THREE.Group(); planet.visible = false; group.add(planet);
  let surface: THREE.ShaderMaterial | undefined;
  const maps = new Set<THREE.Texture>(), bitmaps = new Set<ImageBitmap>();
  let prepared = !mars;
  if (mars) {
    const backdrop = createMarsBackdrop(MARS_RADIUS);
    surface = mat(backdrop.material); geo(backdrop.mesh.geometry); planet.add(backdrop.mesh);
  }
  return { group, stars, grains, planet, get prepared() { return prepared; },
    async prepare(signal: AbortSignal) {
      if (!surface) return;
      const load = async (name: string, color: boolean) => {
        const response = await fetch(`/textures/solar/${name}`, { signal });
        if (!response.ok) throw new Error('Mars map unavailable');
        const blob = await response.blob(); signal.throwIfAborted();
        const image = await createImageBitmap(blob, { imageOrientation: 'flipY' });
        if (disposed || signal.aborted) { image.close(); return undefined; }
        const map = new THREE.Texture(image);
        map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        map.flipY = false; map.wrapS = THREE.RepeatWrapping;
        // Grazing views otherwise select overly blurry isotropic mip levels.
        // Three clamps this to the actual GPU's supported anisotropy.
        map.anisotropy = 16; map.needsUpdate = true;
        maps.add(map); bitmaps.add(image); return map;
      };
      // Fetch in parallel after the immediate cruise frame is mounted. The
      // measured 4K MOLA normals retain crater slopes that the compact
      // displacement map cannot resolve. Neither request gates first paint.
      const [color, relief] = await Promise.all([
        load('mars.webp', true), load('mars-normal.webp', false).catch(() => undefined),
      ]);
      if (disposed || signal.aborted || !color) return;
      surface.uniforms.uMap.value = color; surface.uniforms.uRelief.value = relief ?? null;
      surface.uniforms.uHasRelief.value = relief ? 1 : 0; prepared = true;
    },
    reveal(amount: number) { if (surface) surface.uniforms.uReveal.value = amount; },
    atmosphere(altitude: number, downrange: number, ground?: THREE.Mesh | null, lighting?: MarsFlightLighting) {
      const air = 1 - THREE.MathUtils.smoothstep(altitude, 8000, 70000);
      starMaterial.uniforms.uOpacity.value = 1 - air;
      if (!surface) return;
      if (lighting) {
        surface.uniforms.uSunColor.value.copy(lighting.sunColor);
        surface.uniforms.uSunDirection.value.copy(lighting.direction);
        surface.uniforms.uHazeColor.value.copy(lighting.hazeColor);
        surface.uniforms.uDirectIntensity.value = lighting.directIntensity;
        surface.uniforms.uAmbientIntensity.value = lighting.ambientIntensity;
        surface.uniforms.uSunGlow.value = lighting.glow;
      }
      surface.uniforms.uAltitude.value = altitude; surface.uniforms.uDownrange.value = downrange;
      const source = ground?.material as THREE.MeshStandardMaterial | undefined;
      surface.uniforms.uSoil.value = source?.map ?? null;
      surface.uniforms.uHasSoil.value = source?.map ? 1 : 0;
      surface.uniforms.uSoilNormal.value = source?.normalMap ?? null;
      surface.uniforms.uHasSoilNormal.value = source?.normalMap ? 1 : 0;
      if (source?.map) {
        if (source.map.matrixAutoUpdate) source.map.updateMatrix();
        surface.uniforms.uSoilTransform.value.copy(source.map.matrix);
      }
      if (source?.normalMap) {
        if (source.normalMap.matrixAutoUpdate) source.normalMap.updateMatrix();
        surface.uniforms.uSoilNormalTransform.value.copy(source.normalMap.matrix);
        surface.uniforms.uSoilNormalScale.value.copy(source.normalScale);
      }
    },
    update(distance: number) {
      if (disposed) return;
      grains.position.z = -distance;
      if (!grains.visible) return;
      for (let i = 0; i < 64; i++) {
        const depth = ((locations[i * 3 + 2] - distance) % 300 + 300) % 300;
        // Both ends of the recycle interval vanish before their wrap. Local
        // positions remain bounded even after an arbitrarily long data wait.
        const visibility = THREE.MathUtils.smoothstep(depth, 5, 24) * (1 - THREE.MathUtils.smoothstep(depth, 210, 285));
        transform.position.set(locations[i * 3], locations[i * 3 + 1], -depth + 18);
        transform.rotation.set(i * 1.31, i * .71, i * .43);
        transform.scale.setScalar(sizes[i] * visibility); transform.updateMatrix(); grains.setMatrixAt(i, transform.matrix);
      }
      grains.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      if (disposed) return; disposed = true;
      group.removeFromParent(); group.clear(); grains.dispose();
      maps.forEach(map => map.dispose()); maps.clear(); bitmaps.forEach(bitmap => bitmap.close()); bitmaps.clear();
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
      if (surface) { surface.uniforms.uSoil.value = null; surface.uniforms.uSoilNormal.value = null; surface.uniforms.uMap.value = null; surface.uniforms.uRelief.value = null; }
    },
  };
}
