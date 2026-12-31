const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const T = require('three');

function load(path, mocks = {}) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(js, { exports, require: (id) => mocks[id] ?? require(id) });
  return exports;
}
const layout = load('lib/landerLayout.ts');
const sim = load('lib/expedition.ts', { './landerLayout': layout });
const { Traverse, sites, range, distance, base } = sim;
const landing = load('lib/landingInteraction.ts');
const { surfaceTopology } = load('lib/surfaceTopology.ts');
const surface = load('components/expedition/surface.ts', {
  '@/lib/expedition': sim,
  '@/lib/landingInteraction': landing,
});

function advance(run, seconds, reach = 0.86) {
  for (let i = 0; i < seconds * 60; i++) run.tick(1 / 60, reach, 0);
}
test('real GLB array hinges swing outward, fan open, match both radar footprints and release resources', () => {
  const { rigSolarWings } = load('components/navigation/flight/solarWings.ts', { '@/lib/landerLayout': layout });
  // Use the uploaded node transforms directly so a change in exporter
  // quaternion convention cannot silently fold the booms into the deck.
  const bytes = fs.readFileSync('public/models/insight-lander.glb');
  const data = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const model = new T.Group();
  const nodes = data.nodes.map(node => {
    const part = new T.Group();
    part.name = node.name;
    if (node.rotation) part.quaternion.fromArray(node.rotation);
    if (node.translation) part.position.fromArray(node.translation);
    if (node.scale) part.scale.fromArray(node.scale);
    return part;
  });
  data.nodes.forEach((node, i) => node.children?.forEach(id => nodes[i].add(nodes[id])));
  data.scenes[0].nodes.forEach(id => model.add(nodes[id]));
  model.updateMatrixWorld(true);
  const rig = rigSolarWings(model);
  const sheets = ['panel_l_root', 'panel_r_root'].map(id =>
    model.getObjectByName(id).getObjectByName('Pleated photovoltaic blanket'));
  assert.ok(sheets.every(s => !s.visible));
  let previous = 0;
  for (let i = 0; i <= 20; i++) {
    rig.deploy(i / 20);
    const [left, right] = sheets.map(s => s.getWorldPosition(new T.Vector3()).x);
    assert.ok(left < -0.84 && right > 0.84 && right - left >= previous - 1e-6);
    previous = right - left;
  }
  assert.ok(sheets.every(s => s.visible && s.castShadow && s.receiveShadow));
  assert.equal(sheets[0].material.map, sheets[1].material.map);
  const footprint = new T.Group();
  footprint.add(model);
  footprint.position.set(layout.base.x, 0, layout.base.z);
  footprint.rotation.y = layout.landingYaw;
  model.scale.setScalar(5.3 * layout.shipScale / 2.894);
  model.position.z = 0.125 * model.scale.z;
  footprint.updateMatrixWorld(true);
  for (const [i, sheet] of sheets.entries()) {
    const centre = sheet.getWorldPosition(new T.Vector3());
    const wing = layout.wings[i];
    assert.ok(distance(centre, wing) < .01);
    const points = sheet.geometry.attributes.position;
    const vertices = new Set();
    for (let k = 1; k < points.count; k += 6) {
      const p = new T.Vector3().fromBufferAttribute(points, k).applyMatrix4(sheet.matrixWorld);
      assert.ok(Math.abs(distance(p, centre) - wing.r) < .01);
      assert.ok(Math.abs(p.y - centre.y) < .001);
      vertices.add(p.x.toFixed(3) + ',' + p.z.toFixed(3));
    }
    assert.equal(vertices.size, 10);
  }
  const version = sheets[0].geometry.attributes.position.version;
  rig.deploy(1);
  assert.equal(sheets[0].geometry.attributes.position.version, version);
  let disposed = 0;
  for (const item of [sheets[0].material, sheets[0].material.map, ...sheets.map(s => s.geometry)])
    item.addEventListener('dispose', () => disposed++);
  rig.dispose();
  assert.equal(disposed, 4);
});
test('a rover can drive out, find the entrance, reverse up the ramp and switch only on deck', () => {
  const run = new Traverse();
  assert.equal(run.home, true);
  assert.ok(Math.abs(run.bearing) < 1e-6);
  run.throttle = 1;
  advance(run, 2.6);
  run.stop();
  assert.ok(layout.alongBay(run.x, run.z) > layout.bay.toe);
  assert.equal(run.home, false);
  run.returning = true;
  assert.equal(run.waypoint, layout.dock);
  run.throttle = -1;
  advance(run, 5);
  assert.ok(run.home && !run.returning);
  assert.equal(run.speed, 0);
  assert.ok(!layout.hitsLander(run.x, run.z));
  Object.assign(run, layout.fromBay(4, 2.1));
  run.returning = true;
  assert.equal(run.waypoint, layout.entrance);
  assert.equal(run.home, false);
});

