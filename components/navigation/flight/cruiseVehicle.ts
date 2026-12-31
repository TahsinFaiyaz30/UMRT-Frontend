import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Lightweight reconstruction of InSight's *cruise* configuration, with the
 * stowed lander entirely inside its aeroshell. This is generated geometry,
 * not the NASA landed-configuration asset or an engineering CAD model.
 *
 * NASA/JPL-Caltech/Lockheed Martin Space references:
 * https://www.jpl.nasa.gov/news/press_kits/insight/launch/mission/spacecraft/
 * https://www.jpl.nasa.gov/news/press_kits/insight/launch/facts/
 * https://science.nasa.gov/resource/insights-navigation-tools/
 *
 * Published dimensions: 2.64 m aeroshell, 3.40 m wing span, 1.76 m height.
 * Local axes: Y up, heat shield toward -Y, fixed solar wings along +/-X.
 * Unseparated bounds: X +/-1.70, Z +/-1.32, Y -0.82..0.94 metres.
 * All geometry is synchronous and owned here: no fetch, textures or PMREM.
 */
export function createCruiseVehicle() {
  const group = new THREE.Group();
  group.name = 'InSight enclosed cruise vehicle';
  const aeroshell = new THREE.Group();
  aeroshell.name = 'InSight backshell and ablative heat shield';
  const backShell = new THREE.Group();
  backShell.name = 'InSight intact backshell';
  aeroshell.add(backShell);
  const cruiseStage = new THREE.Group();
  cruiseStage.name = 'InSight fixed-wing cruise stage';
  group.add(aeroshell, cruiseStage);

  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const instances: THREE.InstancedMesh[] = [];
  let disposed = false;
  const ownGeometry = <T extends THREE.BufferGeometry>(value: T): T => { geometries.add(value); return value; };
  const ownMaterial = <T extends THREE.Material>(value: T): T => { materials.add(value); return value; };
  const metal = ownMaterial(new THREE.MeshStandardMaterial({ color: '#bcc0c3', metalness: .72, roughness: .36 }));
  const dark = ownMaterial(new THREE.MeshStandardMaterial({ color: '#101721', metalness: .22, roughness: .6 }));

  // Details use the pixel footprint in object space, fading to their mean
  // before becoming subpixel. This keeps seams, foil and cells stable while
  // the camera pulls away, without textures or extra geometry/draw calls.
  const patterned = (parameters: THREE.MeshStandardMaterialParameters, detail: string, key: string) => {
    const material = ownMaterial(new THREE.MeshStandardMaterial(parameters));
    material.onBeforeCompile = shader => {
      shader.vertexShader = `varying vec3 vCruisePosition;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvCruisePosition = position;',
      );
      shader.fragmentShader = `varying vec3 vCruisePosition;
        float cruiseWave(float phase) {
          float footprint = max(abs(dFdx(phase)), abs(dFdy(phase)));
          return sin(phase) * (1.0 - smoothstep(.65, 3.14159265, footprint));
        }
        float cruiseSeam(float coordinate, float width) {
          float footprint = max(fwidth(coordinate), .0001);
          float distanceToSeam = abs(fract(coordinate + .5) - .5);
          float line = 1.0 - smoothstep(width, width + footprint, distanceToSeam);
          return mix(line, min(1.0, width * 2.0), smoothstep(.18, .6, footprint));
        }
        ${shader.fragmentShader}`.replace(
        '#include <color_fragment>', `#include <color_fragment>\nfloat cruiseHeight = 0.0; float cruiseRoughness = 0.0;\n${detail}`,
      ).replace(
        '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + cruiseRoughness, .12, 1.0);',
      ).replace(
        '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 cruiseDx = dFdx(-vViewPosition), cruiseDy = dFdy(-vViewPosition);
          vec3 cruiseR1 = cross(cruiseDy, normal), cruiseR2 = cross(normal, cruiseDx);
          float cruiseDet = dot(cruiseDx, cruiseR1) * faceDirection;
          vec3 cruiseGradient = dFdx(cruiseHeight) * cruiseR1 + dFdy(cruiseHeight) * cruiseR2;
          normal = normalize(normal - sign(cruiseDet) * cruiseGradient / max(abs(cruiseDet), 1e-10));
        `,
      );
    };
    material.customProgramCacheKey = () => key;
    return material;
  };
  const shellMaterial = patterned({ color: '#e3ded0', roughness: .86, metalness: .015 }, `
    float angle = atan(vCruisePosition.z, vCruisePosition.x);
    float sector = (angle + 3.14159265) * 1.9098593;
    float seam = cruiseSeam(sector, .008);
    float tape = cruiseSeam(sector, .038);
    float weave = cruiseWave(vCruisePosition.x * 263.0) * cruiseWave(vCruisePosition.z * 277.0);
    float blanket = cruiseWave(angle * 24.0 + vCruisePosition.y * 7.0);
    diffuseColor.rgb *= 1.0 - seam * .13 - tape * .028 + weave * .008 + blanket * .014;
    cruiseHeight = blanket * .00065 - seam * .00035;
    cruiseRoughness = tape * .045 + weave * .025;
  `, 'insight-cruise-backshell-v2');
  const heatMaterial = patterned({ color: '#3a3029', roughness: .94, metalness: .02 }, `
    float grain = cruiseWave(vCruisePosition.x * 289.0) * cruiseWave(vCruisePosition.z * 317.0);
    float composite = cruiseWave(dot(vCruisePosition.xz, vec2(19.0, 27.0)))
      * cruiseWave(dot(vCruisePosition.xz, vec2(-31.0, 17.0)));
    float radius = length(vCruisePosition.xz);
    diffuseColor.rgb *= .96 + grain * .018 + composite * .055 + smoothstep(.25, 1.32, radius) * .10;
    cruiseHeight = composite * .0004;
    cruiseRoughness = grain * .025;
  `, 'insight-cruise-ablator-v2');
  const foilMaterial = patterned({ color: '#c3a66b', metalness: .78, roughness: .48 }, `
    float folds = cruiseWave(dot(vCruisePosition, vec3(47.0, 61.0, 29.0)))
      * cruiseWave(dot(vCruisePosition, vec3(-33.0, 43.0, 57.0)));
    float creases = cruiseWave(dot(vCruisePosition, vec3(121.0, -97.0, 83.0)));
    float joint = cruiseSeam((atan(vCruisePosition.z, vCruisePosition.x) + 3.14159265) * 1.2732395, .017);
    diffuseColor.rgb *= .95 + .07 * folds - joint * .12;
    cruiseHeight = folds * .0014 + creases * .00022 - joint * .0004;
    cruiseRoughness = folds * .11 + joint * .12;
  `, 'insight-cruise-insulation-v2');
  const solarMaterial = patterned({ color: '#243a52', metalness: .48, roughness: .32, side: THREE.DoubleSide }, `
    vec2 cell = vCruisePosition.xz / vec2(0.075, 0.058);
    vec2 aa = max(fwidth(cell), vec2(0.002));
    float cellMask = (1.0 - cruiseSeam(cell.x, .035)) * (1.0 - cruiseSeam(cell.y, .055));
    float variation = fract(sin(dot(floor(cell), vec2(127.1, 311.7))) * 43758.5453);
    variation = mix(variation, .5, smoothstep(.22, .7, max(aa.x, aa.y)));
    float trace = max(cruiseSeam(cell.y - .333, .005), cruiseSeam(cell.y - .667, .005));
    vec3 silicon = diffuseColor.rgb * (.86 + variation * .24);
    silicon = mix(silicon, vec3(.18, .20, .22), trace * .55);
    diffuseColor.rgb = mix(vec3(.07, .08, .09), silicon, cellMask);
    cruiseRoughness = (1.0 - cellMask) * .21 + (variation - .5) * .055;
  `, 'insight-cruise-photovoltaic-v3');

  const add = (parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, name: string) => {
    const mesh = new THREE.Mesh(ownGeometry(geometry), material);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  };
  // Merge transient construction primitives immediately; only final buffers
  // remain retained. Each batch becomes one draw regardless of part count.
  const batch = (parent: THREE.Group, parts: THREE.BufferGeometry[], material: THREE.Material, name: string) => {
    const merged = mergeGeometries(parts, false);
    parts.forEach(part => part.dispose());
    if (!merged) throw new Error(`Unable to assemble ${name}`);
    return add(parent, merged, material, name);
  };
  const lathe = (profile: [number, number][]) => new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 128);
  const torus = (radius: number, tube: number, y: number) => new THREE.TorusGeometry(radius, tube, 8, 128).rotateX(Math.PI / 2).translate(0, y, 0);
  const box = (x: number, y: number, z: number, px: number, py: number, pz: number) => new THREE.BoxGeometry(x, y, z).translate(px, py, pz);
  const cylinder = (top: number, bottom: number, height: number, x: number, y: number, z: number) =>
    new THREE.CylinderGeometry(top, bottom, height, 48).translate(x, y, z);

  add(backShell, lathe([
    [1.317, -.291], [1.32, -.272], [1.314, -.249], [1.295, -.215],
    [1.20, -.09], [1.04, .10], [.86, .31], [.67, .53], [.54, .675],
    [.51, .70], [.475, .717], [.43, .725], [0, .725],
  ]), shellMaterial, 'Smooth insulated conical backshell');
  const heatShield = add(aeroshell, lathe([
    [0, -.82], [.13, -.817], [.26, -.803], [.39, -.777], [.52, -.737],
    [.70, -.665], [.9, -.564], [1.10, -.455], [1.27, -.351],
    [1.313, -.318], [1.32, -.293],
  ]), heatMaterial, 'Blunt conical SLA-561 heat shield');

  const shellMetal: THREE.BufferGeometry[] = [torus(1.318, .009, -.282), torus(.497, .011, .716)];
  const shellDark: THREE.BufferGeometry[] = [torus(1.313, .012, -.305), torus(.452, .012, .732)];
  // Four paired cruise-thruster ports near the widest circumference. The
  // engines belong to the enclosed lander and protrude through these ports.
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + i * Math.PI / 2;
    const transform = new THREE.Matrix4().makeRotationY(angle);
    shellDark.push(box(.25, .11, .03, 0, -.087, 1.215).applyMatrix4(transform));
    for (const offset of [-.062, .062]) {
      shellMetal.push(new THREE.CylinderGeometry(.039, .019, .10, 24, 1, true)
        .rotateX(Math.PI / 2).translate(offset, -.085, 1.257).applyMatrix4(transform));
      shellDark.push(new THREE.CircleGeometry(.029, 24)
        .translate(offset, -.085, 1.309).applyMatrix4(transform));
    }
  }
  batch(backShell, shellMetal, metal, 'Aeroshell separation rings and thruster bells');
  batch(backShell, shellDark, dark, 'Separation seams and paired cruise thruster ports');

  const fasteners = new THREE.InstancedMesh(ownGeometry(new THREE.SphereGeometry(.008, 8, 6)), metal, 48);
  fasteners.name = 'Instanced aeroshell fasteners';
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < fasteners.count; i++) {
    const angle = i / fasteners.count * Math.PI * 2;
    matrix.makeTranslation(Math.cos(angle) * 1.317, -.278, Math.sin(angle) * 1.317);
    fasteners.setMatrixAt(i, matrix);
  }
  fasteners.instanceMatrix.needsUpdate = true;
  fasteners.computeBoundingSphere();
  instances.push(fasteners); backShell.add(fasteners);

  // Both fixed wings fit inside the launch fairing already extended. Their
  // clipped corners and central silver cover follow NASA's navigation view.
  const wing = (sign: number, inset: number, y: number) => {
    const shape = new THREE.Shape();
    const outline = [[.36, -.35], [.51, -.605], [1.54, -.605], [1.70, -.46],
      [1.70, .46], [1.54, .605], [.51, .605], [.36, .35]];
    outline.forEach(([x, z], index) => {
      const px = x + (x > 1 ? -inset : inset), pz = z - Math.sign(z) * inset;
      if (index === 0) shape.moveTo(px, pz); else shape.lineTo(px, pz);
    });
    shape.closePath();
    const geometry = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    if (sign < 0) geometry.rotateY(Math.PI);
    return geometry.translate(0, y, 0);
  };
  batch(cruiseStage, [wing(1, 0, .841), wing(-1, 0, .841)],
    ownMaterial(new THREE.MeshStandardMaterial({ color: '#85878b', metalness: .58, roughness: .43, side: THREE.DoubleSide })),
    'Two fixed solar wing substrates');
  batch(cruiseStage, [wing(1, .023, .844), wing(-1, .023, .844)], solarMaterial, 'Procedural photovoltaic cells');
  add(cruiseStage, cylinder(.464, .464, .139, 0, .800, 0), foilMaterial, 'Insulated cruise-stage cylinder');

  const cruiseMetal: THREE.BufferGeometry[] = [
    cylinder(.475, .475, .018, 0, .878, 0), torus(.473, .009, .889),
    cylinder(.473, .473, .013, 0, .735, 0),
    box(2.76, .018, .035, 0, .826, .28), box(2.76, .018, .035, 0, .826, -.28),
  ];
  const cruiseDark: THREE.BufferGeometry[] = [torus(.469, .006, .864)];
  // Medium-gain horn and two canted star-tracker barrels beside the deck.
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * .16, z = .43 + (i === 1 ? .08 : 0);
    const radius = i === 1 ? .067 : .049;
    cruiseMetal.push(new THREE.CylinderGeometry(radius, .027, .13, 32, 1, true)
      .rotateX(Math.PI / 2 - .13).translate(x, .825, z));
    cruiseDark.push(new THREE.CircleGeometry(radius * .82, 32)
      .rotateX(-.13).translate(x, .833, z + .064));
  }
  // Low-gain antenna fittings and compact Sun-sensor heads.
  for (const sign of [-1, 1]) {
    cruiseMetal.push(cylinder(.025, .025, .045, sign * .17, .908, -.13));
    cruiseMetal.push(cylinder(.042, .042, .009, sign * .17, .935, -.13));
    cruiseMetal.push(box(.10, .043, .075, sign * .53, .874, -.22));
    cruiseDark.push(box(.074, .008, .053, sign * .53, .899, -.22));
  }
  batch(cruiseStage, cruiseMetal, metal, 'Cruise deck, antenna hardware and wing supports');
  batch(cruiseStage, cruiseDark, dark, 'Star trackers and Sun sensors');

  return {
    group, aeroshell, cruiseStage, backShell, heatShield,
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      instances.forEach(instance => instance.dispose());
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      geometries.clear(); materials.clear(); instances.length = 0;
      backShell.clear(); aeroshell.clear(); cruiseStage.clear(); group.clear();
    },
  };
}
