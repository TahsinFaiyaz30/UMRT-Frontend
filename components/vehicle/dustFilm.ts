import * as T from 'three';

// One small single-channel volume per rigid piece. Densities live in mesh
// coordinates, so the deposited patch follows a rolling tire or moving jaw.
// The cache owns bytes only. Switching vehicles releases every GPU texture.
export type DustMemory = Map<string, Uint8Array<ArrayBuffer>>;
export type DustReceiver = ReturnType<typeof createDustReceiver>;

function makeLayer(mesh: T.Mesh, source: T.MeshStandardMaterial, cache: DustMemory, key: string) {
  const geometry = mesh.geometry;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const box = geometry.boundingBox!.clone();
  const scale = new T.Vector3().setFromMatrixScale(mesh.matrixWorld);
  const size = box.getSize(new T.Vector3());
  const centre = box.getCenter(new T.Vector3());
  // A texel spans roughly three centimetres, including thin panels.
  size.max(new T.Vector3(0.018, 0.018, 0.018).divide(scale));
  box.setFromCenterAndSize(centre, size);
  const cells = (span: number) => Math.min(34, Math.ceil(span / 0.032) + 1);
  const nx = cells(size.x * scale.x),
    ny = cells(size.y * scale.y),
    nz = cells(size.z * scale.z);
  const step = new T.Vector3(nx - 1, ny - 1, nz - 1).divide(size);
  const localToGrid = new T.Matrix4().makeScale(step.x, step.y, step.z);
  localToGrid.setPosition(box.min.clone().multiply(step).negate());
  const count = nx * ny * nz;
  const cached = cache.get(key);
  const data = cached?.length === count ? cached : new Uint8Array(count);
  cache.set(key, data);
  const volume = new T.Data3DTexture(data, nx, ny, nz);
  volume.format = T.RedFormat;
  volume.minFilter = volume.magFilter = T.LinearFilter;
  volume.needsUpdate = true;

  // A cell can receive fines only if the surface runs through it. Fill
  // large triangles as well as vertices, including the flat CAD panels.
  const solid = new Uint8Array(count);
  const positions = geometry.getAttribute('position');
  const sample = (p: T.Vector3, i: number) => p.fromBufferAttribute(positions, i).applyMatrix4(localToGrid);
  const mark = (x: number, y: number, z: number) => {
    solid[(Math.round(z) * ny + Math.round(y)) * nx + Math.round(x)] = 1;
  };
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  const indices = geometry.index;
  for (let i = 0; i < positions.count; i++) {
    sample(a, i);
    mark(a.x, a.y, a.z);
  }
  // Skip the interior of sub-cell triangles (the great majority).
  for (let i = 0; i < (indices?.count ?? positions.count); i += 3) {
    sample(a, indices?.getX(i) ?? i);
    sample(b, indices?.getX(i + 1) ?? i + 1);
    sample(c, indices?.getX(i + 2) ?? i + 2);
    const extent = Math.max(a.distanceToSquared(b), a.distanceToSquared(c), b.distanceToSquared(c));
    if (extent <= 1.6) continue;
    const n = Math.ceil(Math.sqrt(extent));
    b.sub(a).divideScalar(n);
    c.sub(a).divideScalar(n);
    for (let u = 0; u <= n; u++)
      for (let v = 0; v <= n - u; v++)
        mark(a.x + u * b.x + v * c.x, a.y + u * b.y + v * c.y, a.z + u * b.z + v * c.z);
  }

  const mat = source.clone();
  mesh.material = mat;
  const uvScale = step.clone().divide(new T.Vector3(nx, ny, nz));
  const uvOrigin = box.min
    .clone()
    .multiply(uvScale)
    .negate()
    .add(new T.Vector3(0.5 / nx, 0.5 / ny, 0.5 / nz));
  const originalKey = source.customProgramCacheKey();
  mat.customProgramCacheKey = () => originalKey + '-regolith-v1';
  mat.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    shader.uniforms.uFilm = { value: volume };
    shader.uniforms.uFilmScale = { value: uvScale };
    shader.uniforms.uFilmOrigin = { value: uvOrigin };
    shader.vertexShader =
      'uniform vec3 uFilmScale,uFilmOrigin; varying vec3 vFilm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vFilm=position*uFilmScale+uFilmOrigin;',
      );
    shader.fragmentShader =
      'uniform highp sampler3D uFilm; varying vec3 vFilm;\n' +
      shader.fragmentShader.replace(
        '#include <metalnessmap_fragment>',
        `
      #include <metalnessmap_fragment>
      float deposited = texture(uFilm,vFilm).r;
      vec3 cell = floor(vFilm*vec3(textureSize(uFilm,0))*21.);
      float clump = fract(dot(fract(cell*.1031),fract(cell.zxy*.117)*29.13));
      float coating = min(.94,deposited*(.85+.32*clump));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.38,.132,.062)*(.88+.24*clump),coating);
      roughnessFactor=mix(roughnessFactor,.96,coating);
      metalnessFactor*=1.-coating;
    `,
      );
  };
  return {
    mesh,
    box,
    nx,
    ny,
    nz,
    step,
    solid,
    data,
    volume,
    localToGrid,
    world: new T.Box3(),
    inverse: new T.Matrix4(),
    cell: new T.Vector3(),
    previous: new T.Vector3(),
    velocity: new T.Vector3(),
    live: false,
    dirty: false,
    fraction: new Float32Array(count),
  };
}

