import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { detectQuality } from '@/lib/performance';

export const names = ['AURION', 'AXIOS', 'YGGDRASIL', 'TELOS', 'TELOS 2', 'MAVEN'] as const;
export type Rover = (typeof names)[number];
type Point = [number, number, number];
type Specs = {
  axles: number[];
  track: number;
  radius: number;
  body: Point;
  width: number;
  arm: [Point, Point, Point, Point];
  scale: number;
};
export const fleet: Record<Rover, Specs> = {
  AURION: {
    axles: [-0.579, 0.277],
    track: 0.302,
    radius: 0.15,
    body: [-0.176, 0.404, 0],
    width: 0.562,
    arm: [
      [-0.268, 0.542, 0.012],
      [0.133, 0.723, 0.018],
      [0.456, 0.417, 0.071],
      [0.653, 0.226, 0.072],
    ],
    scale: 2.48,
  },
  AXIOS: {
    axles: [-0.682, -0.287, 0.108],
    track: 0.339,
    radius: 0.124,
    body: [-0.48, 0.471, 0],
    width: 0.487,
    arm: [
      [-0.1, 0.596, 0.007],
      [0.083, 0.825, 0.007],
      [0.408, 0.84, 0.007],
      [0.785, 0.843, 0.002],
    ],
    scale: 2.28,
  },
  YGGDRASIL: {
    axles: [-0.497, -0.096, 0.287],
    track: 0.339,
    radius: 0.124,
    body: [-0.261, 0.61, 0],
    width: 0.473,
    arm: [
      [0.014, 0.655, 0.007],
      [0.06, 0.94, 0.007],
      [0.364, 1.145, 0.007],
      [0.627, 1.278, 0.007],
    ],
    scale: 1.98,
  },
  TELOS: {
    axles: [-0.545, -0.19, 0.15],
    track: 0.335,
    radius: 0.133,
    body: [-0.246, 0.571, -0.021],
    width: 0.482,
    arm: [
      [-0.093, 0.595, -0.02],
      [0.017, 0.89, -0.03],
      [0.316, 0.88, -0.05],
      [0.656, 0.847, -0.075],
    ],
    scale: 2.42,
  },
  'TELOS 2': {
    axles: [-0.574, -0.228, 0.125],
    track: 0.313,
    radius: 0.137,
    body: [-0.286, 0.59, -0.013],
    width: 0.473,
    arm: [
      [-0.119, 0.605, -0.016],
      [0.022, 0.91, -0.016],
      [0.404, 0.805, -0.016],
      [0.665, 0.748, -0.011],
    ],
    scale: 2.1,
  },
  MAVEN: {
    axles: [-0.414, -0.019, 0.41],
    track: 0.304,
    radius: 0.106,
    body: [0.072, 0.552, 0.002],
    width: 0.47,
    arm: [
      [0.34, 0.65, 0],
      [0.555, 0.862, 0],
      [0.792, 0.776, 0],
      [0.995, 0.748, 0],
    ],
    scale: 2.48,
  },
};

export function liteModel() {
  return detectQuality() !== 'high' || window.matchMedia('(pointer: coarse)').matches || innerWidth < 760;
}
export const roverSlug = (name: string) => name.toLowerCase().replaceAll(' ', '');
export function modelUrl(name: string, lite = liteModel()) {
  return '/models/rovers/' + roverSlug(name) + (lite ? '-lite' : '') + '.glb?v=grip10';
}

export function release(root: T.Object3D) {
  const resources = new Set<{ dispose: () => void }>();
  root.traverse((part) => {
    if (part instanceof T.SpotLight) resources.add(part);
    if (!(part instanceof T.Mesh)) return;
    resources.add(part.geometry);
    if (part instanceof T.InstancedMesh) resources.add(part);
    for (const mat of Array.isArray(part.material) ? part.material : [part.material]) {
      resources.add(mat);
      if (mat.map) resources.add(mat.map);
    }
  });
  root.removeFromParent();
  resources.forEach((r) => r.dispose());
}

