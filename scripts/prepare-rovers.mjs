// Run manually after changing a source export. No source models are served by Next.
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as T from 'three';
import { addFittings } from './rover-fittings.mjs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// GLTFExporter uses this subset of the browser FileReader API.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

// All six CAD exports are static. Point the manipulator down +X and put the tyres on Y=0.
const exports = [
  ['Aurion', 'aurion', 0],
  ['Axios', 'axios', 2.18],
  ['Yddrasil', 'yggdrasil', Math.PI / 2 + 0.073],
  ['Telos', 'telos', Math.PI / 2],
  ['Telos 2', 'telos2', Math.PI / 2],
  ['Maven', 'maven', -0.705],
];

function level(mesh) {
  mesh.center();
  // Resolve small roll/pitch offsets from the lowest contact in each corner.
  // Keep the wheel assemblies rigid, including any turn of a steerable wheel.
  const p = mesh.getAttribute('position');
  for (let i = 0; i < 7; i++) {
    const feet = Array.from({ length: 4 }, () => new T.Vector3(0, Infinity, 0));
    for (let j = 0; j < p.count; j++) {
      const foot = feet[Number(p.getX(j) > -0.08) + 2 * Number(p.getZ(j) > 0)];
      if (p.getY(j) < foot.y) foot.fromBufferAttribute(p, j);
    }
    if (feet.some((foot) => !Number.isFinite(foot.y))) throw new Error('Cannot locate all wheel contacts');
    const [a, b, c, d] = feet;
    mesh.rotateX(Math.atan2(c.y - a.y + d.y - b.y, c.z - a.z + d.z - b.z));
    mesh.rotateZ(Math.atan2(a.y - b.y + c.y - d.y, b.x - a.x + d.x - c.x));
  }
  mesh.computeBoundingBox();
  const center = mesh.boundingBox.getCenter(new T.Vector3());
  mesh.translate(-center.x, -mesh.boundingBox.min.y, -center.z);
}

// These exports have no texture maps. Use separate illustrative finishes for the
// castings, tyres, linkage and body. Group faces by connectivity to avoid painting
// a stripe across a mechanism just because it shares a height with the wheels.
const axles = {
  aurion: [-0.579, 0.277],
  axios: [-0.682, -0.287, 0.108],
  yggdrasil: [-0.497, -0.096, 0.287],
  telos: [-0.545, -0.19, 0.15],
  telos2: [-0.574, -0.228, 0.125],
  maven: [-0.414, -0.019, 0.41],
};

