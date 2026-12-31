import { roverSound } from './roverSound';
import * as T from 'three';
import { base, clamp, outcrops, sites, smooth, type Traverse } from '@/lib/expedition';
import { alongBay, acrossBay, bay, dockHeading, wings } from '@/lib/landerLayout';
import { createFlightModels } from '../navigation/flight/flightModels';
import { driveScale, type Rig } from '../vehicle/articulation';
import { release } from '../vehicle/rover';
import { altitude, groundRig, stoneGrid, type trackBed } from './surface';

const occluders = [
  { ...base, r: 2.14, lift: 2.73 },
  ...wings.map(w => ({ ...w, lift: 1.69 })),
];

function mineral(detail: number) {
  // Low-frequency fracture planes under a finer eroded surface. Rounding the
  // normals across the duplicated polyhedron seams keeps distant ridges smooth.
  const shape = new T.DodecahedronGeometry(1, detail);
  const p = shape.attributes.position,
    normals = shape.attributes.normal;
  const v = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const { x, y, z } = v;
    const slope = y + 0.18 * x - 0.064 * z;
    const bedding = Math.sin(18 * slope + Math.cos(x * 4 + z * 5) * 0.78);
    const r =
      1 +
      0.122 * Math.sin(x * 4 + y * 3) * Math.cos(z * 3) +
      0.059 * Math.sin(7 * y + 4 * z) +
      0.023 * bedding +
      0.012 * Math.cos(21 * x + 12 * z);
    v.multiplyScalar(r);
    p.setXYZ(i, v.x, Math.min(v.y, 0.695 + 0.11 * x + 0.049 * z) + 0.018 * bedding, v.z);
  }
  shape.computeVertexNormals();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize().multiplyScalar(0.63);
    v.x += normals.getX(i) * 0.37;
    v.y += normals.getY(i) * 0.37;
    v.z += normals.getZ(i) * 0.37;
    v.normalize();
    normals.setXYZ(i, v.x, v.y, v.z);
  }
  return shape;
}

