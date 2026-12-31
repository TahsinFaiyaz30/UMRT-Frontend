import * as T from 'three';
import { clamp, type Traverse } from '@/lib/expedition';
import { pressWheel } from '@/lib/landingInteraction';
import type { Rig } from '../vehicle/articulation';
import type { BaySurface } from '@/lib/landerLayout';

export function altitude(ground: T.Mesh, x: number, z: number) {
  const { size, segments: n } = ground.geometry.userData.surfaceMeta;
  const a = clamp((0.5 + x / size) * n, 0, n - 0.0001),
    b = clamp((0.5 + z / size) * n, 0, n - 0.0001);
  const col = Math.floor(a),
    row = Math.floor(b),
    i = row * (n + 1) + col,
    p = ground.geometry.attributes.position;
  const u = a - col,
    v = b - row;
  // PlaneGeometry uses the top-right to bottom-left diagonal.
  return (
    ground.position.y +
    (u + v <= 1
      ? p.getZ(i) * (1 - u - v) + p.getZ(i + 1) * u + p.getZ(i + n + 1) * v
      : p.getZ(i + n + 2) * (u + v - 1) + p.getZ(i + 1) * (1 - v) + p.getZ(i + n + 1) * (1 - u))
  );
}

// A single channel of displaced fines in world XZ. The 32 m map covers the
// whole drive including the footprint at the boundary. Nothing floats above
// the terrain and the memory cost is independent of the distance driven.
export function trackBed(ground: T.Mesh, lite: boolean, gl: T.WebGLRenderer) {
  const size = lite ? 1536 : 2048,
    density = size / 32;
  const pixels = new Uint8Array(size * size);
  const region = new T.Box2();
  const context = gl.getContext() as WebGL2RenderingContext;
  const texture = new T.DataTexture(pixels, size, size, T.RedFormat);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  gl.initTexture(texture);
  const material = ground.material as T.MeshStandardMaterial;
  const original = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    original.call(material, shader, renderer);
    shader.uniforms.uTreads = { value: texture };
    shader.vertexShader =
      'varying vec2 vTireUV;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vTireUV=vec2(position.x,-position.y)/32.+.5;',
      );
    shader.fragmentShader =
      'varying vec2 vTireUV;uniform sampler2D uTreads;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float imprint=texture2D(uTreads,vTireUV).r;
      // Compact the grain between grousers. A cut edge catches light on
      // one side and shadows the opposite side in the soil tangent frame.
      float rut=smoothstep(.01,.24,imprint);
      float lug=smoothstep(.29,.87,imprint);
      diffuseColor.rgb*=1.+.18*rut-.81*lug;
      vec2 edgeSlope=vec2(dFdx(imprint),dFdy(imprint));
      diffuseColor.rgb*=1.+clamp(edgeSlope.y*.5,-.21,.23);
    `,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      normal=normalize(mix(normal,nonPerturbedNormal,rut*.42)+vec3(edgeSlope*.8,0.));
    `,
    );
  };
  material.needsUpdate = true;
  // A contact patch is swept by the tire. Phase is travelled arc length so
  // consecutive stamps join through a turn, even at variable frame rates.
  function mark(
    x: number,
    z: number,
    radius: number,
    heading: number,
    width: number,
    phase: number,
    erase: boolean,
  ) {
    const u = size / 2 + x * density - 0.5,
      v = size / 2 + z * density - 0.5;
    const r = radius * density;
    const x0 = Math.max(1, Math.floor(u - r)),
      x1 = Math.min(size - 2, Math.ceil(u + r));
    const z0 = Math.max(1, Math.floor(v - r)),
      z1 = Math.min(size - 2, Math.ceil(v + r));
    const c = Math.cos(heading),
      s = Math.sin(heading);
    let dirty = false;
    for (let j = z0; j <= z1; j++)
      for (let i = x0; i <= x1; i++) {
        const idx = j * size + i;
        const dx = (i - u) / density,
          dz = (j - v) / density;
        const old = pixels[idx];
        if (erase) {
          if (!old) continue;
          const remain = clamp(((dx * dx + dz * dz) / (radius * radius) - 0.28) * 1.39, 0, 1);
          pixels[idx] = Math.round(old * remain);
        } else {
          const along = dx * c + dz * s,
            side = Math.abs(dz * c - dx * s);
          if (Math.abs(along) > 0.113 || side > width * 0.5) continue;
          const lug = (along + phase + side * 0.61) / 0.099;
          const rib = clamp(1.76 - 5.6 * Math.abs(lug - Math.round(lug)), 0, 1);
          const edge = clamp((0.5 - side / width) * 8, 0, 1) * clamp((0.113 - Math.abs(along)) * 40, 0, 1);
          pixels[idx] = Math.round(old + (60 + 193 * rib - old) * edge);
        }
        if (pixels[idx] !== old) dirty = true;
      }
    if (!dirty) return;
    region.min.x = Math.min(region.min.x, x0);
    region.min.y = Math.min(region.min.y, z0);
    region.max.x = Math.max(region.max.x, x1 + 1);
    region.max.y = Math.max(region.max.y, z1 + 1);
  }
  function erase(p: T.Vector3, radius: number) {
    mark(p.x, p.z, radius, 0, 0, 0, true);
  }
  ground.userData.eraseTread = erase;
  return {
    print(x: number, z: number, heading: number, width: number, phase: number) {
      mark(x, z, 0.16, heading, width, phase, false);
    },
    erase,
    flush() {
      if (region.isEmpty()) return;
      // Three r175's general copyTextureToTexture reads five UNPACK states
      // back from the driver per patch. This private RedFormat texture has
      // a fixed row length, no Y flip and no alpha. Never wait for readback.
      const handle = (gl.properties.get(texture) as { __webglTexture?: WebGLTexture }).__webglTexture;
      if (handle && !context.isContextLost()) {
        const { x, y } = region.min;
        gl.state.bindTexture(context.TEXTURE_2D, handle);
        try {
          context.pixelStorei(context.UNPACK_FLIP_Y_WEBGL, 0);
          context.pixelStorei(context.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
          context.pixelStorei(context.UNPACK_ROW_LENGTH, size);
          context.texSubImage2D(
            context.TEXTURE_2D,
            0,
            x,
            y,
            region.max.x - x,
            region.max.y - y,
            context.RED,
            context.UNSIGNED_BYTE,
            pixels,
            y * size + x,
          );
        } finally {
          context.pixelStorei(context.UNPACK_ROW_LENGTH, 0);
          gl.state.unbindTexture();
        }
      } else texture.needsUpdate = true;
      region.makeEmpty();
    },
    dispose() {
      delete ground.userData.eraseTread;
      material.onBeforeCompile = original;
      material.needsUpdate = true;
      texture.dispose();
    },
  };
}

