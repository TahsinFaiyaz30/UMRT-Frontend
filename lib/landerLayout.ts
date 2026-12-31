// World metres. +Z in the lander's frame is the deployment lane, +X runs
// between the two solar wings. The rover keeps its independent drive scale.
export const base = { x: -5, z: -4 };
export const enlargement = 1.4;
export const shipScale = 0.65 * enlargement;
export const padDrop = 2.0725 * shipScale;
export const dockHeading = Math.atan2(2.42, 6.8);
export const landingYaw = Math.PI / 2 - dockHeading;
const fx = Math.cos(dockHeading), fz = Math.sin(dockHeading);
export const alongBay = (x: number, z: number) => (x - base.x) * fx + (z - base.z) * fz;
export const acrossBay = (x: number, z: number) => (x - base.x) * fz - (z - base.z) * fx;
export const fromBay = (along: number, across = 0) => ({
  x: base.x + along * fx + across * fz,
  z: base.z + along * fz - across * fx,
});

export const bay = {
  back: 1.34, parking: 3.38, hinge: 4.25, toe: 5.88, halfWidth: 1.30, rise: 0.39,
};
export const dock = fromBay(bay.parking);
export const entrance = fromBay(bay.toe + 0.65);
export const wingSwing = 1.25;
// Measured hinge and boom of the stowed GLB. Use the same plan view for
// solar clearance, radar and the camera. The model is 2.894 m across.
const native = (5.3 * shipScale) / 2.894;
export const wings = [-1, 1].map(side => ({
  ...fromBay((-0.437 + 1.1 * Math.cos(wingSwing)) * native,
    side * (0.846 + 1.1 * Math.sin(wingSwing)) * native),
  r: 1.1 * native,
}));

// The outside clearance covers the chassis and the tallest masts under
// low array edges. The centre lane remains open between the two guides.
const railStart = 2.44;
const railEnd = bay.toe - 0.32;
const railRadius = 0.67;
const keepOut = [
  { ...base, r: 3.09 },
  ...wings.map(w => ({ ...w, r: w.r + 0.71 })),
  ...[-1, 1].flatMap(side => [railStart, railEnd].map(a => ({
    ...fromBay(a, side * bay.halfWidth), r: railRadius,
  }))),
];

export function landerClearance(x: number, z: number, dx: number, dz: number) {
  let nearest = Infinity;
  // Distance along a forward or reverse ray to the hull, wings and rounded
  // ends of the guide rails. Tangential movement is always possible.
  for (const item of keepOut) {
    const ox = item.x - x, oz = item.z - z;
    const ahead = ox * dx + oz * dz;
    if (ahead <= 0) continue;
    const disc = item.r ** 2 - (ox * dz - oz * dx) ** 2;
    if (disc > 0) nearest = Math.min(nearest, ahead - Math.sqrt(disc));
  }
  const u = alongBay(x, z), v = acrossBay(x, z);
  const dv = dx * fz - dz * fx;
  if (Math.abs(dv) > 1e-6) {
    const du = dx * fx + dz * fz;
    for (let side = -1; side <= 1; side += 2) {
      const t = (side * bay.halfWidth - v - Math.sign(dv) * railRadius) / dv;
      if (t >= 0 && u + t * du >= railStart && u + t * du <= railEnd) nearest = Math.min(nearest, t);
    }
  }
  return nearest;
}

export function hitsLander(x: number, z: number) {
  for (const o of keepOut) if ((x - o.x) ** 2 + (z - o.z) ** 2 < o.r ** 2) return true;
  const u = alongBay(x, z);
  return u >= railStart && u <= railEnd &&
    Math.abs(Math.abs(acrossBay(x, z)) - bay.halfWidth) < railRadius;
}

// The folded platform is independently levelled by its jacks. Sample both
// shoulders of the toe on the live surface. The rendered hinge and tires
// share this exact plane, even after a skipped arrival.
export function fitBay(height: (x: number, z: number) => number) {
  const at = (u: number, v: number) => {
    const p = fromBay(u, v);
    return height(p.x, p.z);
  };
  const deck = Math.max(at(bay.back, -1), at(bay.back, 1), at(bay.hinge, 0)) + bay.rise;
  const toe = Math.max(at(bay.toe, -1), at(bay.toe, 1), at(bay.toe, 0)) + 0.004;
  const slope = (deck - toe) / (bay.toe - bay.hinge);
  const surface = (x: number, z: number) => {
    const u = alongBay(x, z);
    if (u < bay.back || u > bay.toe || Math.abs(acrossBay(x, z)) > bay.halfWidth) return -Infinity;
    return deck - Math.max(0, u - bay.hinge) * slope;
  };
  return { deck, toe, slope, surface };
}
export type BaySurface = ReturnType<typeof fitBay>;