// Part centres in the levelled export. Keep each island intact across a joint.
function assembly(name, x, y, z, size, tread) {
  const side = z > 0 ? 'R' : 'L';
  const axle = axles[name].findIndex((a) => Math.abs(a - x) < 0.098);
  // A wheel yoke follows suspension travel and steering, without spinning
  // around the tire. MAVEN's tall, one-piece motor & upright was previously
  // left behind in the fixed drive group.
  if (name === 'telos2') {
    const hub = axles.telos2.findIndex((a) => Math.abs(a - x) < 0.147);
    if (
      hub >= 0 &&
      Math.abs(z) > 0.226 &&
      size.x < 0.31 &&
      y < 0.273 &&
      size.y < 0.287 &&
      Math.hypot(x - axles.telos2[hub], y - 0.137) < 0.153
    ) {
      const yoke = size.y > 0.17 && size.x < 0.172 && Math.abs(x - axles.telos2[hub]) < 0.055;
      return (
        (yoke ||
        (y > 0.189 && size.y < 0.155 && Math.abs(x - axles.telos2[hub]) < 0.052 && Math.abs(z) < 0.267)
          ? 'carrier_'
          : 'wheel_') +
        hub +
        side
      );
    }
    if (Math.abs(z) < 0.2 && x > -0.156 && y > 0.56 && size.x < 0.49) {
      return x > 0.392 ? 'hand' : x > 0.066 && y > 0.715 ? 'fore' : 'upper';
    }
  }
  if (axle >= 0 && !tread && Math.abs(z) > 0.222 && size.x < 0.156 && size.z < 0.19) {
    const hub = axles[name][axle];
    const center = Math.abs(hub - x) < 0.058;
    if (center && y < 0.31 && (size.y > 0.17 || y > 0.183) && size.y < 0.321) return 'carrier_' + axle + side;
  }
  if (tread || (axle >= 0 && y < 0.197 && Math.abs(z) > 0.26 && size.y < 0.182 && size.x < 0.18))
    return 'wheel_' + axle + side;
  if (Math.abs(z) < 0.2) {
    if (name === 'aurion' && (x > 0.384 || y > 0.524))
      return x > 0.383 ? 'hand' : x > 0.166 ? 'fore' : 'upper';
    if (name === 'axios' && y > 0.544) return x > 0.39 ? 'hand' : x > 0.066 ? 'fore' : 'upper';
    if (name === 'yggdrasil' && y > 0.626 && x > -0.08)
      return x > 0.319 ? 'hand' : y > 0.935 ? 'fore' : 'upper';
    if (name === 'telos' && y > 0.55 && size.x < 0.48 && x > -0.18)
      return x > 0.29 ? 'hand' : x > 0.103 ? 'fore' : 'upper';
  }
  if (Math.abs(z) > 0.237 && size.z < 0.26 && y < 0.575) return 'drive_' + side;
  return y > 0.405 ? 'deck' : 'frame';
}
function finishes(mesh, name) {
  const indices = mesh.index.array,
    pos = mesh.getAttribute('position');
  const parent = Int32Array.from({ length: pos.count }, (_, i) => i);
  function root(i) {
    while (i !== parent[i]) i = parent[i] = parent[parent[i]];
    return i;
  }
  for (let i = 0; i < indices.length; i += 3) {
    const first = root(indices[i]);
    parent[root(indices[i + 1])] = first;
    parent[root(indices[i + 2])] = first;
  }
  const pieces = new Map(),
    point = new T.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const id = root(i);
    if (!pieces.has(id)) pieces.set(id, new T.Box3());
    pieces.get(id).expandByPoint(point.fromBufferAttribute(pos, i));
  }
  const colors = new Map(),
    keys = new Map();
  for (const [id, box] of pieces) {
    const { x, y, z } = box.getCenter(new T.Vector3());
    const size = box.getSize(new T.Vector3());
    const span = Math.max(size.x, size.y, size.z);
    let paint = span < 0.025 ? 0xb7bdc1 : span < 0.095 ? 0x777d83 : 0x333941;
    const tread = box.min.y < 0.045 && Math.abs(z) > 0.22 && size.x > 0.18 && size.y > 0.18;
    const key = assembly(name, x, y, z, size, tread);
    let part = key;
    if (name === 'aurion' && key === 'hand' && x > 0.43 && size.y < 0.19) {
      if (x + y < 0.818 && y < 0.265) part = 'finger_left';
      if (x + y > 0.969 && x > 0.6) part = 'finger_right';
    }
    if (name === 'axios' && key === 'hand' && x > 0.681 && Math.abs(z) > 0.059)
      part = z < 0 ? 'finger_left' : 'finger_right';
    // Keep each pad and its fasteners together. The two Telos exports
    // have different tool frames and close on different axes.
    if (key === 'hand') {
      if (name === 'yggdrasil' && x > 0.55 && Math.abs(z - 0.007) > 0.034)
        part = z < 0.007 ? 'finger_left' : 'finger_right';
      if (name === 'telos' && x > 0.572 && Math.abs(z + 0.074) > 0.019)
        part = z < -0.074 ? 'finger_left' : 'finger_right';
      if (name === 'telos2' && x > 0.49 && Math.abs(y - 0.76) > 0.048)
        part = y < 0.76 ? 'finger_left' : 'finger_right';
    }
    keys.set(id, part);
    if (name === 'aurion' && tread) {
      // In the field photographs the white printed ring has an open centre.
      // Retain the exported tread but omit its flat CAD end caps.
      pieces.get(id).ring = { x, y };
    }
    if (tread || (name === 'telos2' && key.startsWith('wheel_')))
      paint = {
        telos2: 0x302c2a,
        aurion: 0xc5c1b9,
        axios: 0x443d39,
        yggdrasil: 0xb95220,
        telos: 0x302b28,
        maven: 0x37322d,
      }[name];
    else if (y < 0.24) paint = span > 0.135 ? 0x292c31 : 0x878481;
    else if (size.x > 0.34 && size.z > 0.32) paint = name === 'aurion' ? 0x242930 : 0xdedbd1;
    else if (Math.abs(z) > 0.22 && size.x > 0.26) paint = 0x555d63;
    else if (y > 0.46 && span > 0.16) paint = name === 'axios' || name === 'telos' ? 0xc9c9c5 : 0x25272a;
    else if (span > 0.06 && span < 0.125 && size.z < 0.024 && (y > 0.45 || Math.abs(z) > 0.29))
      paint = 0xe96122;
    else if (x > 0.45 && name === 'aurion') paint = 0x989691;
    if (key === 'hand' && span > 0.09) paint = name === 'aurion' ? 0xc3bfb9 : 0x625f5b;
    if (name === 'aurion' && key.startsWith('drive') && span > 0.055) paint = 0x25252a;
    if ((key === 'upper' || key === 'fore') && span < 0.085 && span > 0.05 && size.z < 0.046)
      paint = 0xe15c24;
    if (key === 'deck' && size.x > 0.23) {
      if (name.startsWith('telos')) paint = 0xb3351d;
      if (name === 'axios') paint = 0x2a2a2c;
      if (name === 'yggdrasil') paint = x < -0.1 ? 0x1e414b : 0xd8d7d0;
      if (name === 'maven') paint = 0x434143;
    }
    if (name === 'axios' && key === 'upper') paint = 0x28282b;
    if (name === 'aurion' && part.startsWith('finger')) paint = 0xee6b1e;
    if (name === 'telos2') {
      if (key === 'deck' && x < -0.095 && y < 0.73) paint = 0x9e321f;
      if (key === 'hand' || key === 'upper' || key === 'fore') paint = span < 0.018 ? 0x53585c : 0xb2b1a7;
    }
    colors.set(id, new T.Color(paint));
  }
  const color = new T.BufferAttribute(new Uint8Array(pos.count * 3), 3, true);
  for (let i = 0; i < pos.count; i++) {
    const c = colors.get(root(i));
    color.setXYZ(i, c.r, c.g, c.b);
  }
  const sections = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const island = root(indices[i]),
      key = keys.get(island);
    const ring = pieces.get(island).ring;
    if (ring) {
      const rim = (j) => (pos.getX(indices[i + j]) - ring.x) ** 2 + (pos.getY(indices[i + j]) - ring.y) ** 2;
      if (Math.min(rim(0), rim(1), rim(2)) < 0.135 ** 2) continue;
    }
    if (!sections.has(key)) sections.set(key, { ids: [], ref: new Map(), triangles: [] });
    const { ids, ref, triangles } = sections.get(key);
    for (let j = 0; j < 3; j++) {
      const index = indices[i + j];
      if (!ref.has(index)) {
        ref.set(index, ids.length);
        ids.push(index);
      }
      triangles.push(ref.get(index));
    }
  }
  const rover = new T.Group();
  for (const [key, { ids, triangles }] of sections) {
    const geometry = new T.BufferGeometry();
    for (const [attr, input] of Object.entries({
      position: pos,
      normal: mesh.getAttribute('normal'),
      color,
    })) {
      const attrOut = new T.BufferAttribute(new input.array.constructor(ids.length * 3), 3, input.normalized);
      ids.forEach((id, i) => attrOut.copyAt(i, input, id));
      geometry.setAttribute(attr, attrOut);
    }
    geometry.setIndex(triangles);
    const tyre = key.startsWith('wheel');
    const part = new T.Mesh(
      addFittings(geometry, key, name),
      new T.MeshStandardMaterial({
        vertexColors: true,
        metalness: tyre ? 0.09 : 0.49,
        roughness: tyre ? 0.87 : 0.43,
        side: T.DoubleSide,
      }),
    );
    part.name = key;
    rover.add(part);
  }
  if (rover.children.filter((p) => p.name.startsWith('wheel_')).length !== axles[name].length * 2)
    throw Error(name + ' wheel split needs recalibration');
  if (name !== 'maven' && !['finger_left', 'finger_right'].every((id) => rover.getObjectByName(id)))
    throw Error(name + ' jaw split needs recalibration');
  return rover;
}