// Bake the upward-facing skin of each fixed slab once, in world XZ.
// This keeps the actual tilted edges and flat crowns, without raycasting
// the detailed rock mesh for each tire on every frame.
function rockSurface(geometry: T.BufferGeometry, matrix: T.Matrix4) {
  const n = 56;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  const p = geometry.getAttribute('position');
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const box = geometry.boundingBox!.clone().applyMatrix4(matrix);
  const sx = (n - 1) / (box.max.x - box.min.x),
    sz = (n - 1) / (box.max.z - box.min.z);
  const heights = new Float32Array(n * n).fill(box.min.y);
  const project = (v: T.Vector3, index: number) => {
    v.fromBufferAttribute(p, geometry.index?.getX(index) ?? index).applyMatrix4(matrix);
    v.x = (v.x - box.min.x) * sx;
    v.z = (v.z - box.min.z) * sz;
  };
  for (let k = 0; k < (geometry.index?.count ?? p.count); k += 3) {
    project(a, k);
    project(b, k + 1);
    project(c, k + 2);
    const x0 = Math.ceil(Math.min(a.x, b.x, c.x)),
      x1 = Math.floor(Math.max(a.x, b.x, c.x));
    const z0 = Math.ceil(Math.min(a.z, b.z, c.z)),
      z1 = Math.floor(Math.max(a.z, b.z, c.z));
    b.sub(a);
    c.sub(a);
    const det = b.x * c.z - b.z * c.x;
    if (det >= -1e-8) continue;
    for (let j = z0; j <= z1; j++)
      for (let i = x0; i <= x1; i++) {
        const u = ((i - a.x) * c.z - (j - a.z) * c.x) / det;
        const v = ((j - a.z) * b.x - (i - a.x) * b.z) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        heights[j * n + i] = Math.max(heights[j * n + i], a.y + u * b.y + v * c.y);
      }
  }
  function at(x: number, z: number) {
    const u = (x - box.min.x) * sx,
      v = (z - box.min.z) * sz;
    if (u < 0 || v < 0 || u >= n - 1 || v >= n - 1) return box.min.y;
    const i = Math.floor(u),
      j = Math.floor(v),
      k = j * n + i;
    const low = heights[k] + (u - i) * (heights[k + 1] - heights[k]);
    const high = heights[k + n] + (u - i) * (heights[k + n + 1] - heights[k + n]);
    return low + (v - j) * (high - low);
  }
  // Test the rolling envelope at the centre and both shoulders of a tire.
  return (x: number, z: number, r: number, width: number, cos: number, sin: number, ground: number) => {
    let best = ground;
    for (let i = -4; i <= 4; i++) {
      const d = i * 0.235 * r;
      const offset = r - Math.sqrt(Math.max(0, r * r - d * d));
      const wx = x + d * cos,
        wz = z + d * sin;
      const tx = width * 0.4 * sin,
        tz = width * 0.4 * cos;
      best = Math.max(best, Math.max(at(wx, wz), at(wx + tx, wz - tz), at(wx - tx, wz + tz)) - offset);
    }
    return best;
  };
}

