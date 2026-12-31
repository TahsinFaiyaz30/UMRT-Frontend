// Illustrative surface fittings for the static CAD exports. All coordinates
// refer to the levelled, metre-scale models. Bake into the parent assembly so
// additional hardware needs no separate draw calls or joint updates.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const pi = Math.PI;
const vec = (x, y, z) => new T.Vector3(x, y, z);
const black = 0x1b1c1f,
  graphite = 0x32343a,
  steel = 0xa9a39a,
  copper = 0xc46329;
const hubs = {
  aurion: [
    [-0.579, 0.277],
    0.15,
    0.302,
    0.06,
    [
      [-0.268, 0.542, 0.012],
      [0.133, 0.723, 0.018],
      [0.456, 0.417, 0.071],
    ],
  ],
  axios: [
    [-0.682, -0.287, 0.108],
    0.124,
    0.339,
    0.05,
    [
      [-0.1, 0.596, 0.007],
      [0.083, 0.825, 0.007],
      [0.408, 0.84, 0.007],
    ],
  ],
  yggdrasil: [
    [-0.497, -0.096, 0.287],
    0.124,
    0.339,
    0.044,
    [
      [0.014, 0.655, 0.007],
      [0.06, 0.94, 0.007],
      [0.364, 1.145, 0.007],
    ],
  ],
  telos: [
    [-0.545, -0.19, 0.15],
    0.133,
    0.335,
    0.052,
    [
      [-0.093, 0.595, -0.02],
      [0.017, 0.89, -0.03],
      [0.316, 0.88, -0.05],
    ],
  ],
  telos2: [
    [-0.574, -0.228, 0.125],
    0.137,
    0.313,
    0.054,
    [
      [-0.119, 0.605, -0.016],
      [0.022, 0.91, -0.016],
      [0.404, 0.805, -0.016],
    ],
  ],
  maven: [[-0.414, -0.019, 0.41], 0.106, 0.304, 0.037, []],
};
export function addFittings(geometry, key, name) {
  const meshes = [geometry];
  const [axles, r, track, width, joints] = hubs[name];
  function place(g, color, x, y, z) {
    const p = g.getAttribute('position'),
      c = new T.Color(color);
    const a = new T.BufferAttribute(new Uint8Array(3 * p.count), 3, true);
    for (let i = 0; i < p.count; i++) a.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute('color', a);
    g.deleteAttribute('uv');
    meshes.push(g.translate(x, y, z));
  }
  function box(c, p, d, angle = 0) {
    place(new T.BoxGeometry(...d).rotateZ(angle), c, ...p);
  }
  function disk(c, x, y, z, r, d, n = 10) {
    place(new T.CylinderGeometry(r, r, d, n).rotateX(pi / 2), c, x, y, z);
  }
  function cable(c, points, rad) {
    place(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((a) => vec(...a))), 22, rad, 6), c, 0, 0, 0);
  }
  function ring(c, x, y, z, r, t, n = 32) {
    place(new T.TorusGeometry(r, t, 5, n), c, x, y, z);
  }
  if (key.startsWith('wheel_')) {
    const side = key.endsWith('R') ? 1 : -1,
      i = Number(key[6]);
    const x = axles[i],
      y = r,
      z = side * (track + width);
    if (name === 'maven') {
      // Retaining plate and recessed hub hardware inside each open tire.
      const cx = [
        [-0.41, -0.416],
        [-0.016, -0.022],
        [0.416, 0.408],
      ][i][side > 0 ? 1 : 0];
      const cz =
        side *
        [
          [0.309, 0.299],
          [0.304, 0.304],
          [0.299, 0.309],
        ][i][side > 0 ? 1 : 0];
      disk(graphite, cx, y, cz, 0.072, 0.055, 34);
      const face = cz + side * 0.03;
      disk(black, cx, y, face, 0.06, 0.008, 32);
      ring(steel, cx, y, face + side * 0.004, 0.05, 0.0025, 28);
      disk(steel, cx, y, face + side * 0.006, 0.021, 0.009, 14);
      for (let k = 0; k < 6; k++) {
        const a = (k * pi) / 3;
        disk(steel, cx + 0.036 * Math.cos(a), y + 0.036 * Math.sin(a), face + side * 0.005, 0.004, 0.008, 6);
      }
    }
    if (name === 'aurion' || name === 'axios') {
      // Retaining rings, cast spokes and recessed hex hardware.
      if (name === 'aurion') {
        place(
          new T.CylinderGeometry(0.138, 0.138, 0.118, 48, 1, true).rotateX(pi / 2),
          0xaaa399,
          x,
          y,
          side * track,
        );
        disk(graphite, x, y, track * side, 0.034, 0.119, 20);
      }
      const rim = name === 'aurion' ? 0.135 : 0.118;
      for (const edge of [-1, 1]) {
        const face = track * side + width * edge;
        ring(black, x, y, face, rim, 0.006, 48);
        ring(black, x, y, face, 0.032, 0.005, 26);
        for (let j = 0; j < 16; j++) {
          const a = (pi * 2 * j) / 16;
          const span = (rim + 0.027) / 2;
          box(
            black,
            [x + Math.cos(a) * span, y + Math.sin(a) * span, face],
            [rim - 0.021, 0.009, 0.009],
            a + (j % 2 ? -0.09 : 0.09),
          );
          if (j % 2 === 0)
            disk(
              steel,
              x + Math.cos(a) * 0.025,
              y + Math.sin(a) * 0.025,
              face + edge * 0.003,
              0.003,
              0.007,
              6,
            );
        }
      }
    }
  }
  if (key === 'upper' || key === 'fore') {
    const i = key === 'upper' ? 0 : 1;
    const [ax, ay, az] = joints[i],
      [bx, by, bz] = joints[i + 1];
    for (let j = 0; j < 2; j++) {
      const oz = -0.038 - j * 0.011;
      const p = (u, lift) => [ax + (bx - ax) * u, ay + (by - ay) * u + lift, az + (bz - az) * u + oz];
      cable(
        j ? graphite : black,
        [
          p(0, 0.015),
          p(0.13, 0.036 + j * 0.012),
          p(0.43, 0.018),
          p(0.78, 0.023),
          p(0.92, 0.053),
          p(1, 0.023),
        ],
        j ? 0.0038 : 0.0062,
      );
    }
    if (name === 'aurion') {
      const z = i ? 0.054 : 0.101,
        x = i ? 0.133 : -0.268,
        y = i ? 0.723 : 0.542;
      disk(graphite, x, y, z, 0.032, 0.006, 28);
      disk(0x545153, x, y, z + 0.004, 0.014, 0.008, 20);
      ring(copper, x, y, z + 0.004, 0.032, 0.003);
      for (let k = 0; k < 6; k++)
        disk(
          steel,
          x + Math.cos((k * pi) / 3) * 0.024,
          y + Math.sin((k * pi) / 3) * 0.024,
          z + 0.006,
          0.0032,
          0.004,
          6,
        );
    }
  }
  if (key === 'deck' && name === 'maven') {
    for (const side of [-1, 1]) box(0xe1aa17, [0.065, 0.55, side * 0.238], [0.678, 0.19, 0.008]);
    box(0xdca916, [-0.275, 0.55, 0], [0.009, 0.19, 0.477]);
    box(0xc19320, [0.065, 0.649, 0], [0.68, 0.008, 0.48]);
    for (let i = 0; i < 4; i++)
      cable(
        i === 1 ? 0x603524 : black,
        [
          [0.16, 0.641, i * 0.024],
          [0.3, 0.701 + i * 0.026, i * 0.024],
          [0.37, 0.64, i * 0.024],
          [0.394, 0.52, i * 0.024],
        ],
        0.005,
      );
  }
  if (key === 'deck' && name === 'aurion') {
    const top = 0.498;
    box(0xe8611f, [0.093, 0.457, -0.108], [0.059, 0.046, 0.063]);
    for (const side of [-1, 1]) {
      const z = side * 0.316;
      cable(
        black,
        [
          [-0.48, 0.381, z],
          [-0.34, 0.398, z],
          [-0.19, 0.349, z],
          [-0.076, 0.358, z],
          [0.082, 0.388, z],
          [0.17, 0.373, z],
          [0.245, 0.418, z],
        ],
        0.006,
      );
      cable(
        0x555635,
        [
          [-0.48, 0.377, z + 0.007],
          [-0.34, 0.392, z + 0.007],
          [-0.19, 0.357, z + 0.007],
          [-0.076, 0.359, z + 0.007],
          [0.082, 0.383, z + 0.007],
          [0.18, 0.378, z + 0.007],
          [0.245, 0.419, z + 0.007],
        ],
        0.0028,
      );
    }
    // Bolted cover, corner seals, cable glands, stereo bar and lens surrounds.
    for (const side of [-1, 1]) {
      const z = side * 0.224;
      box(graphite, [-0.28, top, z], [0.192, 0.01, 0.094]);
      box(black, [-0.28, top + 0.006, z], [0.183, 0.006, 0.082]);
      for (let i = 0; i < 12; i++) box(0x444449, [-0.346 + i * 0.012, top + 0.011, z], [0.004, 0.006, 0.063]);
      for (let i = 0; i < 8; i++) {
        const x = -0.351 + i * 0.051;
        disk(steel, x, 0.344, side * 0.282 - 0.003, 0.0036, 0.009, 6);
        disk(black, x, 0.36, side * 0.282 - 0.003, 0.005, 0.01, 10);
      }
      for (let j = 0; j < 2; j++) {
        const a = side * (0.068 + j * 0.023);
        cable(
          j ? 0x9b4129 : black,
          [
            [-0.348, 0.49, a],
            [-0.314, 0.53, a],
            [-0.246, 0.528 + j * 0.005, a + 0.015],
            [-0.204, 0.501, a],
            [-0.146, 0.491, a],
            [-0.107, 0.46, a],
          ],
          0.0045,
        );
      }
      const u = side * 0.094;
      place(new T.CylinderGeometry(0.023, 0.022, 0.031, 22).rotateZ(-pi / 2), graphite, 0.149, 0.382, u);
      place(new T.CylinderGeometry(0.018, 0.018, 0.011, 22).rotateZ(-pi / 2), 0x0f161d, 0.168, 0.382, u);
      place(new T.TorusGeometry(0.016, 0.002, 6, 24).rotateY(pi / 2), 0x928775, 0.174, 0.382, u);
      for (let i = 0; i < 5; i++) box(steel, [0.136, 0.414, u - 0.024 + i * 0.012], [0.013, 0.005, 0.005]);
      const slope = -0.336;
      box(black, [-0.092, 0.467, side * 0.187], [0.169, 0.008, 0.15], slope);
      box(0x414244, [-0.092, 0.472, side * 0.187], [0.155, 0.004, 0.131], slope);
      for (let j = 0; j < 4; j++) {
        const x = -0.092 + ((j % 2) - 0.5) * 0.132;
        place(
          new T.CylinderGeometry(0.0045, 0.0045, 0.006, 6).rotateZ(slope),
          steel,
          x,
          0.475 - (x + 0.092) * 0.348,
          side * (0.187 + (j > 1 ? 0.052 : -0.052)),
        );
      }
      box(black, [-0.092, 0.47, side * 0.093], [0.173, 0.008, 0.008], slope);
    }
    box(black, [0.14, 0.384, 0], [0.009, 0.091, 0.31]);
    for (let i = 0; i < 7; i++) box(0x45464a, [0.147, 0.352 + i * 0.009, 0], [0.01, 0.004, 0.092]);
    box(0x373835, [-0.281, top, 0], [0.19, 0.01, 0.34]);
  }
  if (meshes.length === 1) return geometry;
  const result = mergeGeometries(meshes);
  if (!result) throw Error('Fitting merge failed for ' + key);
  for (const g of meshes) g.dispose();
  return result;
}