await mkdir('output/rovers', { recursive: true });
await mkdir('public/models/rovers', { recursive: true });
const cli = fileURLToPath(new URL('./cli.js', import.meta.resolve('gltfpack')));
for (const [source, name, yaw] of exports) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  let input = 'source-models/rovers/' + source + '.glb';
  if (name === 'telos2') {
    // This single non-indexed 3.25M-triangle export is far larger than the
    // other five. Index it first, then weld coincident vertices on this
    // intermediate only so seams don't detach from the moving assemblies.
    const indexed = 'output/rovers/telos2-indexed.glb';
    if (
      (await stat(indexed).catch(() => null))?.mtimeMs < (await stat(input)).mtimeMs ||
      !(await stat(indexed).catch(() => null))
    )
      execFileSync(process.execPath, [
        cli,
        '-i',
        input,
        '-o',
        indexed,
        '-noq',
        '-si',
        '0.125',
        '-se',
        '0.00052',
        '-sp',
      ]);
    input = indexed;
  }
  const bytes = await readFile(input);
  if (bytes.toString('ascii', 0, 4) !== 'glTF')
    throw new Error('Missing GLB for ' + source + '. Fetch the Git LFS originals first.');
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse((node) => {
    if (node.isMesh) meshes.push(node.geometry.clone().applyMatrix4(node.matrixWorld));
  });
  const geometry = mergeGeometries(meshes);
  if (name === 'telos2') {
    const p = geometry.attributes.position;
    const index = geometry.index.array,
      remap = new Uint32Array(p.count),
      seen = new Map();
    const out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const key = (Math.round(x * 50000) * 131072 + Math.round(y * 50000)) * 131072 + Math.round(z * 50000);
      let j = seen.get(key);
      if (j === undefined) {
        j = seen.size;
        seen.set(key, j);
        out[3 * j] = x;
        out[3 * j + 1] = y;
        out[3 * j + 2] = z;
      }
      remap[i] = j;
    }
    for (let j = 0; j < index.length; j++) index[j] = remap[index[j]];
    geometry.setAttribute('position', new T.BufferAttribute(out.slice(0, seen.size * 3), 3));
    geometry.deleteAttribute('normal');
    geometry.computeVertexNormals();
  }
  geometry.rotateY(yaw);
  level(geometry);
  const rover = finishes(geometry, name);
  rover.name = name.toUpperCase();
  const raw = 'output/rovers/' + name + '.glb',
    web = 'public/models/rovers/' + name + '.glb';
  await writeFile(raw, new Uint8Array(await new GLTFExporter().parseAsync(rover, { binary: true })));
  for (const lite of [true, false]) {
    const target = lite ? web.replace('.glb', '-lite.glb') : web;
    execFileSync(process.execPath, [
      cli,
      '-i',
      raw,
      '-o',
      target,
      '-kn',
      '-sp',
      '-cc',
      '-ce',
      'ext',
      '-vp',
      lite ? '14' : '16',
      '-vn',
      '10',
      '-si',
      name === 'telos2' ? (lite ? '0.055' : '0.145') : lite ? '0.095' : '0.28',
      '-se',
      name === 'telos2' ? (lite ? '0.009' : '0.0012') : lite ? '0.005' : '0.00072',
    ]);
    console.log(target, (await stat(target)).size);
  }
}