// Only the exposed stones large enough to lift a tire enter the contact
// grid. Their centres and crown heights come from the rendered transforms.
export function stoneGrid() {
  type Stone = {
    x: number;
    z: number;
    r: number;
    top: number;
    floor: number;
    mesh?: T.InstancedMesh;
    index: number;
    profile?: ReturnType<typeof rockSurface>;
  };
  const cells = new Map<number, Stone[]>(),
    loose = new Map<number, Stone[]>();
  function add(
    x: number,
    z: number,
    r: number,
    top: number,
    floor = 0,
    mesh?: T.InstancedMesh,
    index = 0,
    profile?: Stone['profile'],
  ) {
    const stone = { x, z, r, top, floor, mesh, index, profile };
    const id = Math.floor(x) + 64 * Math.floor(z);
    let group = loose.get(id);
    if (!group) loose.set(id, (group = []));
    group.push(stone);
    if (r <= 0.026) return;
    for (let j = Math.floor(z - r - 0.32); j <= Math.floor(z + r + 0.32); j++)
      for (let i = Math.floor(x - r - 0.32); i <= Math.floor(x + r + 0.32); i++) {
        const key = i + j * 64;
        let bucket = cells.get(key);
        if (!bucket) cells.set(key, (bucket = []));
        bucket.push(stone);
      }
  }
  function addSlab(x: number, z: number, r: number, geometry: T.BufferGeometry, matrix: T.Matrix4) {
    add(x, z, r * 1.26, 0, 0, undefined, 0, rockSurface(geometry, matrix));
  }
  function contact(x: number, z: number, rad: number, width: number, c: number, s: number, floor: number) {
    const bucket = cells.get(Math.floor(x) + 64 * Math.floor(z));
    if (!bucket) return floor;
    let high = floor;
    for (const rock of bucket) {
      const dx = rock.x - x,
        dz = rock.z - z;
      const lateral = Math.max(0, Math.abs(dz * c - dx * s) - width * 0.38);
      if (lateral >= rock.r) continue;
      if (rock.profile) {
        if (Math.abs(dx * c + dz * s) < rock.r + rad) high = rock.profile(x, z, rad, width, c, s, high);
        continue;
      }
      const along = Math.abs(dx * c + dz * s);
      // Minkowski sum of the rounded rock and the wheel's rolling circle.
      const span = rock.r + rad;
      if (along >= span) continue;
      const crown = rock.top - (lateral * lateral) / (rock.r * 1.65);
      high = Math.max(high, crown + Math.sqrt(span * span - along * along) - span);
    }
    return high;
  }
  // Settle loose gravel with the soil below it. Visible transforms and
  // wheel contacts reference the same stone, including after a brush stroke.
  function settleGravel(ground: T.Mesh, x: number, z: number, radius: number) {
    for (let j = Math.floor(z - radius); j <= Math.floor(z + radius); j++)
      for (let i = Math.floor(x - radius); i <= Math.floor(x + radius); i++) {
        const group = loose.get(i + j * 64);
        if (!group) continue;
        for (const rock of group) {
          if (!rock.mesh || (rock.x - x) ** 2 + (rock.z - z) ** 2 > radius ** 2) continue;
          const floor = altitude(ground, rock.x, rock.z);
          const shift = floor - rock.floor;
          if (Math.abs(shift) < 0.0002) continue;
          rock.top += shift;
          rock.floor = floor;
          const attribute = rock.mesh.instanceMatrix;
          attribute.array[rock.index * 16 + 13] += shift;
          attribute.addUpdateRange(rock.index * 16 + 13, 1);
          attribute.needsUpdate = true;
        }
      }
  }
  return { add, addSlab, contact, settleGravel };
}

