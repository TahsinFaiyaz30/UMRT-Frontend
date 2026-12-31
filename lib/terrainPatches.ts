import * as THREE from 'three';

// One index and vertex allocation shared by every patch. Only the draw ranges
// and conservative bounds differ. The full grid stays addressable by wheels,
// the soil brush and the landing code. Seams use the original triangle order.
export function partitionSurface(geometry: THREE.BufferGeometry, segments: number) {
  const index = geometry.index!;
  const input = index.array;
  const positions = geometry.getAttribute('position');
  const side = segments + 1;
  const across = 8;
  const cells = across * across;
  const ends = new Uint32Array(cells);
  const buckets = new Uint8Array(input.length / 3);
  for (let j = 0; j < input.length; j += 3) {
    const first = input[j];
    const x = Math.floor((first % side) * across / side);
    const y = Math.floor(Math.floor(first / side) * across / side);
    const bucket = x + y * across;
    buckets[j / 3] = bucket;
    ends[bucket] += 3;
  }
  let total = 0;
  for (let i = 0; i < cells; i++) {
    const n = ends[i];
    ends[i] = total;
    total += n;
  }
  const boxes = Array.from({ length: cells }, () => new THREE.Box3());
  const p = new THREE.Vector3();
  const order = new Uint32Array(input.length);
  for (let j = 0; j < input.length; j++) {
    const cell = buckets[Math.floor(j / 3)];
    order[ends[cell]++] = input[j];
    boxes[cell].expandByPoint(p.fromBufferAttribute(positions, input[j]));
  }
  input.set(order);
  // Keep the parent as the unique material, transformation and buffer owner.
  geometry.setDrawRange(0, 0);
  const patches = boxes.map((box, i) => {
    const patch = new THREE.BufferGeometry();
    for (const key in geometry.attributes) patch.setAttribute(key, geometry.getAttribute(key));
    const start = i ? ends[i - 1] : 0;
    patch.setIndex(index);
    patch.setDrawRange(start, ends[i] - start);
    // The local Z axis is the only one edited by soil displacement.
    box.min.z -= 1;
    box.max.z += 1;
    patch.boundingBox = box;
    patch.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return patch;
  });
  return patches;
}