test('the hull, both array edges and both ramp rails brake the rover without trapping it', () => {
  for (const [u, v, dir] of [[-5, 0, 0], [0, 7.6, Math.PI/2], [0, -7.6, -Math.PI/2],
      [4.5, 0, Math.PI/2], [4.5, 0, -Math.PI/2]]) {
    const run = Object.assign(new Traverse(), layout.fromBay(u, v), {
      heading: layout.dockHeading + dir, throttle: 1,
    });
    const start = { x: run.x, z: run.z };
    for (let frame = 0; frame < 300; frame++) {
      const before = run.speed;
      run.tick(1 / 60, 0.9, 0);
      assert.ok(Math.abs(before - run.speed) < 0.05);
      assert.ok(!layout.hitsLander(run.x, run.z));
    }
    assert.ok(distance(start, run) > 0.45);
    assert.equal(run.speed, 0);
    const stopped = { x: run.x, z: run.z };
    run.throttle = -1;
    advance(run, .6);
    assert.ok(distance(stopped, run) > .15);
  }
});

test('hinged ramp and deck match the wheel height function, with soil-only prints on all six wheelbases', () => {
  const { fleet } = load('components/vehicle/rover.ts', {
    '@/lib/performance': {},
    'three/examples/jsm/loaders/GLTFLoader.js': {},
    'three/examples/jsm/libs/meshopt_decoder.module.js': {},
  });
  const { createRoverBay } = load('components/navigation/flight/roverBay.ts', { '@/lib/landerLayout': layout });
  const model = createRoverBay(() => 0);
  model.deploy(1);
  model.root.updateMatrixWorld(true);
  const ramp = model.root.getObjectByName('Hinged ramp');
  for (const t of [0, .25, .5, .75, 1]) {
    const len = Math.hypot(layout.bay.hinge - layout.bay.toe, model.profile.deck - model.profile.toe);
    const p = ramp.localToWorld(new T.Vector3(.4, 0, len * t));
    const u = layout.alongBay(p.x, p.z);
    assert.ok(Math.abs(u - (layout.bay.hinge + (layout.bay.toe - layout.bay.hinge) * t)) < 1e-5);
    assert.ok(Math.abs(p.y - model.profile.surface(p.x, p.z)) < 1e-5);
  }
  const ground = new T.Mesh(new T.PlaneGeometry(32, 32, 32, 32));
  ground.geometry.userData.surfaceMeta = { size: 32, segments: 32 };
  for (const spec of Object.values(fleet)) {
    const group = new T.Group();
    group.scale.setScalar(1.32);
    const rig = { spec, wheels: [], contact: new T.Mesh(new T.PlaneGeometry(1, 1)) };
    for (const x of spec.axles) for (const side of [-1, 1]) {
      rig.wheels.push({ center: new T.Vector3(x, spec.radius, side * spec.track), radius: spec.radius,
        spin: new T.Group(), steer: new T.Group(), last: new T.Vector3(Infinity, 0, 0) });
    }
    let prints = 0, slope = 0;
    const bed = { print(x, z) {
      assert.equal(model.profile.surface(x, z), -Infinity);
      prints++;
    } };
    const run = new Traverse();
    for (const sign of [1, -1]) {
      run.speed = sign;
      for (let i = 0; i <= 240; i++) {
        const u = layout.bay.parking + (sign > 0 ? i : 240 - i) / 60;
        const p = layout.fromBay(u);
        group.position.set(p.x, 0, p.z);
        const grade = surface.groundRig(ground, rig, group, run.heading, 1/60, run, bed, model.profile);
        slope = Math.min(grade, slope);
        if (u === layout.bay.parking) assert.ok(rig.wheels.every(w => w.height === model.profile.deck));
        if (u > 7.2) assert.ok(rig.wheels.every(w => w.height === 0));
      }
    }
    assert.ok(prints > 0 && slope < -.18);
    assert.equal(group.scale.x, 1.32);
  }
  model.dispose();
});
test('motion, inertia, braking, arm limits and exclusion zones', () => {
  const run = new Traverse();
  assert.ok(run.home);
  run.keys.add('KeyW');
  run.keys.add('KeyR');
  advance(run, 0.5);
  assert.ok(run.speed > 0.4 && run.speed < 0.8);
  run.keys.add('Space');
  advance(run, 0.6);
  assert.equal(run.speed, 0);
  assert.ok(run.arm <= 0.78);
  run.stop();
  run.keys.add('KeyS');
  advance(run, 30);
  assert.ok(Math.hypot(run.x, run.z) <= range);
  Object.assign(run, layout.dock);
  advance(run, 4);
  assert.ok(distance(run, base) >= 3.09);
  run.stop();
  run.turn = 1;
  advance(run, 0.75);
  assert.ok(run.heading > 0.3);
});
test('every rover can align, close, lift and deposit each sample, with pause and no double count', () => {
  for (const reach of [0.651, 0.78, 0.494, 0.66, 0.548, 0.925].map((x) => x * 1.32)) {
    const run = new Traverse();
    run.collect();
    assert.equal(run.target, -1);
    assert.ok(run.scan > 0);
    for (const [index, sample] of sites.entries()) {
      run.x = sample.x - 1.7;
      run.z = sample.z;
      run.heading = 2.23;
      run.collect();
      assert.equal(run.target, index);
      for (let i = 0; i < 720 && run.sequence < 1.9; i++) run.tick(1 / 60, reach, 0);
      assert.ok(run.sequence >= 1.9, sample.name);
      assert.ok(Math.abs(distance(run, sample) - reach) < 0.04);
      run.paused = true;
      advance(run, 6, reach);
      assert.equal(run.found.size, index);
      run.paused = false;
      run.collect();
      advance(run, 4, reach);
      assert.equal(run.found.size, index + 1);
      assert.equal(run.target, -1);
    }
    assert.equal(run.complete, true);
    assert.equal(run.waypoint, layout.entrance);
  }
});
test('all ground quality tiers have continuous seams, consistent winding and full area', () => {
  for (const segments of [400, 560, 704]) {
    const stride = segments + 1,
      idx = surfaceTopology(segments, 112);
    let area = 0;
    const edges = new Set();
    function edge(a, b) {
      const id = a * stride * stride + b;
      if (!edges.delete(b * stride * stride + a)) edges.add(id);
    }
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i],
        b = idx[i + 1],
        c = idx[i + 2];
      const twice =
        ((c % stride) - (a % stride)) * (Math.floor(b / stride) - Math.floor(a / stride)) -
        ((b % stride) - (a % stride)) * (Math.floor(c / stride) - Math.floor(a / stride));
      assert.ok(twice > 0);
      edge(a, b);
      edge(b, c);
      edge(c, a);
      area += twice;
    }
    assert.equal(area, 2 * segments * segments);
    assert.equal(edges.size, segments);
    assert.ok(idx.length < segments * segments * 6 * 0.26);
  }
});
test('tread stamps depend on distance and consume the live soil receiver only while moving', () => {
  const plane = new T.PlaneGeometry(8, 8, 32, 32);
  plane.userData.surfaceMeta = { size: 8, segments: 32 };
  const ground = new T.Mesh(plane),
    run = new Traverse(),
    group = new T.Group();
  const rig = {
    spec: { axles: [-0.5, 0.5], track: 0.3 },
    wheels: [],
    contact: new T.Mesh(new T.PlaneGeometry(1, 1)),
  };
  for (const x of [-0.5, 0.5])
    for (const z of [-0.3, 0.3]) {
      rig.wheels.push({
        center: new T.Vector3(x, 0.14, z),
        radius: 0.14,
        spin: new T.Group(),
        steer: new T.Group(),
        last: new T.Vector3(Infinity, 0, 0),
      });
    }
  let prints = 0,
    contacts = 0,
    power = 0;
  const unregister = landing.registerLandingSoil(ground, (_point, _dir, _radius, _load, _release, energy) => {
    contacts++;
    power = energy;
    return true;
  });
  function tick() {
    surface.groundRig(ground, rig, group, 0, 1 / 60, run, {
      print() {
        prints++;
      },
    });
  }
  tick();
  assert.equal(contacts, 0);
  const version = rig.contact.geometry.attributes.position.version;
  tick();
  assert.equal(rig.contact.geometry.attributes.position.version, version);
  plane.attributes.position.needsUpdate = true;
  tick();
  assert.equal(rig.contact.geometry.attributes.position.version, version + 1);
  run.speed = 1;
  tick();
  tick();
  assert.equal(prints, 4);
  assert.equal(contacts, 4);
  const slow = power;
  run.speed = 2;
  group.position.x += 0.15;
  tick();
  assert.equal(contacts, 8);
  assert.ok(power > slow);
  unregister();
  group.position.x += 0.16;
  tick();
  assert.equal(contacts, 8);
});
test('both optimized levels keep named joints and axles within the download budget', () => {
  for (const name of ['aurion', 'axios', 'telos', 'telos2', 'yggdrasil', 'maven']) {
    for (const suffix of ['', '-lite']) {
      const bytes = fs.readFileSync('public/models/rovers/' + name + suffix + '.glb');
      const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      const names = json.nodes.map((node) => node.name ?? '');
      assert.equal(names.filter((n) => n.startsWith('wheel_')).length, name === 'aurion' ? 4 : 6);
      if (name !== 'maven')
        for (const id of ['upper', 'fore', 'hand']) assert.ok(names.includes(id), name + ' ' + id);
      if (name !== 'maven') assert.equal(names.filter((n) => n.startsWith('finger_')).length, 2);
      assert.ok(bytes.length < (suffix ? 700000 : 3750000));
    }
  }
});