type Suspension = {
  height: number;
  pitch: number;
  roll: number;
  up: number;
  tilt: number;
  lean: number;
  run?: Traverse;
};
const suspension = new WeakMap<Rig, Suspension>();
function settle(
  rig: Rig,
  run: Traverse | undefined,
  dt: number,
  height: number,
  pitch: number,
  roll: number,
) {
  let spring = suspension.get(rig);
  if (!run && spring) {
    spring.height = height;
    spring.pitch = pitch;
    spring.roll = roll;
    spring.up = spring.tilt = spring.lean = 0;
    spring.run = undefined;
    return spring;
  }
  if (!spring || spring.run !== run) {
    spring = { height, pitch, roll, up: 0, tilt: 0, lean: 0, run };
    suspension.set(rig, spring);
    return spring;
  }
  // A damped sprung mass follows the axle plane. Substeps bound the energy
  // injected on rough ground when a mobile frame takes longer than usual.
  for (let left = Math.min(0.1, dt); left > 0; left -= 1 / 120) {
    const step = Math.min(left, 1 / 120);
    spring.up += ((height - spring.height) * 400 - spring.up * 24) * step;
    spring.tilt += ((pitch - spring.pitch) * 306 - spring.tilt * 20) * step;
    spring.lean += ((roll - spring.roll) * 337 - spring.lean * 21) * step;
    spring.height += spring.up * step;
    spring.pitch += spring.tilt * step;
    spring.roll += spring.lean * step;
  }
  return spring;
}

const contacts = new WeakMap<
  Rig,
  {
    x: number;
    z: number;
    angle: number;
    scale: number;
    level: number;
    pitch: number;
    roll: number;
    revision: number;
  }
>();
const hit = new T.Vector3(),
  dir = new T.Vector3();