// Reconstruct surface detail missing from the CAD exports. The material follows
// each part in local space, including when a wheel turns or the arm unfolds.
function coat(mat: T.MeshStandardMaterial) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 vPart;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
   #include <begin_vertex>
   vPart = position * vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz));
  `,
      );
    shader.fragmentShader =
      'varying vec3 vPart;\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
   #include <roughnessmap_fragment>
   vec2 weaveUV=vec2(vPart.x+vPart.z,vPart.y+vPart.z*.5);
   vec2 weave=sin(vec2(weaveUV.x+weaveUV.y,weaveUV.x-weaveUV.y)*590.);
   float twill=weave.x*weave.y;
   vec3 grain=fract(floor(vPart*790.)*.1031);
   grain+=dot(grain,grain.yzx+33.33);
   float grit=fract((grain.x+grain.y)*grain.z);
   float closeup=1.-smoothstep(.001,.006,length(fwidth(vPart)));
   float carbon=1.-smoothstep(.02,.15,diffuseColor.g);
   diffuseColor.rgb*=1.+closeup*(.24*twill*carbon+.36*(grit-.5));
   roughnessFactor+=closeup*(.11*twill+.18*(grit-.5));
   vec3 speck=fract(floor(vPart*154.)*.1031);
   speck+=dot(speck,speck.yzx+33.33);
   float dust=fract((speck.x+speck.y)*speck.z);
   float rust=pow(grit,5.)*closeup*.12 + pow(dust,4.)*.032;
   roughnessFactor=clamp(roughnessFactor+.16*(dust-.35),.25,.95);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.124,.048),rust);
  `,
      );
  };
}