test('forward kinematics put the native pinch centre at the sample and open bin on all six rigs', () => {
  const { fleet } = load('components/vehicle/rover.ts', {
    '@/lib/performance': {},
    'three/examples/jsm/loaders/GLTFLoader.js': {},
    'three/examples/jsm/libs/meshopt_decoder.module.js': {},
  });
  const { samplerMotion, pickupReach } = load('lib/samplerMotion.ts', { '@/lib/expedition': sim });
  for (const [name, spec] of Object.entries(fleet)) {
    const [s, e, w, t] = spec.arm.map((arr) => new T.Vector3(...arr));
    const bin = new T.Vector3(s.x + 0.14, spec.body[1] + 0.33, spec.body[2] - spec.width / 2 - 0.12);
    const solve = samplerMotion(s, e, w, t, bin);
    const reach = pickupReach(s, e, w, t);
    for (const ground of [new T.Vector3(reach, 0.042, 0), new T.Vector3(reach + 0.023, 0.012, 0.025)]) {
      for (const time of [0, 1.7, 2.03, 3.7, 4.08, 5.5]) {
        const joint = solve(ground, time);
        if (time === 0 || time === 5.5) {
          assert.ok(joint.weight < 0.001);
          continue;
        }
        assert.ok(Math.abs(joint.weight - 1) < 0.001);
        const end = t
          .clone()
          .sub(w)
          .applyAxisAngle(new T.Vector3(0, 0, 1), joint.wrist)
          .add(w)
          .sub(e)
          .applyAxisAngle(new T.Vector3(0, 0, 1), joint.elbow)
          .add(e)
          .sub(s)
          .applyEuler(new T.Euler(0, joint.yaw, joint.shoulder, 'YXZ'))
          .add(s);
        const goal = time < 3 ? ground : bin;
        assert.ok(
          end.distanceTo(goal) < 0.0001,
          name + ' pinch at ' + time + 's misses by ' + end.distanceTo(goal),
        );
      }
    }
  }
});
test('the return bearing resets on arrival and idle activity stops after the scan', () => {
  const run = new Traverse();
  assert.equal(run.moving, false);
  run.ping();
  assert.equal(run.moving, true);
  advance(run, 4);
  assert.equal(run.moving, false);
  run.returning = true;
  run.tick(1 / 60, 0.86, 0);
  assert.equal(run.returning, false);
  assert.notEqual(run.goal, -1);
});