export function groundRig(
  ground: T.Mesh,
  rig: Rig,
  group: T.Group,
  heading: number,
  dt: number,
  run?: Traverse,
  bed?: ReturnType<typeof trackBed>,
  platform?: BaySurface,
) {
  const c = Math.cos(heading),
    s = Math.sin(heading),
    scale = group.scale.x;
  const { wheels, spec } = rig;
  const middle = (spec.axles[0] + spec.axles.at(-1)!) * 0.5;
  let total = 0,
    rise = 0,
    roll = 0;
  for (const wheel of wheels) {
    const { center } = wheel;
    const x = group.position.x + (c * center.x - s * center.z) * scale;
    const z = group.position.z + (s * center.x + c * center.z) * scale;
    const radius = wheel.radius * scale;
    const centerY = altitude(ground, x, z);
    // The contact patch bridges a rut narrower than the rolling radius.
    const stride = radius * 0.56;
    const soil = Math.max(
      centerY,
      Math.max(
        altitude(ground, x + c * stride, z + s * stride),
        altitude(ground, x - c * stride, z - s * stride),
      ) -
        radius * 0.1715,
    );
    const metal = platform?.surface(x, z) ?? -Infinity;
    wheel.onDeck = metal > soil;
    if (platform && wheel.onDeck) {
      // Follow the same inclined plane as the ramp mesh, including the
      // rolling radius at the breakover and the flush lip at ground level.
      const step = radius * 0.23;
      wheel.height = Math.max(metal, Math.max(
        platform.surface(x + c * step, z + s * step),
        platform.surface(x - c * step, z - s * step),
      ) - radius * 0.02681);
    } else {
      const stones = ground.userData.wheelStones as ReturnType<typeof stoneGrid> | undefined;
      wheel.height = stones?.contact(x, z, radius, (wheel.width ?? 0.105) * scale, c, s, soil) ?? soil;
    }
    wheel.rock = wheel.height - soil;
    total += wheel.height;
    if (center.x > spec.axles.at(-1)! - 0.09) rise += wheel.height;
    if (center.x < spec.axles[0] + 0.09) rise -= wheel.height;
    roll += Math.sign(center.z) * wheel.height;
  }
  const grade = rise / (2 * scale * (spec.axles.at(-1)! - spec.axles[0]));
  const spring = settle(
    rig,
    run,
    dt,
    total / wheels.length - middle * scale * grade,
    grade,
    roll / (wheels.length * scale * spec.track),
  );
  const incline = spring.pitch,
    bank = spring.roll;
  group.position.y = spring.height - 0.003;
  // The chassis bottoms on a bump stop before an axle can pass through it.
  for (const { height, center } of wheels) {
    group.position.y = Math.max(
      group.position.y,
      height - scale * (0.065 + center.x * incline + center.z * bank),
    );
  }
  group.rotation.set(-Math.atan(bank), -heading, Math.atan(incline), 'YXZ');
  for (const wheel of wheels) {
    const { center, spin, steer, radius } = wheel;
    const dy = (wheel.height - group.position.y) / scale - center.x * incline - center.z * bank;
    const compression = clamp(dy + radius - center.y, -0.091, 0.074);
    steer.position.y += compression;
    if (!run || !bed) {
      spin.rotation.z = steer.rotation.y = 0;
      wheel.last.x = Infinity;
      wheel.travel = 0;
      continue;
    }
    const tangential = run.speed - run.yawRate * center.z * scale;
    const lateral = run.yawRate * center.x * scale;
    // Limit steering travel at low speed. A tight differential turn also
    // scrubs sideways instead of swivelling the motor through the chassis.
    const target = clamp(Math.atan(lateral / (Math.abs(tangential) < 0.01 ? 0.01 : tangential)), -0.48, 0.48);
    steer.rotation.y = T.MathUtils.damp(steer.rotation.y, -target, 15, dt);
    const turn = -steer.rotation.y;
    const surfaceSpeed = tangential * Math.cos(turn) + lateral * Math.sin(turn);
    if (Math.abs(surfaceSpeed) < 0.003) continue;
    const travel = surfaceSpeed * (1 + run.slip * 0.5) * dt;
    spin.rotation.z -= travel / (radius * scale);
    wheel.travel = ((wheel.travel || 0) + travel) % 0.099;
    const x = group.position.x + (c * center.x - s * center.z) * scale;
    const z = group.position.z + (s * center.x + c * center.z) * scale;
    hit.set(x, wheel.height, z);
    if (hit.distanceToSquared(wheel.last) < 0.108 ** 2) continue;
    wheel.last.copy(hit);
    if (wheel.rock > 0.012 || (platform && platform.surface(x, z) >= wheel.height - .012)) continue;
    dir.set(Math.cos(heading + turn), 0, Math.sin(heading + turn)).multiplyScalar(-Math.sign(surfaceSpeed));
    const energy = clamp(Math.abs(surfaceSpeed) * 0.33 + run.slip, 0, 1);
    pressWheel(ground, hit, dir, (clamp(0.88 + dy * 5 + run.slip, 0.44, 1.62) * 4) / wheels.length, energy);
    bed.print(
      x,
      z,
      heading + turn,
      clamp((wheel.width ?? radius * 0.86) * scale, 0.096, 0.195),
      wheel.travel,
    );
  }
  const contact = rig.contact;
  contact.visible = true;
  // A stationary vehicle may still have soil brushed under its tires.
  // Only rebuild the conforming contact mesh when this pose or terrain changed.
  const revision = (ground.geometry.attributes.position as T.BufferAttribute).version;
  const cached = contacts.get(rig);
  if (
    cached &&
    cached.x === group.position.x &&
    cached.z === group.position.z &&
    cached.angle === heading &&
    cached.scale === scale &&
    Math.abs(cached.level - group.position.y) < 0.0006 &&
    Math.abs(cached.pitch - incline) < 0.0006 &&
    Math.abs(cached.roll - bank) < 0.0006 &&
    cached.revision === revision
  )
    return incline;
  const state = cached ?? { x: 0, z: 0, angle: 0, scale: 0, level: 0, pitch: 0, roll: 0, revision: 0 };
  state.level = group.position.y;
  state.pitch = incline;
  state.roll = bank;
  state.x = group.position.x;
  state.z = group.position.z;
  state.angle = heading;
  state.scale = scale;
  state.revision = revision;
  if (!cached) contacts.set(rig, state);
  const positions = contact.geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const localX = positions.getX(i),
      localZ = positions.getZ(i);
    const x = group.position.x + (c * localX - s * localZ) * scale;
    const z = group.position.z + (s * localX + c * localZ) * scale;
    positions.setY(
      i,
      (Math.max(altitude(ground, x, z) + 0.004, (platform?.surface(x, z) ?? -Infinity) + 0.009)
        - group.position.y) / scale - localX * incline - localZ * bank,
    );
  }
  positions.needsUpdate = true;
  return incline;
}