export function createDustReceiver(root: T.Group, cache: DustMemory = new Map()) {
  const layers: ReturnType<typeof makeLayer>[] = [];
  root.updateWorldMatrix(true, true);
  root.traverse((part) => {
    if (!(part instanceof T.Mesh) || !(part.material instanceof T.MeshStandardMaterial)) return;
    const id = layers.length + '-' + part.geometry.attributes.position.count;
    layers.push(makeLayer(part, part.material, cache, id));
  });
  const point = new T.Vector3(),
    centre = new T.Vector3(),
    bounds = new T.Box3();
  // Precompute transforms only during a plume. Nonuniform GLB axis
  // quantisation must be undone before measuring impact radii in metres.
  function prepare(dt: number) {
    bounds.makeEmpty();
    for (const layer of layers) {
      const { mesh, world, box, cell, step, inverse, localToGrid } = layer;
      let parent: T.Object3D | null = mesh;
      while (parent && parent.visible) parent = parent.parent;
      if (parent) {
        layer.live = false;
        continue;
      }
      world.copy(box).applyMatrix4(mesh.matrixWorld);
      bounds.union(world);
      world.getCenter(centre);
      layer.velocity
        .subVectors(centre, layer.previous)
        .multiplyScalar(layer.live ? 1 / Math.max(dt, 0.001) : 0);
      layer.previous.copy(centre);
      layer.live = true;
      cell.setFromMatrixScale(mesh.matrixWorld).divide(step);
      inverse.copy(mesh.matrixWorld).invert().premultiply(localToGrid);
    }
  }
  const outside = (p: T.Vector3, b: T.Box3, r: number) =>
    p.x < b.min.x - r ||
    p.x > b.max.x + r ||
    p.y < b.min.y - r ||
    p.y > b.max.y + r ||
    p.z < b.min.z - r ||
    p.z > b.max.z + r;
  // Intercept only the part of the spreading packet that crosses an
  // occupied cell. Bound the transfer by the mass still in the packet.
  function deposit(p: T.Vector3, velocity: T.Vector3, mass: number, radius: number, dt: number) {
    if (mass <= 0 || outside(p, bounds, radius)) return 0;
    let remaining = mass;
    for (const l of layers) {
      if (!l.live || outside(p, l.world, radius)) continue;
      const { cell, nx, ny, nz, solid, data, fraction } = l;
      point.copy(p).applyMatrix4(l.inverse);
      const r = radius + 0.48 * Math.max(cell.x, cell.y, cell.z);
      const x0 = Math.max(0, Math.ceil(point.x - r / cell.x)),
        x1 = Math.min(nx - 1, point.x + r / cell.x);
      const y0 = Math.max(0, Math.ceil(point.y - r / cell.y)),
        y1 = Math.min(ny - 1, point.y + r / cell.y);
      const z0 = Math.max(0, Math.ceil(point.z - r / cell.z)),
        z1 = Math.min(nz - 1, point.z + r / cell.z);
      const area = Math.max(0.00012, (cell.x * cell.y + cell.x * cell.z + cell.y * cell.z) / 3);
      const speed = Math.min(4, l.velocity.distanceTo(velocity));
      const exposure = 1 - Math.exp((-dt * (0.24 + speed) * 0.47) / r);
      const dose = remaining * exposure * Math.min(1, (area * 1.4) / (Math.PI * r * r));
      let budget = remaining * exposure;
      for (let z = z0; z <= z1; z++)
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const i = (z * ny + y) * nx + x;
            if (!solid[i] || data[i] === 255 || budget <= 0) continue;
            const d2 =
              ((x - point.x) * cell.x) ** 2 + ((y - point.y) * cell.y) ** 2 + ((z - point.z) * cell.z) ** 2;
            if (d2 >= r * r) continue;
            const stuck = Math.min(budget, dose * (1 - d2 / (r * r)) ** 2);
            budget -= stuck;
            remaining -= stuck;
            // Saturating surface coverage. Preserve sub-byte doses between uploads.
            const value = data[i] + fraction[i];
            const next = Math.min(255, value + (255 - value) * (stuck / (area * 0.047)));
            if (Math.floor(next) !== data[i]) l.dirty = true;
            data[i] = Math.floor(next);
            fraction[i] = next - data[i];
          }
    }
    return mass - remaining;
  }
  function flush() {
    for (const layer of layers)
      if (layer.dirty) {
        layer.volume.needsUpdate = true;
        layer.dirty = false;
      }
  }
  function dispose() {
    for (const layer of layers) layer.volume.dispose();
  }
  return { prepare, deposit, flush, dispose };
}