test('the terrain job generates the same height samples, UV corners and outward normals without a dense intermediate mesh', () => {
  const { terrainBuffers } = load('lib/terrainBuffers.ts', { './surfaceTopology': { surfaceTopology } });
  const segments = 80,
    side = segments + 1;
  const heights = Float32Array.from(
    { length: side * side },
    (_, i) => (i % side) * 0.125 - Math.floor(i / side) * 0.25,
  );
  const { positions, normals, uv, indices } = terrainBuffers({
    heights,
    segments,
    size: 80,
    low: [0, 0, 0],
    high: [1, 1, 1],
  });
  const expected = new T.Vector3(-0.125, -0.25, 1).normalize();
  for (const i of [0, 362, 661, side * side - 1]) {
    assert.equal(positions[i * 3 + 2], heights[i]);
    assert.ok(new T.Vector3().fromArray(normals, 3 * i).distanceTo(expected) < 0.00001);
  }
  assert.equal(uv[1], 65535);
  assert.equal(uv.at(-1), 0);
  assert.equal(indices.length, surfaceTopology(segments, 80).length);
});
test('treads are in the terrain shader, upload only the affected region and vanish locally when brushed', () => {
  const ground = new T.Mesh(new T.PlaneGeometry(4, 4), new T.MeshStandardMaterial());
  const old = ground.material.onBeforeCompile;
  let pixels,
    tex,
    patches = 0,
    disposed = false;
  const renderer = {
    initTexture(t) {
      tex = t;
      pixels = t.image.data;
      t.addEventListener('dispose', () => {
        disposed = true;
      });
    },
    getContext() {
      return {
        isContextLost: () => false,
        pixelStorei() {},
        texSubImage2D(type, level, x, y, w, h, format, component, buffer, offset) {
          assert.equal(buffer, pixels);
          assert.ok(w > 0 && w < 128);
          assert.equal(offset, y * tex.image.width + x);
          patches++;
        },
      };
    },
    state: { bindTexture() {}, unbindTexture() {} },
    properties: {
      get(t) {
        assert.equal(t, tex);
        return { __webglTexture: {} };
      },
    },
  };
  const bed = surface.trackBed(ground, true, renderer);
  const shader = {
    uniforms: {},
    vertexShader: '#include <begin_vertex>',
    fragmentShader: '#include <color_fragment>',
  };
  ground.material.onBeforeCompile(shader, renderer);
  assert.equal(shader.uniforms.uTreads.value, tex);
  bed.print(0, 0, 0, 0.17, 0.005);
  bed.flush();
  bed.flush();
  assert.equal(patches, 1);
  const at = (x) => pixels[tex.image.width * (tex.image.height * 0.5) + tex.image.width * 0.5 + x];
  assert.ok(at(0) > 0);
  bed.print(1, 0, 0, 0.17, 0.005);
  bed.flush();
  ground.userData.eraseTread(new T.Vector3(0, 3, 0), 0.28);
  bed.flush();
  assert.equal(at(0), 0);
  assert.ok(at(48) > 0);
  assert.equal(patches, 3);
  bed.dispose();
  assert.ok(disposed);
  assert.equal(ground.userData.eraseTread, undefined);
  assert.equal(ground.material.onBeforeCompile, old);
});
test('a tire rolls onto a rounded stone, leaving the suspended chassis to follow and settle', () => {
  const plane = new T.PlaneGeometry(8, 8, 32, 32);
  plane.userData.surfaceMeta = { size: 8, segments: 32 };
  const ground = new T.Mesh(plane),
    run = new Traverse(),
    group = new T.Group();
  const stones = surface.stoneGrid();
  ground.userData.wheelStones = stones;
  stones.add(0.5, 0.3, 0.105, 0.071);
  const ramp = stones.contact(0.4, 0.3, 0.14, 0.09, 1, 0, 0);
  assert.ok(ramp > 0 && ramp < 0.071);
  assert.equal(stones.contact(0.5, 0.58, 0.14, 0.09, 1, 0, 0), 0);
  const rig = {
    spec: { axles: [-0.5, 0.5], track: 0.3 },
    wheels: [],
    contact: new T.Mesh(new T.PlaneGeometry(1, 1)),
  };
  for (const x of [-0.5, 0.5])
    for (const z of [-0.3, 0.3])
      rig.wheels.push({
        center: new T.Vector3(x, 0.14, z),
        radius: 0.14,
        width: 0.088,
        spin: new T.Group(),
        steer: new T.Group(),
        last: new T.Vector3(Infinity, 0, 0),
      });
  function tick() {
    for (const w of rig.wheels) w.steer.position.copy(w.center);
    surface.groundRig(ground, rig, group, 0, 1 / 60, run, { print() {} });
  }
  group.position.x = -0.4;
  tick();
  const base = group.position.y;
  group.position.x = 0;
  tick();
  const first = group.position.y;
  assert.ok(rig.wheels[3].height > 0.067 && rig.wheels[3].steer.position.y > 0.18);
  for (let n = 0; n < 15; n++) tick();
  assert.ok(group.position.y > first && first > base);
  group.position.x = 0.5;
  for (let n = 0; n < 65; n++) tick();
  assert.ok(Math.abs(group.position.y - base) < 0.0001);
});
test('free look wraps horizontally, limits elevation, respects pauses and returns to preset cameras', () => {
  const run = new Traverse();
  run.look(7, 20);
  assert.ok(run.camera > 0 && run.camera < Math.PI);
  assert.equal(run.pitch, 1.02);
  const before = run.camera;
  run.paused = true;
  run.look(1, -50);
  assert.equal(run.camera, before);
  run.paused = false;
  run.look(0.1, -50);
  assert.equal(run.pitch, -0.225);
  run.cycleCamera();
  assert.equal(run.zoom, 1);
  assert.equal(run.pitch, 0);
});

