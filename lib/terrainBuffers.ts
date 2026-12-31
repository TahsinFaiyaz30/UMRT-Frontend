import { surfaceTopology } from './surfaceTopology';

export type GridInput = {
  heights: Float32Array;
  segments: number;
  size: number;
  low: number[];
  high: number[];
};
export type GridBuffers = ReturnType<typeof terrainBuffers>;

// No scene objects cross the worker boundary. Write the render buffers
// directly, without allocating dense indices for the unused outer terrain.
export function terrainBuffers({ heights, segments, size, low, high }: GridInput) {
  const side = segments + 1,
    count = side * side,
    spacing = size / segments;
  if (heights.length !== count) throw Error('Unexpected height field size');
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  // UNORM16 retains dark linear soil tones with half the storage.
  const colors = new Uint16Array(count * 3);
  const uv = new Uint16Array(count * 2);
  const ripple = new Float32Array(side);
  for (let i = 0; i < side; i++) ripple[i] = Math.sin((i * spacing - size * 0.5) * 2.9);
  for (let row = 0; row < side; row++) {
    const y = size * 0.5 - row * spacing,
      wave = Math.cos(y * 3.3);
    const up = row ? side : 0,
      down = row < segments ? side : 0;
    const yf = 1 / ((up && down ? 2 : 1) * spacing);
    for (let col = 0; col < side; col++) {
      const i = row * side + col,
        j = i * 3;
      const x = col * spacing - size * 0.5,
        h = heights[i];
      positions[j] = x;
      positions[j + 1] = y;
      positions[j + 2] = h;
      uv[2 * i] = Math.round((col / segments) * 65535);
      uv[2 * i + 1] = Math.round((1 - row / segments) * 65535);
      const left = col ? 1 : 0,
        right = col < segments ? 1 : 0;
      const nx = (heights[i - left] - heights[i + right]) / ((left + right) * spacing);
      const ny = (heights[i + down] - heights[i - up]) * yf;
      const inv = 1 / Math.sqrt(1 + nx * nx + ny * ny);
      normals[j] = nx * inv;
      normals[j + 1] = ny * inv;
      normals[j + 2] = inv;
      const t = Math.max(
        0,
        Math.min(1, 0.2 + h * 0.58 + Math.sqrt(x * x + y * y) / 82 + (ripple[col] + wave) * 0.035),
      );
      for (let k = 0; k < 3; k++) colors[j + k] = Math.round(65535 * (low[k] + t * (high[k] - low[k])));
    }
  }
  return { positions, normals, colors, uv, indices: surfaceTopology(segments, size) };
}
