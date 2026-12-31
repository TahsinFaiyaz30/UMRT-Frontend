import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

type XYZ = [number, number, number];
type Finish = T.MeshStandardMaterial;
const tau = 2 * Math.PI;
const point = (p: XYZ) => new T.Vector3(...p);
const zero: XYZ = [0, 0, 0];

// Assemble repeated fasteners, tire ribs and other identical parts in one draw per finish.
function workshop() {
  const root = new T.Group();
  const batches = new Map<string, { g: T.BufferGeometry; m: Finish; matrices: T.Matrix4[] }>();
  const cube = new T.BoxGeometry(),
    turned = new T.CylinderGeometry(1, 1, 1, 24),
    hex = new T.CylinderGeometry(1, 1, 1, 6);
  const plate = new RoundedBoxGeometry(1, 1, 1, 1, 0.055);
  function part(g: T.BufferGeometry, m: Finish, p: XYZ, s: XYZ, q: XYZ | T.Quaternion = zero) {
    const key = g.uuid + m.uuid;
    if (!batches.has(key)) batches.set(key, { g, m, matrices: [] });
    batches
      .get(key)!
      .matrices.push(
        new T.Matrix4().compose(
          point(p),
          q instanceof T.Quaternion ? q : new T.Quaternion().setFromEuler(new T.Euler(...q)),
          point(s),
        ),
      );
  }
  const box = (m: Finish, p: XYZ, s: XYZ, r: XYZ = zero, round = false) =>
    part(round ? plate : cube, m, p, s, r);
  const rod = (m: Finish, p: XYZ, r: number, h: number, axis: 'x' | 'y' | 'z' = 'y', bolt = false) =>
    part(
      bolt ? hex : turned,
      m,
      p,
      [r, h, r],
      axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : zero,
    );
  function link(m: Finish, a: XYZ, b: XYZ, w: number, d?: number) {
    const delta = point(b).sub(point(a));
    const mid = point(a).lerp(point(b), 0.5);
    const angle = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), delta.clone().normalize());
    part(d ? cube : turned, m, mid.toArray(), [w, delta.length(), d ?? w], angle);
  }
  function wire(m: Finish, r: number, ...p: XYZ[]) {
    const path = new T.CatmullRomCurve3(p.map(point));
    part(new T.TubeGeometry(path, p.length * 6, r, 6, false), m, zero, [1, 1, 1]);
  }
  function finish() {
    for (const { g, m, matrices } of batches.values()) {
      const mesh = new T.InstancedMesh(g, m, matrices.length);
      matrices.forEach((mat, i) => mesh.setMatrixAt(i, mat));
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
    return root;
  }
  return { box, rod, link, wire, part, finish };
}

function finish(color: number, metalness = 0.42, roughness = 0.46) {
  return new T.MeshStandardMaterial({ color, metalness, roughness });
}

function graphic(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return new T.MeshStandardMaterial({ map, roughness: 0.52, metalness: 0.06 });
}

function lettering(name: string) {
  return graphic(1024, 256, (ctx) => {
    ctx.fillStyle = '#101115';
    ctx.fillRect(0, 0, 1024, 256);
    ctx.fillStyle = '#f2ede1';
    ctx.font = 'bold 156px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(name, 512, 182, 870);
    ctx.fillStyle = '#ff5415';
    ctx.fillRect(30, 60, 9, 133);
  });
}

// Front-facing planes follow the physical attachment points and panel sizes.
export const zones = [
  { p: [-0.155, 0.429, 0.288], w: 0.25, h: 0.087, slope: 0 },
  { p: [-0.249, 0.768, 0.039], w: 0.184, h: 0.039, slope: 1.466 },
] satisfies { p: XYZ; w: number; h: number; slope: number }[];

// Find the visible artwork once per local file. Transparent padding otherwise
// makes a wide wordmark on a square canvas disappear on the smaller plates.
const bounds = new WeakMap<HTMLImageElement, [number, number, number, number]>();
function visibleBounds(logo: HTMLImageElement): [number, number, number, number] {
  const cached = bounds.get(logo);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 768 / Math.max(logo.width, logo.height));
  const w = (canvas.width = Math.max(1, Math.round(logo.width * scale)));
  const h = (canvas.height = Math.max(1, Math.round(logo.height * scale)));
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(logo, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let left = w,
    right = 0,
    top = h,
    bottom = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] < 10) continue;
      left = Math.min(x, left);
      right = Math.max(x + 1, right);
      top = Math.min(y, top);
      bottom = Math.max(y + 1, bottom);
    }
  const area: [number, number, number, number] =
    right > left
      ? [
          (left * logo.width) / w,
          (top * logo.height) / h,
          ((right - left) * logo.width) / w,
          ((bottom - top) * logo.height) / h,
        ]
      : [0, 0, logo.width, logo.height];
  bounds.set(logo, area);
  return area;
}

