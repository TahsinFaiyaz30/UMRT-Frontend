// Keep every vertex in the height/soil simulation. Outside the entire
// traversable and orbitable area, submit fewer triangles using the same
// positions. The transition fans share every edge with the fine patch.
export function surfaceTopology(segments: number, size: number) {
  const step = 4;
  if (segments % step !== 0 || size <= 48) throw Error('Invalid terrain dimensions');
  const lo = Math.floor((segments * (0.5 - 22 / size)) / step) * step,
    hi = segments - lo;
  const dense = hi - lo,
    side = segments + 1;
  const count = (segments ** 2 - dense ** 2) / (step * step) + dense * dense;
  const ids = new Uint32Array(6 * count + ((4 * dense) / step) * (step - 1) * 3);
  let out = 0;
  function triangle(a: number, b: number, c: number) {
    ids[out++] = a;
    ids[out++] = b;
    ids[out++] = c;
  }
  function edge(a: number, b: number, opposite: number, split: boolean) {
    if (!split) {
      triangle(a, b, opposite);
      return;
    }
    const delta = (b - a) / step;
    for (let k = 0; k < step; k++) triangle(a + delta * k, a + delta * (k + 1), opposite);
  }
  for (let row = 0; row < segments; row += step) {
    for (let col = 0; col < segments; col += step) {
      const ix = col >= lo && col < hi,
        iy = row >= lo && row < hi;
      const a = row * side + col;
      if (ix && iy) {
        for (let dy = 0; dy < step; dy++)
          for (let dx = 0; dx < step; dx++) {
            const i = a + dy * side + dx;
            triangle(i, i + side, i + 1);
            triangle(i + side, i + side + 1, i + 1);
          }
      } else {
        const b = a + side * step,
          c = b + step,
          d = a + step;
        if (row === hi && ix) edge(d, a, b, true);
        else edge(a, b, d, col === hi && iy);
        if (col + step === lo && iy) edge(c, d, b, true);
        else edge(b, c, d, row + step === lo && ix);
      }
    }
  }
  if (out !== ids.length) throw Error('Invalid terrain seam');
  return ids;
}