test('loose stones remain seated and their contact heights follow edited soil', () => {
  const plane = new T.PlaneGeometry(8, 8, 32, 32);
  plane.userData.surfaceMeta = { size: 8, segments: 32 };
  const ground = new T.Mesh(plane),
    grid = surface.stoneGrid();
  const gravel = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 1);
  grid.add(0, 0, 0.083, 0.052, 0, gravel, 0);
  plane.attributes.position.setZ(16 * 33 + 16, -0.045);
  grid.settleGravel(ground, 0, 0, 0.3);
  assert.ok(Math.abs(gravel.instanceMatrix.array[13] + 0.045) < 0.00001);
  assert.ok(Math.abs(grid.contact(0, 0, 0.14, 0.06, 1, 0, -0.045) - 0.007) < 0.00001);
});

test('all seven low outcrops support a rolling tire and can be crossed in either direction', () => {
  const { makeLandscape } = load('components/expedition/traverseScene.ts', {
    '@/lib/landerLayout': layout,
    '@/lib/expedition': sim,
    './surface': surface,
    './roverSound': {},
    '../navigation/flight/flightModels': {},
    '../vehicle/rover': {},
    '../vehicle/articulation': { driveScale: 1.32 },
  });
  for (const lite of [true, false]) {
    const ground = new T.Mesh(new T.PlaneGeometry(40, 40, 100, 100), new T.MeshStandardMaterial());
    ground.geometry.userData.surfaceMeta = { size: 40, segments: 100 };
    const field = makeLandscape(ground, lite);
    const grid = ground.userData.wheelStones;
    const slabs = field.children[2],
      matrix = new T.Matrix4(),
      p = new T.Vector3();
    assert.equal(slabs.count, 7);
    for (const [i, o] of sim.outcrops.entries()) {
      slabs.getMatrixAt(i, matrix);
      const attr = slabs.geometry.attributes.position;
      let top = -Infinity;
      for (let j = 0; j < attr.count; j++)
        top = Math.max(top, p.fromBufferAttribute(attr, j).applyMatrix4(matrix).y);
      for (const sign of [1, -1]) {
        const run = new Traverse();
        run.x = o.x - sign * 1.65;
        run.z = o.z;
        run.heading = 0;
        run.throttle = sign;
        let high = 0;
        for (let j = 0; j < 260 && sign * (run.x - o.x) < 1.52; j++) {
          const before = run.speed;
          run.tick(1 / 60, 0.84, 0);
          assert.ok(Math.abs(run.speed - before) < 0.05);
          high = Math.max(high, grid.contact(run.x, run.z, 0.18, 0.12, 1, 0, 0));
          if (Math.abs(run.x - o.x) < o.r) assert.ok(Math.abs(run.speed) > 0.6);
        }
        assert.ok(sign * (run.x - o.x) >= 1.52, 'crossed rock ' + i);
        assert.ok(high > 0.05 && high <= top + 0.003, 'lift over rendered crown ' + i);
      }
    }
  }
});
test('headlights dim to off in daylight and follow the scaled, tilted front of every deck', () => {
  const { mountHeadlights } = load('components/vehicle/headlights.ts');
  for (const name of ['AURION', 'AXIOS', 'TELOS', 'TELOS 2', 'YGGDRASIL', 'MAVEN']) {
    const deck = new T.Group(),
      update = mountHeadlights(deck, name);
    const pair = deck.children.filter((p) => p.isSpotLight);
    assert.equal(pair.length, 2);
    update(1, 1.32);
    assert.ok(pair.every((p) => !p.visible && p.intensity === 0));
    update(0.4, 1.32);
    const dusk = pair[0].intensity;
    update(0, 1.32);
    assert.ok(dusk > 0 && pair[0].intensity > dusk);
    deck.rotation.set(0.2, 1.3, 0.1);
    deck.scale.setScalar(1.32);
    deck.position.set(-4, 0.1, 6);
    deck.updateMatrixWorld(true);
    for (const light of pair) {
      const v = light.target
        .getWorldPosition(new T.Vector3())
        .sub(light.getWorldPosition(new T.Vector3()))
        .normalize();
      assert.ok(v.dot(new T.Vector3(1, 0, 0).applyQuaternion(deck.quaternion)) > 0.9);
      assert.ok(light.target.position.y < light.position.y);
    }
  }
});
test('plumes transfer finite mass only to nearby geometry and the stored patch follows the part', () => {
  const { createDustReceiver } = load('components/vehicle/dustFilm.ts');
  const parent = new T.Group(),
    mat = new T.MeshStandardMaterial(),
    cache = new Map();
  const first = new T.Mesh(new T.BoxGeometry(0.5, 0.18, 0.18), mat),
    second = first.clone();
  second.position.z = 0.48;
  parent.add(first, second);
  const film = createDustReceiver(parent, cache);
  const v = new T.Vector3(1, 0, 0),
    p = new T.Vector3(0.18, 0.09, 0);
  const total = (a) => a.reduce((s, n) => s + n, 0);
  film.prepare(0.04);
  assert.equal(film.deposit(new T.Vector3(3, 0.09, 0), v, 0.000075, 0.08, 0.04), 0);
  assert.equal(film.deposit(p, v, 0, 0.08, 0.04), 0);
  const amount = film.deposit(p, v, 0.000075, 0.08, 0.04);
  assert.ok(amount > 0 && amount < 0.000075);
  const [left, right] = [...cache.values()];
  const partial = total(left);
  assert.ok(partial > 0);
  assert.equal(total(right), 0);
  parent.rotation.y = 1.4;
  parent.updateMatrixWorld(true);
  film.prepare(0.04);
  assert.equal(total(left), partial);
  film.deposit(p.applyMatrix4(first.matrixWorld), v, 0.000075, 0.08, 0.04);
  film.flush();
  assert.ok(total(left) > partial);
  assert.equal(total(right), 0);
  const saved = left.slice();
  film.dispose();
  assert.deepEqual(saved, left);
});

