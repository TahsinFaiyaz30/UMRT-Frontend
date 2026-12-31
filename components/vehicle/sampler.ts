import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The field kit is removable. Build only when a drive starts and batch fixed
// fittings into one vertex-coloured mesh for each moving assembly.
export function instrumentCanister(bin: T.Group, lid: T.Mesh) {
  const silver = 0xaea99d,
    chrome = 0xd2cdbb,
    dark = 0x22282b,
    gold = 0xbc642c;
  const alloy = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.56, roughness: 0.39 });
  const unit = new T.Color();
  let parts: T.BufferGeometry[] = [];
  function fit(g: T.BufferGeometry, color: number, x: number, y: number, z: number) {
    g.translate(x, y, z);
    const data = new Float32Array(g.attributes.position.count * 3);
    unit.setHex(color);
    for (let i = 0; i < data.length; i += 3) unit.toArray(data, i);
    g.setAttribute('color', new T.BufferAttribute(data, 3));
    parts.push(g);
  }
  function band(radius: number, y: number, height: number, color: number) {
    fit(new T.CylinderGeometry(radius, radius, height, 32, 1, true), color, 0, y, 0);
  }
  function bolt(x: number, y: number, z: number, r: number, depth: number, c = chrome) {
    fit(new T.CylinderGeometry(r, r, depth, 6), c, x, y, z);
  }
  function box(w: number, h: number, d: number, c: number, x: number, y: number, z: number) {
    fit(new T.BoxGeometry(w, h, d), c, x, y, z);
  }
  function attach(parent: T.Object3D) {
    const geometry = mergeGeometries(parts);
    parts.forEach((g) => g.dispose());
    parts = [];
    const mesh = new T.Mesh(geometry, alloy);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  // Braced canister with a nitrile seal, sliding cap, release guides and
  // six indexed fixtures around the base flange.
  band(0.106, -0.003, 0.178, silver);
  band(0.107, 0.063, 0.011, gold);
  band(0.107, -0.061, 0.012, dark);
  band(0.11, -0.102, 0.019, chrome);
  band(0.113, 0.101, 0.016, dark);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      x = Math.sin(a),
      z = Math.cos(a);
    fit(new T.BoxGeometry(0.009, 0.185, 0.006).rotateY(a), dark, x * 0.106, -0.004, z * 0.106);
    bolt(0.11 * x, -0.101, 0.11 * z, 0.006, 0.022);
    bolt(0.108 * x, 0.106, 0.108 * z, 0.004, 0.012);
  }
  for (const side of [-1, 1]) {
    box(0.31, 0.014, 0.014, dark, -0.095, 0.119, 0.096 * side);
    box(0.33, 0.006, 0.006, chrome, -0.095, 0.123, 0.096 * side);
    box(0.014, 0.095, 0.163, dark, 0.064 * side, -0.067, 0.148);
    box(0.022, 0.014, 0.188, silver, 0.064 * side, -0.114, 0.14);
  }
  fit(new T.CylinderGeometry(0.098, 0.098, 0.013, 32), dark, 0, -0.124, 0);
  attach(bin);
  fit(new T.CylinderGeometry(0.086, 0.094, 0.009, 32), chrome, 0, 0.009, 0);
  for (let i = 0; i < 6; i++)
    bolt(0.075 * Math.sin((i * Math.PI) / 3), 0.015, 0.075 * Math.cos((i * Math.PI) / 3), 0.007, 0.006, dark);
  box(0.084, 0.016, 0.014, dark, 0, 0.019, 0);
  attach(lid);
  const tag = document.createElement('canvas');
  tag.width = 384;
  tag.height = 138;
  const pen = tag.getContext('2d')!;
  pen.fillStyle = '#141c1f';
  pen.fillRect(0, 0, 384, 138);
  pen.fillStyle = '#e8e5da';
  pen.font = 'bold 48px monospace';
  pen.fillText('UMRT   /   06', 16, 56, 352);
  for (let i = 0; i < 55; i++) pen.fillRect(16 + i * 6.43, 81, 1 + ((i * 23) % 5), 34);
  const map = new T.CanvasTexture(tag);
  map.colorSpace = T.SRGBColorSpace;
  const collar = new T.Mesh(
    new T.CylinderGeometry(0.111, 0.111, 0.065, 36, 1, true, 2.25, 1.79),
    new T.MeshStandardMaterial({ map, roughness: 0.67 }),
  );
  bin.add(collar);
}