function stoneMaterial(ground: T.Mesh, color = 0xffffff) {
  const stone = new T.MeshStandardMaterial({ roughness: 0.94, color });
  // Reference the terrain's existing maps in uniforms. The terrain is their
  // only owner, so switching or disposing a drive never evicts those textures.
  const floor = ground.material as T.MeshStandardMaterial;
  stone.onBeforeCompile = (shader) => {
    shader.uniforms.uDustMap = { value: floor.map };
    shader.uniforms.uGrain = { value: floor.normalMap };
    shader.vertexShader =
      'varying vec3 vRock;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRock=position;');
    shader.fragmentShader =
      'uniform sampler2D uDustMap;uniform sampler2D uGrain;varying vec3 vRock;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec2 gritUV = vec2(vRock.x+.37*vRock.z,vRock.y+.61*vRock.z)*.32;
        vec3 grit = texture2D(uDustMap,gritUV).rgb;
        vec3 relief = texture2D(uGrain,gritUV*.47).rgb*2.-1.;
        float strata=sin(vRock.y*26.+vRock.x*2.+sin(5.*vRock.z));
        float ambient=.31+.69*smoothstep(-.31,.56,vRock.y);
        float gravel=dot(grit,vec3(.84,.81,.7));
        diffuseColor.rgb*=vec3(1.11,.94,.84)*(.53+1.05*gravel+.048*strata+.4*relief.g)*ambient;
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        normal=normalize(normal+vec3(relief.xy*.49,.0));
      `,
        );
  };
  return stone;
}

// Sedimentary benches and scree fans outside the drivable basin. Two
// ridgelines at different distances give true parallax as the rover turns.
function escarpment(ground: T.Mesh, lite: boolean) {
  const arcs = lite ? 336 : 588,
    bands = lite ? 8 : 13;
  const coords: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const c = new T.Color(),
    { sin, cos } = Math;
  for (let row = 0; row < 2; row++) {
    const origin = coords.length / 3;
    for (let j = 0; j <= bands; j++) {
      const u = j / bands;
      for (let i = 0; i <= arcs; i++) {
        const a = (i * Math.PI * 2) / arcs;
        const q = a + row * 1.167;
        const fold =
          sin(4 * q + 0.39 * sin(14 * q)) + 0.38 * sin(11 * q) + 0.15 * cos(23 * q) + 0.073 * sin(54 * q);
        const grain = (sin(97 * q + u * 6.1) + 0.44 * cos(164 * q + 12 * u) + sin(23 * q - 8 * u)) * 0.048;
        const bench = smooth((u - 0.48) / 0.32);
        const cut = smooth((u - 0.68) / 0.31);
        const crag = 0.12 * sin(52 * q + 2.9 * fold) + 0.046 * cos(131 * q + fold) + 0.027 * cos(188 * q);
        const height = (row ? 3.73 : 1.73) + (row ? 1.38 : 0.89) * fold + crag;
        const radius =
          (row ? 36 : 23) + u * 9 - 2.35 * bench + fold * 1.45 + 0.21 * sin(31 * q + u * 2.3) + grain * 2;
        const x = cos(a) * radius,
          z = sin(a) * radius;
        const level =
          height * (0.47 * u + 0.58 * bench - 0.42 * cut) +
          grain * (row ? 2.2 : 1.4) -
          0.86 * (1 - smooth(u * 2.6));
        coords.push(x, level + altitude(ground, x, z) * 0.56, z);
        const strata = 0.064 * sin(23 * level + fold) + 0.047 * cos(43 * level + 13 * q);
        c.setRGB(0.23, 0.089, 0.046).multiplyScalar(0.71 + strata + 0.12 * fold + 0.16 * u);
        colors.push(c.r, c.g, c.b);
        if (j < bands && i < arcs) {
          const n = origin + j * (arcs + 1) + i;
          indices.push(n, n + 1, n + arcs + 1, n + 1, n + arcs + 2, n + arcs + 1);
        }
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = stoneMaterial(ground);
  material.side = T.DoubleSide;
  material.vertexColors = true;
  const hills = new T.Mesh(geometry, material);
  hills.receiveShadow = true;
  return hills;
}

// The approach, selector and drive share one seeded landscape. The same
// rock transforms drive both the visible surface and suspension.
export function makeLandscape(ground: T.Mesh, lite: boolean) {
  const land = new T.Group();
  land.add(escarpment(ground, lite));
  const stones = stoneGrid();
  ground.userData.wheelStones = stones;
  const scree = [
    [-1.31, -1.17, 0.117],
    [-1.19, -1.04, 0.077],
    [-0.86, -2.03, 0.126],
    [0.63, -1.26, 0.111],
    [0.76, -1.38, 0.063],
  ];
  let seed = 21398;
  function rand() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const stone = stoneMaterial(ground);
  const transform = new T.Object3D(),
    color = new T.Color();
  for (let layer = 0; layer < 3; layer++) {
    seed = 21398 + layer * 371;
    const far = layer === 2,
      small = layer === 0;
    const count = small ? (lite ? 1120 : 1730) : far ? 47 : outcrops.length;
    const rocks = new T.InstancedMesh(mineral(small ? 0 : far ? (lite ? 1 : 2) : 4), stone, count);
    if (small) rocks.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < count; i++) {
      const theta = i * 2.39996,
        radial = far ? 18 + rand() * 8 : 0.48 + rand() * 15.8;
      const fixed =
        layer === 1
          ? outcrops[i]
          : small && i < scree.length
            ? { x: scree[i][0], z: scree[i][1], r: scree[i][2] }
            : null;
      const x = fixed?.x ?? radial * Math.cos(theta),
        z = fixed?.z ?? radial * Math.sin(theta);
      let r = fixed?.r ?? (far ? 0.63 + rand() * 1.7 : 0.008 + rand() ** 6 * (i < 1120 ? 0.135 : 0.055));
      // Keep loose scree clear of the hinge and ramp lip on every tier.
      if (small && Math.abs(acrossBay(x, z)) < bay.halfWidth + .19 &&
          alongBay(x, z) > bay.hinge && alongBay(x, z) < bay.toe + .22) r = Math.min(r, .009);
      const floor = altitude(ground, x, z);
      transform.position.set(x, floor - r * (far ? 0.238 : small ? 0.142 : 0.27), z);
      transform.rotation.set(rand() * 0.2, rand() * 6.28, rand() * 0.22);
      transform.scale.set(r, (far ? 0.44 + rand() * 0.31 : 0.52 + rand() * 0.44) * r, r * (far ? 1.5 : 1));
      if (small) stones.add(x, z, r, transform.position.y + transform.scale.y * 0.69, floor, rocks, i);
      transform.updateMatrix();
      if (layer === 1) stones.addSlab(x, z, r, rocks.geometry, transform.matrix);
      rocks.setMatrixAt(i, transform.matrix);
      rocks.setColorAt(i, color.setHSL(0.042, 0.18 + rand() * 0.28, 0.16 + rand() * 0.173, T.SRGBColorSpace));
    }
    rocks.receiveShadow = true;
    rocks.castShadow = layer === 1 || small;
    land.add(rocks);
  }
  return land;
}

export function createTraverseScene(
  run: Traverse,
  ground: T.Mesh,
  bed: ReturnType<typeof trackBed>,
  redraw: () => void,
) {
  const field = new T.Group();
  const abort = new AbortController();
  const models = createFlightModels((x, z) => altitude(ground, x, z));
  const landerMaterials = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>();
  models.exhaust.visible = false;
  models.deploy(1);
  field.add(models.group);
  void models
    .prepare(abort.signal)
    .then(() => {
      if (abort.signal.aborted) return;
      const floor = models.fitSurface(models.ship.quaternion);
      models.ship.position.set(base.x, floor, base.z);
      models.deploy(1);
      models.ship.traverse((node) => {
        if (node instanceof T.Mesh) {
          node.castShadow = node.receiveShadow = true;
          const original = node.material;
          if (original instanceof T.MeshStandardMaterial && !(original.map instanceof T.DataTexture)) {
            let dusty = landerMaterials.get(original);
            if (!dusty) {
              dusty = original.clone();
              dusty.color.multiply(new T.Color(0xb59c89));
              dusty.roughness = Math.max(0.56, dusty.roughness);
              dusty.envMapIntensity = 0.42;
              landerMaterials.set(original, dusty);
            }
            node.material = dusty;
          }
        }
      });
      redraw();
    })
    .catch(() => {
      if (!abort.signal.aborted) run.alert('Lander offline · rover bay available');
    });
  // Each deposit has its own fractured outline, albedo and lamination.
  const samples = sites.map((site, index) => {
    const core = mineral(4);
    const p = core.attributes.position;
    const vein = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const tilt = y + 0.26 * Math.sin(index * 5) * x + 0.24 * z;
      const seam = Math.sin(tilt * (11 + index) + Math.sin(3 * z + x * 5) * 0.45);
      const relief = 0.78 + 0.104 * Math.sin(14 * x + 8 * z + index) * Math.sin(10 * y) + 0.065 * seam;
      const fleck = Math.sin(x * 23 + z * 7) * Math.sin(y * 19 + z * 23);
      const light =
        index === 5
          ? 1 - 0.66 * smooth((fleck - 0.42) * 3)
          : 0.69 + 0.18 * seam + 0.38 * smooth((fleck - 0.39) * 3);
      vein.set([light, light, light], i * 3);
      p.setXYZ(i, x * relief, y * (0.68 + 0.043 * index) + 0.045 * seam, z * (relief + 0.085));
    }
    core.setAttribute('color', new T.BufferAttribute(vein, 3));
    core.computeVertexNormals();
    const stone = stoneMaterial(ground, site.color);
    stone.vertexColors = true;
    const sample = new T.Mesh(core, stone);
    sample.rotation.y = site.x * 0.8;
    core.center();
    const extent = core.boundingBox!.getSize(new T.Vector3());
    sample.scale.set(0.084 / extent.x, 0.114 / extent.y, 0.081 / extent.z);
    sample.castShadow = sample.receiveShadow = true;
    const halo = new T.Mesh(
      new T.RingGeometry(0.225, 0.237, 40).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0xe4ff80, transparent: true, side: T.DoubleSide, depthWrite: false }),
    );
    const marker = new T.Mesh(
      new T.OctahedronGeometry(0.069),
      new T.MeshBasicMaterial({ color: 0xe4ff80, wireframe: true }),
    );
    field.add(sample, halo, marker);
    return { sample, halo, marker, height: sample.scale.y * -core.boundingBox!.min.y - 0.002 };
  });
  const beam = new T.Mesh(
    new T.RingGeometry(0.993, 1, 60).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0xd8ff53, transparent: true, depthWrite: false, side: T.DoubleSide }),
  );
  field.add(beam);
  const sound = roverSound(run);
  let azimuth = run.camera;
  let grade = 0,
    started = false,
    timer = 0;
  const focus = new T.Vector3(),
    chase = new T.Vector3(),
    rockTarget = new T.Vector3(),
    wrist = new T.Vector3(),
    carried = new T.Vector3();
  const view = new T.Vector3();
  const rotation = new T.Quaternion(),
    gripRotation = new T.Quaternion();
  let fitted = false,
    holding = false,
    released = false;
  function frame(dt: number, rig: Rig, group: T.Group, camera: T.PerspectiveCamera) {
    if (run.paused && started) return;
    if (!run.paused) {
      timer += dt;
      // Bound simulation time after tab suspension and substep on slower devices.
      for (let remaining = dt; remaining > 0; remaining -= 1 / 60)
        run.tick(Math.min(remaining, 1 / 60), rig.reach, grade);
    }
    const { x, z, heading: h, sequence: time } = run;
    group.position.set(x, 0, z);
    group.scale.setScalar(driveScale);
    const site = sites[run.target];
    // Set the grasp at the real stone centre. Nothing follows the wrist
    // until the finger faces have actually met the specimen.
    if (site) rockTarget.set(site.x, altitude(ground, site.x, site.z) + samples[run.target].height, site.z);
    rig.resetParts(0);
    grade = groundRig(ground, rig, group, h, dt, run, bed, models.profile);
    rig.pose(0, true, run.arm, time, rockTarget);
    if (!site || time < 1.53) fitted = holding = released = false;
    if (site && time >= 1.53 && !fitted) {
      rig.fitGrip(samples[run.target].sample);
      fitted = true;
    }
    if (site && time >= 2.03 && !holding) {
      rig.pinch.getWorldPosition(carried);
      if (carried.distanceTo(rockTarget) > 0.012) {
        run.target = -1;
        run.sequence = 0;
        run.alert('Outside arm reach · approach from flatter ground');
      } else {
        gripRotation
          .copy(rig.pinch.getWorldQuaternion(rotation))
          .invert()
          .multiply(samples[run.target].sample.quaternion);
        holding = true;
      }
    }
    samples.forEach(({ sample, halo, marker, height }, i) => {
      const s = sites[i],
        y = altitude(ground, s.x, s.z);
      const picked = i === run.target && holding;
      sample.visible = !run.found.has(i);
      if (!picked) {
        sample.position.set(s.x, y + height, s.z);
        sample.rotation.set(0, s.x * 0.8, 0);
      } else {
        if (!released) {
          rig.pinch.getWorldPosition(carried);
          sample.quaternion.copy(rig.pinch.getWorldQuaternion(rotation)).multiply(gripRotation);
          released = time >= 3.66;
        }
        sample.position.copy(carried);
        if (released) {
          // Release above the open canister and fall under Mars gravity.
          const drop = 0.5 * 3.71 * (time - 3.66) ** 2;
          sample.position.y -= drop;
          if (drop > 0.32) sample.visible = false;
        }
      }
      halo.visible = marker.visible =
        sample.visible && run.discovered.has(i) && !picked && (i !== run.target || time < 0.47);
      halo.position.set(s.x, y + 0.037, s.z);
      halo.material.opacity = 0.52 + 0.2 * Math.sin(timer * 4);
      marker.position.set(s.x, y + 0.46 + 0.055 * Math.sin(timer * 3), s.z);
      marker.rotation.y = timer;
    });
    beam.visible = run.scan > 1.65;
    if (beam.visible) {
      beam.position.set(x, group.position.y + 0.072, z);
      beam.scale.setScalar((7 * (3.6 - run.scan)) / 1.95);
      beam.material.opacity = (run.scan - 1.65) * 0.4;
    }
    const close = smooth(time / 0.73) - smooth((time - 4.56) / 0.94);
    const stow = smooth((time - 2.17) / 1.1) - smooth((time - 4.32) / 1.03);
    // Turn along an arc so the camera never cuts straight through the rover.
    const dock = 1 - smooth((Math.hypot(x - base.x, z - base.z) - 3.5) / 2.27);
    const portrait = camera.aspect < 0.8;
    const u = alongBay(x, z);
    const onRamp = (1 - smooth((u - bay.parking) / (bay.toe + 1 - bay.parking))) *
      (1 - smooth((Math.abs(acrossBay(x, z)) - .7) / .55)) * smooth((u - 1.8) / 1.2);
    const lane = (portrait ? -0.19 : -0.34) + Math.min(0.15, Math.abs(run.speed) * 0.073);
    // Look back along the deployment lane while parked facing out. A rover
    // returning nose-first already has the lander in its normal chase view.
    const parked = onRamp * smooth(Math.cos(h - dockHeading));
    const shoulder = T.MathUtils.lerp(lane, portrait ? -2.85 : -2.52, parked);
    const targetYaw = run.camera + shoulder;
    // See between each pair of pads, then follow the real pinch point.
    // A lateral grip needs a front three-quarter view at the ground.
    const follow = smooth((time - 0.52) / 0.53) - smooth((time - 4.15) / 0.57);
    const jawView = 1.74 + 0.79 * Math.abs(rig.gripAxis.z) * (1 - stow);
    const destination =
      targetYaw +
      Math.atan2(Math.sin(jawView - targetYaw), Math.cos(jawView - targetYaw)) * smooth(close * 2.45);
    if (follow > 0) rig.pinch.getWorldPosition(wrist);
    if (!started) azimuth = destination;
    const delta = destination - azimuth;
    azimuth += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-(close > 0 ? 7.1 : 19) * dt));
    const orbit = h + azimuth;
    const pitch = run.pitch * (1 - close);
    // Frame the chassis in portrait when looking broadside. The ordinary
    // forward look-ahead would otherwise push the rear wheels off-screen.
    const sideView = Math.abs(Math.sin(azimuth));
    const framing = portrait ? clamp((0.68 - camera.aspect) / 0.23, 0, 1) * sideView : 0;
    const wideView = portrait ? 4.5 + 0.42 * framing : 3.51 + 0.22 * dock;
    const radius = wideView * T.MathUtils.lerp(run.zoom, 1, close) - (portrait ? 1.32 : 1.68) * close;
    const range = radius * Math.cos(pitch);
    const cx = T.MathUtils.lerp(x, wrist.x, follow * 0.78) - Math.cos(orbit) * range,
      cz = T.MathUtils.lerp(z, wrist.z, follow * 0.78) - Math.sin(orbit) * range;
    chase.set(
      cx,
      Math.max(
        altitude(ground, cx, cz) + 0.58,
        T.MathUtils.lerp(group.position.y + 1.41 - 0.76 * close + stow * 0.67, wrist.y + 0.54, follow) +
          radius * Math.sin(pitch),
      ),
      cz,
    );
    // Use distance to the line of sight, not just distance to the lens.
    // When orbiting behind the lander the legs can cross that ray first.
    const sightLengthSq = (cx - x) ** 2 + (cz - z) ** 2;
    let clearY = chase.y;
    for (const obstacle of occluders) {
      const along = clamp(
        ((obstacle.x - x) * (cx - x) + (obstacle.z - z) * (cz - z)) / Math.max(0.01, sightLengthSq),
        0, 1,
      );
      const d = Math.hypot(x + (cx - x) * along - obstacle.x, z + (cz - z) * along - obstacle.z);
      if (d >= obstacle.r + 0.54) continue;
      const cover = 1 - smooth((d - obstacle.r + 0.24) / 0.78);
      const y = group.position.y + 0.55 + obstacle.lift / Math.max(0.32, along - 0.2);
      clearY = Math.max(clearY, T.MathUtils.lerp(chase.y, y, cover));
    }
    chase.y = clearY + Math.min(0.165, Math.abs(run.speed) * 0.1) + (portrait ? 0.86 : 0.64) * onRamp;
    const lead = T.MathUtils.lerp(
      T.MathUtils.lerp(0.49, rig.spec.body[0] * driveScale * 0.55, framing),
      portrait ? -0.16 : -0.62,
      parked,
    );
    const aim = T.MathUtils.lerp(lead, rig.reach, close) - rig.reach * stow;
    focus.set(
      x + Math.cos(h) * aim,
      group.position.y + 0.52 - 0.26 * close + 0.47 * stow + 0.31 * onRamp,
      z + Math.sin(h) * aim,
    );
    if (follow > 0) {
      focus.lerp(wrist, follow);
      focus.y += follow * (0.11 - 0.22 * smooth((time - 3.5) / 0.6));
    }
    const ease = started ? 1 - Math.exp(-dt * (close > 0 ? 7.5 : 17)) : 1;
    camera.position.lerp(chase, ease);
    view.lerp(focus, follow > 0 ? 1 - Math.exp(-(8 + 9 * follow) * dt) : ease);
    camera.lookAt(view);
    sound(dt, rig, group, camera, grade, holding);
    const fov = camera.aspect < 0.85 ? 59 : 49;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    started = true;
  }
  return {
    field,
    frame,
    dispose() {
      abort.abort();
      models.dispose();
      for (const mat of landerMaterials.values()) mat.dispose();
      release(field);
    },
  };
}