test('submitting visible soil patches preserves all oriented faces and shared deformation data', () => {
  const { partitionSurface } = load('lib/terrainPatches.ts');
  const { terrainBuffers } = load('lib/terrainBuffers.ts', { './surfaceTopology': { surfaceTopology } });
  const n = 80;
  const data = terrainBuffers({
    segments: n, size: 112, heights: new Float32Array((n + 1) ** 2),
    low: [0.0001, 0.005, 0.01], high: [0.9, 0.7, 0.6],
  });
  const geometry = new T.BufferGeometry();
  geometry.setIndex(new T.BufferAttribute(data.indices, 1));
  geometry.setAttribute('position', new T.BufferAttribute(data.positions, 3));
  // Transfer the VM's typed array into Three's realm as the terrain worker does.
  const colors = structuredClone(data.colors);
  assert.ok(colors instanceof Uint16Array);
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3, true));
  const faces = a => Array.from({ length: a.length / 3 }, (_, i) =>
    a[i * 3] + '/' + a[i * 3 + 1] + '/' + a[i * 3 + 2]).sort();
  const before = faces(data.indices);
  const patches = partitionSurface(geometry, n);
  assert.equal(geometry.drawRange.count, 0);
  assert.deepEqual(faces(data.indices), before);
  const vertex = new T.Vector3();
  let offset = 0;
  for (const tile of patches) {
    assert.equal(tile.attributes.position, geometry.attributes.position);
    assert.equal(tile.index, geometry.index);
    assert.equal(tile.drawRange.start, offset);
    const end = offset + tile.drawRange.count;
    for (; offset < end; offset++) {
      vertex.fromBufferAttribute(tile.attributes.position, data.indices[offset]);
      vertex.z += 0.2;
      assert.ok(tile.boundingSphere.containsPoint(vertex));
    }
  }
  assert.equal(offset, data.indices.length);
  assert.ok(geometry.attributes.color.getX(0) < 1);
});