export function badge(zone: number, name: string, logo?: HTMLImageElement, dark = false) {
  const { w, h, p, slope } = zones[zone];
  const height = Math.round((1024 * h) / w);
  const label = graphic(1024, height, (ctx) => {
    ctx.fillStyle = dark ? '#151821' : '#faf9f5';
    ctx.fillRect(0, 0, 1024, height);
    if (logo) {
      const [u, v, width, length] = visibleBounds(logo);
      const scale = Math.min(930 / width, (height - 54) / length);
      const x = width * scale,
        y = length * scale;
      ctx.drawImage(logo, u, v, width, length, (1024 - x) / 2, (height - y) / 2, x, y);
    } else {
      const title = name.trim() || 'YOUR LOGO';
      ctx.font = '900 100px Arial';
      ctx.font =
        '900 ' + Math.round(Math.min(height * 0.49, 91000 / ctx.measureText(title).width)) + 'px Arial';
      ctx.fillStyle = dark ? '#faf9f5' : '#151821';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, 512, height * 0.54, 910);
    }
  });
  const plane = new T.Mesh(new T.PlaneGeometry(w, h), label);
  label.toneMapped = false;
  plane.position.set(...p);
  plane.rotation.z = slope;
  return plane;
}

export function buildIllustration(name: string) {
  const { box, rod, link, wire, part, finish: assemble } = workshop();
  const black = finish(0x13151a, 0.32, 0.43),
    carbon = finish(0x25282e, 0.46, 0.35),
    rim = finish(0x44484b, 0.63, 0.28);
  const silver = finish(0xb5b6b6, 0.77, 0.29),
    alloy = finish(0xdeddd5, 0.35, 0.43),
    brass = finish(0xbb7736, 0.61, 0.4);
  const wireBlack = finish(0x090a0b, 0.15, 0.6),
    orange = finish(0xff4b08, 0.08, 0.49);
  const glass = finish(0x192a44, 0.36, 0.1),
    lens = finish(0x4b6e94, 0.48, 0.07);
  const plate = new T.PlaneGeometry(1, 1);
  const label = lettering(name);
  function optics(x: number, y: number, z: number, r: number) {
    rod(black, [x, y, z], r, 0.037, 'x');
    rod(rim, [x + 0.021, y, z], r * 0.86, 0.01, 'x');
    rod(glass, [x + 0.028, y, z], r * 0.71, 0.007, 'x');
    rod(lens, [x + 0.033, y + 0.004, z - 0.004], r * 0.32, 0.004, 'x');
  }
  if (name === 'MAARC' || name === 'ICARUS') {
    // The two aerial assistants use different airframes, with one rotor per boom.
    box(carbon, [0, 0.26, 0], [0.37, 0.11, 0.215], zero, true);
    box(alloy, [0, 0.324, 0], [0.265, 0.037, 0.196], zero, true);
    box(black, [0, 0.36, 0], [0.21, 0.05, 0.154], zero, true);
    for (const k of [-1, 1]) {
      part(plate, label, [0, 0.263, k * 0.109], [0.27, 0.067, 1], [0, k < 0 ? Math.PI : 0, 0]);
      link(black, [-0.16, 0.3, 0.072 * k], [-0.278, 0.475, 0.095 * k], 0.007);
      rod(silver, [0.11, 0.173, 0.018 * k], 0.015, 0.087);
      link(black, [-0.235, 0.011, k * 0.149], [0.25, 0.011, k * 0.149], 0.011);
      for (const j of [-1, 1]) {
        link(black, [j * 0.07, 0.24, k * 0.085], [j * 0.163, 0.011, k * 0.149], 0.011);
      }
    }
    const motors = name === 'ICARUS' ? 6 : 4;
    const radius = motors === 6 ? 0.53 : 0.495;
    const length = motors === 6 ? 0.46 : 0.54;
    for (let i = 0; i < motors; i++) {
      const azimuth = ((i + 0.5) * tau) / motors;
      const x = radius * Math.cos(azimuth),
        z = radius * Math.sin(azimuth);
      link(carbon, [0, 0.24, 0], [x, 0.27, z], 0.027);
      link(silver, [x * 0.34, 0.276, z * 0.27], [x, 0.28, z], 0.009);
      rod(black, [x, 0.272, z], 0.048, 0.078);
      rod(orange, [x, 0.274, z], 0.049, 0.023);
      rod(rim, [x, 0.323, z], 0.035, 0.043);
      rod(silver, [x, 0.351, z], 0.011, 0.017);
      const angle: XYZ = [i % 2 ? -0.1 : 0.1, 1.27 - azimuth, 0];
      const center: XYZ = [x, 0.345, z];
      box(black, center, [length, 0.009, 0.038], angle, true);
      for (const d of [-1, 1]) {
        const tip = new T.Vector3(length * 0.45 * d, 0, 0)
          .applyEuler(new T.Euler(...angle))
          .add(point(center));
        box(orange, tip.toArray(), [0.013, 0.01, 0.038], angle);
      }
      for (let j = 0; j < 12; j++) {
        const a = (tau * j) / 12;
        box(
          black,
          [x + 0.035 * Math.sin(a), 0.322, z + 0.035 * Math.cos(a)],
          [0.006, 0.027, 0.002],
          [0, a, 0],
        );
      }
    }
    box(black, [0.125, 0.128, 0], [0.112, 0.08, 0.111], zero, true);
    if (name === 'MAARC') {
      rod(black, [0.125, 0.077, 0], 0.041, 0.035);
      rod(glass, [0.125, 0.058, 0], 0.032, 0.005);
    } else optics(0.182, 0.127, 0, 0.038);
    return assemble();
  }

  // Standalone cutaway for the soil laboratory lesson.
  box(carbon, [0.21, 0.04, 0], [1.42, 0.08, 0.9], zero, true);
  box(alloy, [0.21, 0.09, 0], [1.36, 0.023, 0.84], zero, true);
  for (const x of [-0.1, 0.32])
    for (const z of [-0.259, 0.259]) {
      rod(rim, [x, 0.431, z], 0.028, 0.673);
      rod(silver, [x, 0.117, z], 0.049, 0.04);
      rod(silver, [x, 0.747, z], 0.049, 0.053);
    }
  box(black, [0.11, 0.36, 0], [0.414, 0.45, 0.51], zero, true);
  part(plate, label, [0.11, 0.409, 0.256], [0.29, 0.068, 1]);
  box(alloy, [0.116, 0.86, 0], [0.508, 0.176, 0.6], zero, true);
  rod(black, [0.11, 0.975, 0.098], 0.187, 0.059);
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12,
      x = 0.11 + Math.cos(a) * 0.15,
      z = 0.098 + Math.sin(a) * 0.15;
    rod(rim, [x, 1.012, z], 0.029, 0.022);
    rod(silver, [x, 1.064, z], 0.024, 0.124);
    rod(black, [x, 1.122, z], 0.026, 0.01);
    rod(orange, [x, 1.134, z], 0.026, 0.017);
    rod(alloy, [x, 1.143, z], 0.017, 0.003);
    rod(rim, [x, 1.146, z], 0.006, 0.003, 'y', true);
  }
  rod(rim, [0.11, 1.068, 0.098], 0.071, 0.122);
  rod(black, [0.11, 1.132, 0.098], 0.061, 0.009);
  rod(silver, [0.11, 1.14, 0.098], 0.022, 0.008, 'y', true);
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6;
    rod(silver, [0.11 + 0.048 * Math.cos(a), 1.137, 0.098 + 0.048 * Math.sin(a)], 0.005, 0.004, 'y', true);
  }
  for (const x of [-0.115, 0.344])
    for (const z of [-0.27, 0.27]) rod(rim, [x, 0.951, z], 0.009, 0.008, 'y', true);
  part(plate, lettering('UMRT'), [0.11, 0.86, 0.302], [0.255, 0.066, 1]);
  for (const z of [-0.116, 0.116]) {
    link(silver, [0.256, 0.819, z], [0.759, 0.819, z], 0.046, 0.046);
    rod(silver, [0.758, 0.813, z], 0.016, 0.813);
  }
  box(carbon, [0.758, 1.206, 0], [0.184, 0.077, 0.316], zero, true);
  box(rim, [0.758, 0.405, 0], [0.129, 0.039, 0.281], zero, true);
  rod(black, [0.758, 0.432, 0], 0.064, 0.02);
  for (const z of [-0.116, 0.116])
    for (const y of [0.405, 0.817, 1.206]) rod(black, [0.758, y, z], 0.028, 0.094);
  rod(black, [0.758, 1.083, 0], 0.072, 0.204);
  rod(brass, [0.758, 0.938, 0], 0.044, 0.093);
  rod(silver, [0.758, 0.498, 0], 0.024, 0.79);
  const spiral = Array.from({ length: 150 }, (_, i): XYZ => [
    0.758 + 0.048 * Math.cos(i * 0.39),
    0.109 + 0.0045 * i,
    0.048 * Math.sin(i * 0.39),
  ]);
  wire(rim, 0.013, ...spiral);
  wire(orange, 0.009, [0.14, 0.93, -0.24], [0.452, 1.335, -0.17], [0.758, 1.22, 0]);
  return assemble();
}
