import * as T from 'three';
import { pickupReach, samplerMotion } from '@/lib/samplerMotion';
import { instrumentCanister } from './sampler';
import { fleet, type Rover } from './rover';
import { clamp, smooth } from '@/lib/expedition';

export const driveScale = 1.32;
export type Rig = ReturnType<typeof articulate>;

// gltfpack keeps the assembly name on the parent of the quantised mesh.
// Move that parent, leaving the child's dequantisation matrix untouched.
export function articulate(root: T.Group, name: Rover) {
  const spec = fleet[name];
  const pieces: { node: T.Object3D; origin: T.Vector3; offset: T.Vector3 }[] = [];
  function mount(key: string, parent: T.Object3D, point: T.Vector3, offset: T.Vector3) {
    const pivot = new T.Group();
    pivot.position.copy(point);
    root.add(pivot);
    const model = root.getObjectByName(key);
    if (model) pivot.attach(model);
    if (parent !== root) parent.attach(pivot);
    pieces.push({ node: pivot, origin: pivot.position.clone(), offset });
    return pivot;
  }
  const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  mount('deck', root, v(), v(0, 0.24, 0));
  mount('frame', root, v(), v(0, 0.065, 0));
  const wheels = [];
  for (const side of [-1, 1]) {
    const suffix = side > 0 ? 'R' : 'L';
    mount('drive_' + suffix, root, v(), v(0, 0.03, 0.16 * side));
    for (const [i, x] of spec.axles.entries()) {
      const id = 'wheel_' + i + suffix;
      const part = root.getObjectByName(id)!;
      // Use the tread extents, not the average of CAD vertices (dense fasteners).
      const bounds = new T.Box3().setFromObject(part, true);
      const center = bounds.getCenter(v());
      const radius = T.MathUtils.clamp(
        (bounds.max.y - bounds.min.y) * 0.5,
        spec.radius * 0.96,
        spec.radius * 1.04,
      );
      // A tilted CAD axle can sit above y = radius. Rotate around its true centre.
      const width = T.MathUtils.clamp(bounds.max.z - bounds.min.z, 0.065, 0.13);
      if (Math.abs(center.x - x) > 0.068) center.x = x;
      const steer = mount(id, root, center, v((i - (spec.axles.length - 1) / 2) * 0.085, 0, 0.46 * side));
      const carrier = root.getObjectByName('carrier_' + i + suffix);
      if (carrier) steer.attach(carrier);
      const spin = new T.Group();
      steer.add(spin);
      spin.attach(part);
      wheels.push({
        spin,
        steer,
        center,
        radius,
        width,
        last: v(Infinity, 0, 0),
        height: 0,
        onDeck: false,
        rock: 0,
        travel: 0,
      });
    }
  }
  const [s, e, w, t] = spec.arm.map((a) => v(...a));
  const upper = mount('upper', root, s, v(0, 0.47, 0));
  const fore = mount('fore', upper, e, v(0.12, 0.09, 0));
  const hand = mount('hand', fore, w, v(0.15, 0.04, 0));
  // Distances to the two inside pad faces at the pinch point, in metres.
  // Aurion and the second Telos slide in the wrist plane. The others
  // close across the wrist. These are the original exported finger meshes.
  const gap: Record<Rover, [number, number]> = {
    AURION: [0.055, 0.061],
    AXIOS: [0.059, 0.058],
    YGGDRASIL: [0.064, 0.066],
    TELOS: [0.034, 0.031],
    'TELOS 2': [0.067, 0.063],
    MAVEN: [0.048, 0.048],
  };
  const axis =
    name === 'AURION'
      ? v(0.696, 0.718, 0).normalize()
      : name === 'TELOS 2'
        ? v(0.149, 0.989, 0).normalize()
        : v(0, 0, 1);
  const fingers: { mesh: T.Object3D; origin: T.Vector3 }[] = [];
  if (name !== 'MAVEN')
    for (const key of ['finger_left', 'finger_right']) {
      const mesh = root.getObjectByName(key)!;
      hand.attach(mesh);
      fingers.push({ mesh, origin: mesh.position.clone() });
    }
  const pinch = new T.Group();
  pinch.name = 'pinch-centre';
  pinch.position.copy(t).sub(w);
  hand.add(pinch);
  const padWidth = [0.033, 0.033];
  const axisInSample = v();
  const orientation = new T.Quaternion();
  // Project the actual irregular specimen onto the jaw travel axis once
  // the wrist is aligned. Each pad comes to rest against its own face.
  function fitGrip(sample: T.Mesh) {
    axisInSample.copy(axis).applyQuaternion(pinch.getWorldQuaternion(orientation));
    axisInSample.applyQuaternion(sample.getWorldQuaternion(orientation).invert()).multiply(sample.scale);
    const p = sample.geometry.getAttribute('position');
    let lo = 0,
      hi = 0;
    for (let i = 0; i < p.count; i++) {
      const d = axisInSample.x * p.getX(i) + axisInSample.y * p.getY(i) + axisInSample.z * p.getZ(i);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    padWidth[0] = -lo / driveScale;
    padWidth[1] = hi / driveScale;
  }

  const metal = new T.MeshStandardMaterial({ color: 0x444950, metalness: 0.72, roughness: 0.34 });
  const orange = new T.MeshStandardMaterial({ color: 0xe66e20, metalness: 0.42, roughness: 0.42 });
  const down = v(0, -1, 0);
  // Maven was supplied with a bare cargo frame. Reconstruct the visible boom
  // from the team's 2022 field photo and retain the supplied frame below it.
  if (name === 'MAVEN') {
    for (const [i, parent] of [upper, fore, hand].entries()) {
      const delta = [
        e.clone().sub(s),
        w.clone().sub(e),
        t
          .clone()
          .sub(w)
          .add(v(-0.07, 0, 0)),
      ][i];
      const link = new T.Mesh(new T.BoxGeometry(0.031, delta.length(), 0.058), metal);
      const silver = new T.MeshStandardMaterial({ color: 0xb9b3a5, roughness: 0.4, metalness: 0.5 });
      const cable = new T.Mesh(
        new T.TubeGeometry(
          new T.CatmullRomCurve3([
            v(0, 0.025, 0.048),
            delta
              .clone()
              .multiplyScalar(0.47)
              .add(v(0, 0.064, 0.042)),
            delta.clone().add(v(0, 0.025, 0.03)),
          ]),
          12,
          0.006,
          6,
        ),
        i === 0 ? metal : silver,
      );
      for (const side of [-1, 1]) {
        const rail = new T.Mesh(new T.BoxGeometry(0.038, delta.length(), 0.008), silver);
        rail.position.copy(delta).multiplyScalar(0.5);
        rail.position.z = side * 0.031;
        rail.quaternion.setFromUnitVectors(down, delta.clone().normalize());
        parent.add(rail);
      }
      parent.add(cable);
      link.position.copy(delta).multiplyScalar(0.5);
      link.quaternion.setFromUnitVectors(down, delta.normalize());
      const joint = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 0.085, 20), metal);
      joint.rotation.x = Math.PI / 2;
      parent.add(link, joint);
      if (i === 2) {
        const slide = new T.Mesh(new T.BoxGeometry(0.032, 0.026, 0.163), silver);
        slide.position.copy(t).sub(w);
        slide.position.x -= 0.07;
        parent.add(slide);
        for (const side of [-1, 1]) {
          const jaw = new T.Mesh(new T.BoxGeometry(0.116, 0.018, 0.016), metal);
          jaw.position.copy(t).sub(w);
          jaw.position.x -= 0.025;
          jaw.position.z += side * 0.056;
          fingers.push({ mesh: jaw, origin: jaw.position.clone() });
          parent.add(jaw);
        }
      }
    }
  }
  const bin = new T.Group();
  bin.position.set(s.x + 0.14, spec.body[1] + 0.064, spec.body[2] - spec.width / 2 - 0.12);
  const cup = new T.Mesh(new T.CylinderGeometry(0.105, 0.096, 0.25, 20, 1, true), metal);
  const collar = new T.Mesh(new T.TorusGeometry(0.104, 0.011, 6, 22), orange);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.125;
  const fixed = new T.Mesh(new T.BoxGeometry(0.085, 0.034, 0.22), metal);
  fixed.position.set(0, -0.082, 0.126);
  const lid = new T.Mesh(new T.CylinderGeometry(0.105, 0.105, 0.014, 20), metal);
  lid.position.y = 0.134;
  bin.add(cup, collar, fixed, lid);
  cup.material.side = T.DoubleSide;
  const gripTarget = bin.position.clone();
  gripTarget.y += 0.266;
  instrumentCanister(bin, lid);
  root.add(bin);
  bin.traverse((m) => {
    if (m instanceof T.Mesh) m.castShadow = m.receiveShadow = true;
  });
  const aim = v();
  const reach = pickupReach(s, e, w, t) * driveScale;
  const solve = samplerMotion(s, e, w, t, gripTarget);
  upper.rotation.order = 'YXZ';
  function resetParts(progress: number) {
    const spread = smooth(progress);
    for (const p of pieces) p.node.position.copy(p.origin).addScaledVector(p.offset, spread);
  }
  const motors = { upper, fore, hand, lid, jawTravel: 0 };
  function pose(progress: number, playing: boolean, lift = 0, time = 0, target?: T.Vector3) {
    if (!playing) resetParts(progress);
    const close = smooth((time - 1.55) / 0.48) - smooth((time - 3.63) / 0.32);
    const angle = playing ? lift * 0.69 : 0;
    const folded = 1 - progress * 0.65;
    const field = name === 'AURION' ? folded : name === 'AXIOS' ? 0.19 * folded : 0;
    upper.rotation.y = 0;
    upper.rotation.z = angle + field * 1.04;
    fore.rotation.z = -0.47 * angle - field * 0.286 - (name === 'AXIOS' ? 0.11 * folded : 0);
    hand.rotation.z = -0.24 * angle - field * 0.89;
    if (playing && time > 0 && target) {
      root.worldToLocal(aim.copy(target));
      const solved = solve(aim, time);
      upper.rotation.y = solved.yaw * solved.weight;
      upper.rotation.z = T.MathUtils.lerp(upper.rotation.z, solved.shoulder, solved.weight);
      fore.rotation.z = T.MathUtils.lerp(fore.rotation.z, solved.elbow, solved.weight);
      hand.rotation.z = T.MathUtils.lerp(hand.rotation.z, solved.wrist, solved.weight);
    }
    lid.position.x = -0.225 * (smooth((time - 2.64) / 0.65) - smooth((time - 4.19) / 0.5));
    const opened = smooth(time / 0.76) - smooth((time - 4.4) / 0.56);
    fingers.forEach(({ mesh, origin }, i) => {
      const rest = gap[name][i];
      const open = Math.max(0, 0.065 - rest) * opened;
      const slide = T.MathUtils.lerp(-open, rest - padWidth[i], close);
      if (i === 0) motors.jawTravel = slide;
      mesh.position.copy(origin).addScaledVector(axis, i === 0 ? slide : -slide);
    });
    bin.visible = playing;
  }
  // A single soft occlusion pass grounds the chassis and individual tires
  // between directional shadow samples, including on low-resolution maps.
  const paper = document.createElement('canvas');
  paper.width = paper.height = 256;
  const ink = paper.getContext('2d')!;
  function occlude(x: number, z: number, w: number, d: number, opacity: number) {
    ink.save();
    ink.translate((0.5 + x / 2) * 256, (0.5 + z / 2) * 256);
    ink.scale(128 * w, 128 * d);
    const fill = ink.createRadialGradient(0, 0, 0, 0, 0, 1);
    fill.addColorStop(0, 'rgba(0,0,0,' + opacity + ')');
    fill.addColorStop(1, 'rgba(0,0,0,0)');
    ink.fillStyle = fill;
    ink.fillRect(-1, -1, 2, 2);
    ink.restore();
  }
  occlude(spec.body[0], 0, 0.7, 0.53, 0.85);
  for (const w of wheels) {
    occlude(w.center.x, w.center.z, 0.28, 0.155, 0.88);
    occlude(w.center.x, w.center.z, 0.155, 0.081, 1);
  }
  const contact = new T.Mesh(
    new T.PlaneGeometry(2, 2, 18, 18).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(paper),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  contact.raycast = () => {};
  contact.visible = false;
  // A ray in each rigid part's local space keeps the gaps between tires
  // available for brushing without traversing the CAD triangles on hover.
  const blockers: T.Mesh[] = [];
  root.traverse((m) => {
    if (!(m instanceof T.Mesh) || (m.material.transparent && m.material.opacity < 0.03)) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    blockers.push(m);
  });
  const inverse = new T.Matrix4(),
    local = new T.Ray(),
    crossing = v();
  function occludes(ray: T.Ray, limit: number) {
    for (const mesh of blockers) {
      let parent: T.Object3D | null = mesh;
      while (parent && parent.visible) parent = parent.parent;
      if (parent) continue;
      local.copy(ray).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
      if (
        local.intersectBox(mesh.geometry.boundingBox!, crossing) &&
        crossing.applyMatrix4(mesh.matrixWorld).distanceToSquared(ray.origin) < limit * limit
      )
        return true;
    }
    return false;
  }
  root.add(contact);
  pose(0, false);
  return { root, spec, motors, parts: blockers, occludes, reach, pose, resetParts, wheels, pinch, gripAxis: axis, fitGrip, contact };
}
