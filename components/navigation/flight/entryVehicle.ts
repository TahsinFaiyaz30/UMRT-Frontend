import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCruiseVehicle } from './cruiseVehicle';

export type EntryVehicleState = {
  /** Elapsed seconds since each release. A negative value keeps it attached. */
  cruise: number;
  shield: number;
  backshell: number;
  /** Parachute deployment / inflation progress and heat intensity, 0..1. */
  canopy: number;
  heat: number;
  /** Continuous scene/physical time for allocation-free GPU airflow detail. */
  time?: number;
};

/** InSight entry hardware in metres, Y up and heat shield toward -Y.
 * NASA specifies an 11.8 m disk-gap-band parachute extending 26 m above
 * the backshell: https://www.jpl.nasa.gov/news/press_kits/insight/landing/mission/spacecraft/
 * This visual reconstruction compresses inflation, not the hardware sizes.
 * Release paths are local relative motion, not a full aerodynamic simulation.
 * Everything is synchronous; there are no images, downloads or render targets.
 */
export function createEntryVehicle(shellScale = 1) {
  const group = new THREE.Group();
  group.name = 'InSight entry, descent and landing hardware';
  const cruise = createCruiseVehicle();
  cruise.group.scale.setScalar(shellScale);
  const landerMount = new THREE.Group();
  landerMount.name = 'Caller-owned InSight lander mount';
  landerMount.visible = false;
  group.add(cruise.group, landerMount);
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const geo = <T extends THREE.BufferGeometry>(value: T): T => { geometries.add(value); return value; };
  const mat = <T extends THREE.Material>(value: T): T => { materials.add(value); return value; };
  let disposed = false;

  const parachute = new THREE.Group();
  parachute.name = '11.8 metre disk-gap-band parachute';
  parachute.position.y = .725;
  parachute.visible = false;
  // Suspension lines stay attached to the backshell after lander release.
  cruise.backShell.add(parachute);
  const cloth = mat(new THREE.MeshStandardMaterial({
    color: '#ffffff', vertexColors: true, roughness: .96, metalness: 0,
    side: THREE.DoubleSide,
  }));
  const airflowTime = { value: 0 }, clothInflation = { value: 0 }, heatIntensity = { value: 0 };
  cloth.onBeforeCompile = shader => {
    shader.uniforms.uClothTime = airflowTime;
    shader.uniforms.uClothInflation = clothInflation;
    shader.vertexShader = `uniform float uClothTime; uniform float uClothInflation; varying vec3 vClothPosition;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      vClothPosition = position;
      float clothRadius = length(position.xz);
      float clothAngle = atan(position.z, position.x);
      float clothGore = pow(sin(clothAngle * 12.0), 2.0);
      float clothDisk = sin(3.14159265 * clamp((clothRadius - .46) / 5.44, 0.0, 1.0));
      float clothBand = sin(3.14159265 * clamp((position.y - 23.35) / .9, 0.0, 1.0));
      float clothPinned = clothGore * mix(clothBand, clothDisk, step(24.5, position.y));
      float clothFlutter = sin(clothAngle * 5.0 + clothRadius * 2.3 - uClothTime * .32) * .024
        + sin(clothAngle * 11.0 - clothRadius * 3.1 + uClothTime * .71) * .011;
      transformed += normal * clothFlutter * clothPinned * uClothInflation;
    `);
    shader.fragmentShader = `varying vec3 vClothPosition;\n${shader.fragmentShader}`.replace(
      '#include <color_fragment>', `#include <color_fragment>
      float clothSector = atan(vClothPosition.z, vClothPosition.x) * 3.81971863;
      float clothFootprint = max(fwidth(clothSector), .0001);
      float clothSeam = 1.0 - smoothstep(.012, .012 + clothFootprint, abs(fract(clothSector + .5) - .5));
      clothSeam = mix(clothSeam, .024, smoothstep(.18, .6, clothFootprint));
      vec2 clothThread = vClothPosition.xz * 235.0;
      vec2 clothFilter = 1.0 - smoothstep(vec2(.65), vec2(3.14159265), fwidth(clothThread));
      float clothWeave = sin(clothThread.x) * sin(clothThread.y) * clothFilter.x * clothFilter.y;
      diffuseColor.rgb *= 1.0 - clothSeam * .11 + clothWeave * .009;
    `);
  };
  cloth.customProgramCacheKey = () => 'insight-canopy-pinned-flutter-v2';
  const ropeMaterial = mat(new THREE.MeshStandardMaterial({ color: '#dbd1be', roughness: .9 }));
  const white = new THREE.Color('#eee9dc'), warm = new THREE.Color('#e5dfd0');

  // 24 fabric gores, each sampled at four angular subdivisions. The centre
  // vent and the open annular gap remain actual holes, never dark paint.
  const radialSegments = 96;
  const clothSurface = (rows: number, sample: (row: number, angle: number) => [number, number]) => {
    const positions: number[] = [], colors: number[] = [], indices: number[] = [];
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= radialSegments; column++) {
        const angle = column / radialSegments * Math.PI * 2;
        const [radius, y] = sample(row / rows, angle);
        positions.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        const tone = Math.floor(column / 4) % 6 === 0 ? warm : white;
        colors.push(tone.r, tone.g, tone.b);
        if (row < rows && column < radialSegments) {
          const a = row * (radialSegments + 1) + column, b = a + radialSegments + 1;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return geometry;
  };
  const disk = clothSurface(24, (row, angle) => {
    // Curved inflated cross-section with a turned-down lip. The apex, vent,
    // gap and 11.8 m span retain the same dimensions as the original mesh.
    const arc = row * Math.PI * .5;
    const radius = .46 + Math.sin(arc) * 5.44;
    const billow = Math.pow(Math.sin(angle * 12), 2);
    const fold = Math.sin(row * Math.PI) * billow;
    return [radius - fold * .045, 26 - 1.22 * (1 - Math.cos(arc)) + fold * .12];
  });
  const band = clothSurface(4, (row, angle) => {
    const billow = Math.pow(Math.sin(angle * 12), 2);
    return [5.73 + .17 * row + Math.sin(row * Math.PI) * billow * .028, 23.35 + row * .9];
  });
  const canopyGeometry = mergeGeometries([disk, band], false);
  disk.dispose(); band.dispose();
  if (!canopyGeometry) throw new Error('Unable to assemble InSight parachute');
  const canopyMesh = new THREE.Mesh(geo(canopyGeometry), cloth);
  canopyMesh.name = 'Vented cloth disk and separated skirt band';
  canopyGeometry.computeBoundingSphere();
  if (canopyGeometry.boundingSphere) canopyGeometry.boundingSphere.radius += .04;
  parachute.add(canopyMesh);

  const cords: THREE.BufferGeometry[] = [];
  const start = new THREE.Vector3(), end = new THREE.Vector3();
  const direction = new THREE.Vector3(), midpoint = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), rotation = new THREE.Quaternion();
  const cord = (from: THREE.Vector3, to: THREE.Vector3, radius: number) => {
    direction.subVectors(to, from);
    const length = direction.length();
    rotation.setFromUnitVectors(up, direction.multiplyScalar(1 / length));
    midpoint.addVectors(from, to).multiplyScalar(.5);
    cords.push(new THREE.CylinderGeometry(radius, radius, length, 5, 1, true)
      .applyQuaternion(rotation).translate(midpoint.x, midpoint.y, midpoint.z));
  };
  for (let index = 0; index < 24; index++) {
    const angle = index / 24 * Math.PI * 2, x = Math.cos(angle), z = Math.sin(angle);
    // Each cord ends on the real skirt edge; short load tapes span the gap.
    start.set(x * .12, 0, z * .12); end.set(x * 5.73, 23.35, z * 5.73);
    cord(start, end, .010);
    start.set(x * 5.73, 23.35, z * 5.73); end.set(x * 5.90, 24.78, z * 5.90);
    cord(start, end, .012);
  }
  const cordGeometry = mergeGeometries(cords, false);
  cords.forEach(part => part.dispose());
  if (!cordGeometry) throw new Error('Unable to assemble InSight suspension lines');
  const suspension = new THREE.Mesh(geo(cordGeometry), ropeMaterial);
  suspension.name = '24 suspension lines and gap load tapes';
  parachute.add(suspension);

  // Two thin 3-D density shells: the compressed bow shock ahead of the
  // shield and a dilute shear wake flowing around, then behind, the capsule.
  // They occupy a fixed 3 m envelope; turbulence changes density, not scale.
  const plasmaMaterial = (wake: boolean) => mat(new THREE.ShaderMaterial({
    uniforms: { uHeat: heatIntensity, uEntryTime: airflowTime, uWake: { value: wake ? 1 : 0 } },
    transparent: true, depthWrite: false, side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vEntryNormal; varying vec3 vEntryView; varying vec3 vEntryPosition; varying vec2 vEntryUv;
      void main() {
        vec4 entryView = modelViewMatrix * vec4(position, 1.0);
        vEntryView = -entryView.xyz;
        vEntryNormal = normalize(normalMatrix * normal);
        vEntryPosition = position; vEntryUv = uv;
        gl_Position = projectionMatrix * entryView;
      }`,
    fragmentShader: `uniform float uHeat; uniform float uEntryTime; uniform float uWake;
      varying vec3 vEntryNormal; varying vec3 vEntryView; varying vec3 vEntryPosition; varying vec2 vEntryUv;
      float entryHash(vec3 p) {
        p = fract(p * .1031); p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float entryNoise(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(entryHash(i), entryHash(i + vec3(1,0,0)), f.x),
          mix(entryHash(i + vec3(0,1,0)), entryHash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(entryHash(i + vec3(0,0,1)), entryHash(i + vec3(1,0,1)), f.x),
          mix(entryHash(i + vec3(0,1,1)), entryHash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        float entryFacing = abs(dot(normalize(vEntryNormal), normalize(vEntryView)));
        float entryRim = pow(1.0 - entryFacing, 3.5);
        vec3 flowPosition = vEntryPosition * vec3(5.1, 2.2, 5.1) - vec3(0, uEntryTime * .40, 0);
        float fineFootprint = max(length(dFdx(flowPosition)), length(dFdy(flowPosition))) * 2.13;
        float fineNoise = mix(entryNoise(flowPosition * 2.13 + 7.2), .5, smoothstep(.35, 1.0, fineFootprint));
        float turbulence = entryNoise(flowPosition) * .67 + fineNoise * .33;
        float shoulder = smoothstep(.68, 1.40, length(vEntryPosition.xz));
        float bowFade = 1.0 - smoothstep(.72, 1.0, vEntryUv.y);
        float wakeFade = smoothstep(0.0, .12, vEntryUv.y) * pow(1.0 - vEntryUv.y, 1.55);
        float bowDensity = (.012 + entryRim * .38 + shoulder * .035) * (.72 + turbulence * .28) * bowFade;
        float wakeDensity = (.006 + entryRim * .105) * smoothstep(.32, .80, turbulence) * wakeFade;
        float energy = mix(bowDensity, wakeDensity, uWake) * pow(uHeat, 1.15);
        vec3 hotColor = mix(vec3(1.2, .25, .09), vec3(1.6, .68, .30), shoulder * (1.0 - uWake * .65));
        gl_FragColor = vec4(hotColor, energy);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const boundaryProfile = [[0, -.98], [.2, -.967], [.4, -.923], [.6, -.852],
    [.8, -.759], [1.0, -.645], [1.20, -.513], [1.38, -.373], [1.47, -.20], [1.50, -.06]];
  const heatMesh = new THREE.Mesh(geo(new THREE.LatheGeometry(boundaryProfile.map(([r, y]) => new THREE.Vector2(r, y)), 96)), plasmaMaterial(false));
  heatMesh.name = 'Heat-shield shock-layer rim';
  heatMesh.visible = false;
  const wakeProfile = [[1.405, -.31], [1.46, -.10], [1.44, .18], [1.36, .48],
    [1.25, .80], [1.12, 1.13], [.96, 1.47], [.80, 1.82], [.63, 2.20]];
  const wakeMesh = new THREE.Mesh(geo(new THREE.LatheGeometry(wakeProfile.map(([r, y]) => new THREE.Vector2(r, y)), 96)), plasmaMaterial(true));
  wakeMesh.name = 'Dilute plasma wake behind aeroshell';
  wakeMesh.visible = false;
  cruise.heatShield.add(heatMesh, wakeMesh);

  // Warm only the ablator's exposed shoulder. Preserve its existing grain
  // shader and avoid an emissive material over the entire white backshell.
  const ablator = cruise.heatShield.material as THREE.MeshStandardMaterial;
  const prepareAblator = ablator.onBeforeCompile, ablatorKey = ablator.customProgramCacheKey();
  ablator.onBeforeCompile = (shader, renderer) => {
    prepareAblator.call(ablator, shader, renderer);
    shader.uniforms.uAblatorHeat = heatIntensity;
    shader.fragmentShader = `uniform float uAblatorHeat;\n${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float ablatorShoulder = smoothstep(.85, 1.32, length(vCruisePosition.xz));
      totalEmissiveRadiance += vec3(1.0, .16, .015) * (.025 + ablatorShoulder * .18) * uAblatorHeat;
    `);
  };
  ablator.customProgramCacheKey = () => `${ablatorKey}-entry-heated-shoulder-v1`;

  const nonnegative = (seconds: number) => Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return {
    group, cruise, landerMount,
    update(state: EntryVehicleState) {
      if (disposed) return;
      const cruiseSeconds = nonnegative(state.cruise);
      const shieldSeconds = nonnegative(state.shield);
      const backshellSeconds = nonnegative(state.backshell);
      // Separation springs impart small velocities. Parts continue moving
      // out of view without shrink-away tricks or nearby visibility pops.
      cruise.cruiseStage.position.set(.12 * cruiseSeconds, cruiseSeconds, -.08 * cruiseSeconds);
      cruise.cruiseStage.rotation.set(.015 * cruiseSeconds, 0, .025 * cruiseSeconds);
      cruise.heatShield.position.set(.08 * shieldSeconds, -2 * shieldSeconds - 1.855 * shieldSeconds * shieldSeconds, .05 * shieldSeconds);
      cruise.heatShield.rotation.set(.03 * shieldSeconds, 0, .045 * shieldSeconds);
      cruise.backShell.position.set(-.08 * backshellSeconds, 1.25 * backshellSeconds + .3 * backshellSeconds * backshellSeconds, .12 * backshellSeconds);
      cruise.backShell.rotation.set(0, 0, -.007 * backshellSeconds);
      landerMount.visible = state.backshell >= 0;

      // Release belongs to the lander; its detached backshell retains the
      // inflated parachute and continues braking instead of vanishing.
      const inflation = state.backshell >= 0 ? 1 : THREE.MathUtils.clamp(state.canopy, 0, 1);
      airflowTime.value = Number.isFinite(state.time) ? state.time! : 0;
      clothInflation.value = inflation;
      const extension = THREE.MathUtils.smoothstep(inflation, 0, .25);
      const opening = .025 + .975 * THREE.MathUtils.smoothstep(inflation, .18, 1);
      parachute.visible = inflation > 0;
      // The larger payload fairing doesn't change the canopy or line length.
      parachute.scale.set(opening, .001 + extension * .999, opening).divideScalar(shellScale);
      heatIntensity.value = state.shield < 0 ? THREE.MathUtils.clamp(state.heat, 0, 1) : 0;
      heatMesh.visible = heatIntensity.value > 0;
      wakeMesh.visible = heatIntensity.value > 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      // The caller owns any detailed lander attached to landerMount. Never
      // traverse or dispose its geometry, materials, bitmap or asset lease.
      landerMount.clear();
      parachute.removeFromParent(); heatMesh.removeFromParent(); wakeMesh.removeFromParent();
      cruise.dispose();
      geometries.forEach(value => value.dispose());
      materials.forEach(value => value.dispose());
      geometries.clear(); materials.clear(); parachute.clear(); group.clear();
    },
  };
}
