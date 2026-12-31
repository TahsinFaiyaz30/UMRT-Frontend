import * as T from 'three';
import { wingSwing } from '@/lib/landerLayout';

// A single mipmapped triangle of photovoltaic cells for all twenty pleats.
// U runs across a radial gore, V outwards from the hub. Keep cell pitch
// constant across the taper and expose the copper laminate at the margins.
function cellSheet() {
  const w = 256, h = 512;
  const pixels = new Uint8Array(w * h * 4);
  const copper = [184, 106, 48], seam = [77, 66, 64];
  const silver = [106, 103, 117], silicon = [38, 47, 77];
  for (let row = 0; row < h; row++) {
    const d = row / h;
    for (let x = 0; x < w; x++) {
      const u = (x / w - 0.5) * 0.618;
      const margin = 0.309 * d - Math.abs(u);
      const s = 11 * (u + 0.5), t = d * 17;
      const du = Math.abs(s - Math.round(s)), dv = Math.abs(t - Math.round(t));
      const variation = 1 + 0.14 * Math.sin(Math.floor(s) * 35 + Math.floor(t) * 79);
      const pad = d < 0.107 || d > 0.981 || margin < 0.011 || Math.abs(u) < 0.003;
      const gap = du < 0.027 || dv < 0.045 || du + dv < 0.131;
      const trace = Math.abs(du - 0.245) < 0.014 || Math.abs(dv - 0.09) < 0.015;
      const color = pad ? copper : gap ? seam : trace ? silver : silicon;
      const i = 4 * (x + row * w);
      for (let k = 0; k < 3; k++) pixels[i + k] = color[k] * variation;
      pixels[i + 3] = 255;
    }
  }
  const texture = new T.DataTexture(pixels, w, h);
  texture.colorSpace = T.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// The NASA file has real nested boom/rib pivots but only a rigid, folded
// blanket. Replace just those folded leaves as the ribs fan out. The hinge
// path is shared by the rendered and shadow passes (no shader-only folds).
function pleats(side: number, material: T.MeshStandardMaterial) {
  const geometry = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(10 * 6 * 3), 3);
  const uv = new Float32Array(10 * 6 * 2);
  for (let i = 0; i < 10; i++)
    uv.set([0.5, 0, 0, 1, 0.5, 1, 0.5, 0, 0.5, 1, 1, 1], i * 12);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
  const sheet = new T.Mesh(geometry, material);
  sheet.name = 'Pleated photovoltaic blanket';
  sheet.position.set(side * 1.1, 0.001, 0);
  sheet.castShadow = sheet.receiveShadow = true;
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), 1.16);
  const crease = Math.cos(Math.PI / 10);
  function pose(open: number) {
    sheet.visible = open > 0;
    if (!sheet.visible) return;
    const half = open * Math.PI / 10;
    // The two halves rotate down into the crease at constant edge length.
    const mid = crease ** 2 / Math.cos(half);
    const drop = Math.sqrt(Math.max(0, crease ** 2 - mid ** 2));
    for (let i = 0; i < 10; i++) {
      const a = (i - 5) * 2 * half, b = a + half, c = b + half;
      const k = i * 6;
      positions.setXYZ(k, 0, 0, 0);
      positions.setXYZ(k + 1, -side * 1.1 * Math.cos(a), 0, 1.1 * Math.sin(a));
      positions.setXYZ(k + 2, -side * 1.1 * mid * Math.cos(b), -1.1 * drop, 1.1 * mid * Math.sin(b));
      positions.copyAt(k + 3, positions, k);
      positions.copyAt(k + 4, positions, k + 2);
      positions.setXYZ(k + 5, -side * 1.1 * Math.cos(c), 0, 1.1 * Math.sin(c));
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  pose(0);
  return { sheet, pose };
}

export function rigSolarWings(craft: T.Group) {
  const hinges = [-1, 1].map(side => {
    const prefix = side === -1 ? 'panel_l' : 'panel_r';
    return { side, root: craft.getObjectByName(prefix + '_root'), rod: craft.getObjectByName(prefix + '_rod') };
  });
  if (!hinges.every(h => h.root)) return;
  const map = cellSheet();
  const material = new T.MeshStandardMaterial({
    map, metalness: 0.43, roughness: 0.36, side: T.DoubleSide,
  });
  const inverse = craft.matrixWorld.clone().invert();
  const wings = hinges.map(({ side, root, rod }) => {
    const boom = root!;
    // Both hinge quaternions sit just beyond +/-90 degrees. Their XYZ Euler
    // representation flips the other two axes, reversing a naive Y tween.
    const rest = boom.quaternion.clone(), rodRest = rod?.quaternion.clone();
    const ribs: { part: T.Object3D; start: number; sign: number }[] = [];
    const folded: T.Mesh[] = [];
    // Detect the two mirrored chains by their pivots. Blender gave most of
    // the right wing generic names. Each adjacent rib is 36 degrees apart.
    boom.traverse(part => {
      if (part instanceof T.Mesh) {
        // Cloth is stored as thin vertical triangles in deck space. The
        // fixed yoke, actuators and rib beams are separate primitives.
        const box = new T.Box3().setFromBufferAttribute(part.geometry.getAttribute('position'));
        const m = new T.Matrix4().multiplyMatrices(inverse, part.matrixWorld);
        if (box.applyMatrix4(m).getSize(new T.Vector3()).y > 0.29) folded.push(part);
      }
      const angle = part.rotation.y;
      if (part !== boom && part.children.length && Math.abs(Math.abs(angle) - 0.62) < 0.055 &&
          Math.hypot(part.position.x, part.position.z) < 0.035)
        ribs.push({ part, start: angle, sign: Math.sign(angle) });
    });
    const fan = pleats(side, material);
    boom.add(fan.sheet);
    return {
      update(t: number) {
        const swing = side * wingSwing * T.MathUtils.smootherstep(t, 0, 0.49);
        boom.quaternion.copy(rest);
        boom.rotateY(swing);
        if (rod && rodRest) {
          rod.quaternion.copy(rodRest);
          rod.rotateY(swing);
        }
        const open = T.MathUtils.smootherstep(t, 0.41, 1);
        for (const part of folded) part.visible = open === 0;
        for (const { part, start, sign } of ribs) part.rotation.y = start - sign * open * Math.PI / 5;
        fan.pose(open);
      },
      dispose() { fan.sheet.geometry.dispose(); },
    };
  });
  let previous = -1;
  return {
    deploy(t: number) {
      if (previous === t) return;
      previous = t;
      wings[0].update(t / 0.96);
      wings[1].update((t - 0.04) / 0.96);
    },
    dispose() {
      for (const wing of wings) wing.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