test('GPU budget ignores idle cadence and isolated stalls, reacts to sustained load, and recovers gradually', () => {
  const { surfaceBudget } = load('lib/surfaceBudget.ts');
  const changes = [];
  const tick = surfaceBudget(value => changes.push(value));
  const advance = (n, dt, active, gpu) => { for (let i = 0; i < n; i++) tick(dt, active, gpu); };
  advance(200, 1 / 20, false, 22);
  advance(100, 1 / 60, true, 8);
  tick(0.16, true, 125);
  advance(60, 1 / 60, true, 8);
  assert.deepEqual(changes, []);
  advance(240, 1 / 30, true, 20);
  assert.deepEqual(changes, [0.92, 0.84, 0.76]);
  advance(75, 1 / 60, true, 5);
  assert.equal(changes.length, 3);
  advance(300, 1 / 60, true, 5);
  assert.equal(changes.at(-1), 0.84);
  advance(95, 1 / 20, false, 0);
  assert.equal(changes.at(-1), 1);
  advance(75, 1 / 32, true, 0);
  assert.ok(changes.at(-1) < 1, 'missed frames still inform browsers without timer queries');
});

test('GPU queries are optional and never read before availability or across a clock discontinuity', () => {
  const { sampleSurfaceCost } = load('lib/surfaceBudget.ts');
  const unavailable = sampleSurfaceCost({ getExtension: () => null });
  assert.equal(unavailable.begin(true), 0);
  unavailable.end();
  unavailable.dispose();
  let ready = false, disjoint = false, draws = 0, results = 0, created = 0, deleted = 0;
  const meter = sampleSurfaceCost({
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2,
    getExtension: () => ({ TIME_ELAPSED_EXT: 11, GPU_DISJOINT_EXT: 12 }),
    isContextLost: () => false,
    getParameter: () => disjoint,
    createQuery() { created++; return {}; },
    beginQuery() { draws++; },
    endQuery() {},
    getQueryParameter(_, param) {
      if (param === 1) return ready;
      results++;
      return 9_000_000;
    },
    deleteQuery() { deleted++; },
  });
  const frame = active => { const ms = meter.begin(active); meter.end(); return ms; };
  frame(false);
  assert.equal(created, 0);
  for (let i = 0; i < 15; i++) frame(true);
  assert.equal(draws, 1);
  assert.equal(results, 0);
  ready = disjoint = true;
  assert.equal(frame(true), 0);
  assert.equal(results, 0);
  disjoint = false;
  for (let i = 0; i < 4; i++) frame(true);
  assert.equal(frame(true), 9);
  assert.equal(created, 1);
  meter.dispose();
  assert.equal(deleted, 1);
});

test('headlights refresh on ignition and real movement but reuse depth while power changes at rest', () => {
  const { mountHeadlights } = load('components/vehicle/headlights.ts');
  const deck = new T.Group();
  const illuminate = mountHeadlights(deck, 'AURION');
  const lamps = deck.children.filter(p => p.isSpotLight);
  assert.equal(illuminate(1, 1.32, true), false);
  assert.equal(illuminate(0.5, 1.32), true);
  assert.ok(lamps.every(l => !l.shadow.autoUpdate && l.shadow.needsUpdate));
  lamps.forEach(l => l.shadow.needsUpdate = false);
  assert.equal(illuminate(0.1, 1.32), false);
  assert.ok(lamps.every(l => !l.shadow.needsUpdate));
  assert.equal(illuminate(0.1, 1.32, true), true);
  assert.ok(lamps.every(l => l.shadow.needsUpdate));
});