// Small removable details based on the team's studio and field photographs.
function outfit(scene: T.Group, name: Rover, lite: boolean) {
  const spec = fleet[name],
    [x, y, z] = spec.body;
  const deck = scene.getObjectByName('deck')!;
  const panel = document.createElement('canvas');
  panel.width = 512;
  panel.height = 128;
  const ctx = panel.getContext('2d')!;
  ctx.fillStyle = '#15191c';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#68737a';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 506, 122);
  ctx.fillStyle = '#006a4e';
  ctx.fillRect(18, 35, 95, 58);
  ctx.beginPath();
  ctx.arc(61, 64, 19, 0, Math.PI * 2);
  ctx.fillStyle = '#f42a41';
  ctx.fill();
  ctx.fillStyle = '#f4f0e6';
  ctx.font = '900 65px Arial';
  ctx.fillText(name, 135, 87, 352);
  const tex = new T.CanvasTexture(panel);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  const decal = new T.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.31 });
  const carbon = new T.MeshStandardMaterial({ color: 0x222529, roughness: 0.39, metalness: 0.44 });
  const copper = new T.MeshStandardMaterial({ color: 0x292a2b, metalness: 0.59, roughness: 0.38 });
  const badge = new T.PlaneGeometry(0.215, 0.054);
  if (name === 'AURION') {
    // Flag patch and URC registration plate from the field-poles photo.
    ctx.fillStyle = '#08634a';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#e33340';
    ctx.beginPath();
    ctx.ellipse(241, 64, 116, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    const ui = document.createElement('canvas');
    ui.width = 256;
    ui.height = 360;
    const g = ui.getContext('2d')!;
    g.fillStyle = '#151719';
    g.fillRect(0, 0, 256, 360);
    g.fillStyle = '#e9e8db';
    g.fillRect(5, 8, 246, 92);
    g.fillRect(5, 119, 246, 106);
    g.font = 'bold 52px Arial';
    g.fillStyle = '#182631';
    g.fillText('UMRT', 50, 69);
    g.font = '900 91px Arial';
    g.fillStyle = '#be4332';
    g.fillText('URC', 30, 203);
    g.font = 'bold 48px Arial';
    g.fillStyle = '#efefe8';
    g.fillText('AURION', 27, 301);
    const map = new T.CanvasTexture(ui);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    const paint = new T.MeshStandardMaterial({ map, roughness: 0.57 });
    for (const side of [-1, 1]) {
      const stamp = new T.Mesh(new T.PlaneGeometry(0.117, 0.141), paint);
      stamp.position.set(-0.09, 0.476, 0.187 * side);
      stamp.rotation.order = 'ZXY';
      stamp.rotation.set(-Math.PI / 2, 0, -0.336, 'ZXY');
      stamp.rotateZ(-Math.PI / 2);
      deck.add(stamp);
    }
  }
  if (name === 'MAVEN' || name === 'TELOS') {
    const pole = new T.Mesh(new T.CylinderGeometry(0.004, 0.005, 0.61, 8), carbon);
    pole.position.set(-0.26, 0.891, -0.14);
    const flag = new T.PlaneGeometry(0.32, 0.207, 15, 4);
    const p = flag.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        d = 0.16 - x;
      p.setZ(i, Math.sin(37 * x + p.getY(i) * 8) * d * 0.11);
      p.setY(i, p.getY(i) - d * 0.16);
    }
    flag.computeVertexNormals();
    const fabric = document.createElement('canvas');
    fabric.width = 256;
    fabric.height = 160;
    const fc = fabric.getContext('2d')!;
    fc.fillStyle = '#00634c';
    fc.fillRect(0, 0, 256, 160);
    fc.fillStyle = '#dd3236';
    fc.beginPath();
    fc.arc(135, 80, 50, 0, Math.PI * 2);
    fc.fill();
    const cloth = new T.CanvasTexture(fabric);
    cloth.colorSpace = T.SRGBColorSpace;
    const banner = new T.Mesh(
      flag,
      new T.MeshStandardMaterial({ map: cloth, roughness: 1, side: T.DoubleSide }),
    );
    banner.position.set(-0.42, 1.088, -0.14);
    deck.add(banner, pole);
  }
  for (const side of [-1, 1]) {
    const plate = new T.Mesh(badge, decal);
    plate.position.set(x, y, z + side * (spec.width / 2 + 0.004));
    if (name === 'MAVEN') plate.position.z = side * 0.244;
    if (name === 'AURION') {
      plate.scale.set(0.38, 0.94, 1);
      plate.position.x = -0.286;
      plate.position.y = 0.44;
    }
    plate.rotation.y = side < 0 ? Math.PI : 0;
    deck.add(plate);
    if (name === 'MAVEN' || name === 'TELOS 2') continue;
    const h = name === 'AURION' ? 0.75 : name === 'YGGDRASIL' ? 0.71 : 0.59;
    const px = x - (name === 'AURION' ? 0.225 : 0.08),
      pz = z + side * spec.width * 0.4;
    const aerial = new T.Mesh(new T.CylinderGeometry(0.004, 0.007, h, 9), carbon);
    aerial.position.set(px, y + 0.082 + h / 2, pz);
    deck.add(aerial);
    const socket = new T.Mesh(new T.CylinderGeometry(0.009, 0.016, 0.104, 8), copper);
    socket.position.set(px, y + 0.115, pz);
    deck.add(socket);
    {
      const line = new T.CatmullRomCurve3([
        new T.Vector3(px, y + 0.11, pz),
        new T.Vector3(px - 0.048, y + 0.117, pz + side * 0.08),
        new T.Vector3(px - 0.042, y - 0.07, pz + side * 0.116),
        new T.Vector3(x + 0.045, y - 0.09, pz + side * 0.101),
        new T.Vector3(x + 0.12, y - 0.037, pz),
      ]);
      deck.add(new T.Mesh(new T.TubeGeometry(line, lite ? 12 : 28, 0.005, 6, false), carbon));
    }
  }
  if (name === 'TELOS 2') carbon.dispose();
  if (name === 'MAVEN' || name === 'TELOS 2') {
    copper.dispose();
  }
}

export async function loadRover(name: Rover, signal: AbortSignal, lite = liteModel()) {
  const response = await fetch(modelUrl(name, lite), { signal, cache: 'force-cache' });
  if (!response.ok) throw Error('Could not fetch ' + name);
  const buffer = await response.arrayBuffer();
  signal.throwIfAborted();
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, '');
  if (signal.aborted) {
    release(scene);
    signal.throwIfAborted();
  }
  scene.traverse((part) => {
    if (part instanceof T.Mesh) {
      part.castShadow = part.receiveShadow = true;
      part.material.flatShading = true;
      coat(part.material);
    }
  });
  outfit(scene, name, lite);
  return scene;
}
