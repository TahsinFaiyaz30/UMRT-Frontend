import * as T from 'three';
import { base, bay, fitBay, fromBay, landingYaw } from '@/lib/landerLayout';

// One rigid set of parts per sliding stage. All treads, fasteners, guide
// stripes and crossmembers in a stage share two instanced draws.
const metal = 0x99938a, edge = 0xd0c8b7, recess = 0x25262a, dark = 0x47464a;
const amber = 0xe7a337, paint = 0xf3e9ce;
export function createRoverBay(height: (x: number, z: number) => number) {
  const profile = fitBay(height);
  const root = new T.Group();
  root.name = 'Rover deployment cradle';
  root.rotation.y = landingYaw;
  root.position.set(base.x, profile.deck, base.z);
  const apron = new T.BoxGeometry();
  const pins = new T.CylinderGeometry(0.5, 0.5, 1, 10);
  const finish = new T.MeshStandardMaterial({ metalness: 0.55, roughness: 0.54 });
  const draws: T.InstancedMesh[] = [];
  const part = new T.Object3D();
  function batch(name: string) {
    const stage = new T.Group();
    stage.name = name;
    root.add(stage);
    const blocks: [T.Matrix4, number][] = [], bolts: [T.Matrix4, number][] = [];
    function bar(color: number, x: number, y: number, z: number, w: number, h: number, l: number, angle = 0) {
      part.position.set(x, y, z);
      part.rotation.set(0, angle, 0);
      part.scale.set(w, h, l);
      part.updateMatrix();
      blocks.push([part.matrix.clone(), color]);
    }
    function pin(color: number, x: number, y: number, z: number, r: number, length: number, transverse = false) {
      part.position.set(x, y, z);
      part.rotation.set(0, 0, transverse ? Math.PI / 2 : 0);
      part.scale.set(2 * r, length, 2 * r);
      part.updateMatrix();
      bolts.push([part.matrix.clone(), color]);
    }
    function finishStage() {
      for (const list of [blocks, bolts]) {
        if (!list.length) continue;
        const mesh = new T.InstancedMesh(list === bolts ? pins : apron, finish, list.length);
        const c = new T.Color();
        list.forEach(([matrix, color], i) => {
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, c.setHex(color));
        });
        mesh.castShadow = mesh.receiveShadow = true;
        stage.add(mesh);
        draws.push(mesh);
      }
      return stage;
    }
    return { bar, pin, finishStage };
  }

  const half = bay.halfWidth;
  const section = (bay.hinge - bay.back) / 2;
  const gradient = Math.atan(profile.slope);
  const length = Math.hypot(bay.toe - bay.hinge, profile.deck - profile.toe);
  function tray(index: number) {
    const ramp = index === 2;
    const { bar, pin, finishStage } = batch(['Inboard carriage', 'Outboard carriage', 'Hinged ramp'][index]);
    const len = ramp ? length : section;
    const thickness = ramp ? 0.055 : 0.11;
    // Continuous upper plate at tire height. Recessed centre spine and two
    // long, serrated wheel paths are sized for the widest axle in the fleet.
    bar(dark, 0, -thickness / 2 - 0.016, len / 2, half * 2, thickness, len - 0.003);
    bar(recess, 0, -0.016, len / 2, 0.36, 0.012, len - 0.045);
    for (let k = 0; k < 4; k++)
      bar(metal, 0, -thickness - 0.037, (k + 0.5) * len / 4, 2.54, 0.045, 0.072);
    for (const side of [-1, 1]) {
      const guide = half - 0.065;
      bar(metal, side * 0.672, -0.014, len / 2, 0.965, 0.021, len - 0.008);
      bar(edge, side * 0.175, -0.005, len / 2, 0.019, 0.017, len - 0.018);
      bar(edge, side * 1.17, -0.005, len / 2, 0.028, 0.016, len - 0.018);
      const railLen = ramp ? len - 0.24 : len;
      bar(metal, side * guide, -0.036, railLen / 2, 0.123, 0.133, railLen - 0.015);
      bar(recess, side * guide, 0.036, railLen / 2, 0.109, 0.018, railLen - 0.019);
      bar(dark, side * half, -0.047, railLen / 2, 0.016, 0.054, railLen - 0.082);
      for (let k = 0; k < 10; k++) {
        const z = 0.085 + (railLen - 0.17) * k / 9;
        bar(amber, side * guide, 0.046, z, 0.092, 0.004, 0.066, side * 0.43);
        pin(edge, side * (half + 0.011), -0.047, z, 0.012, 0.018, true);
      }
      for (let k = 0; k < 15; k++) {
        const z = (k + 0.5) * len / 15;
        bar(dark, side * 0.67, -0.003, z, 0.83, 0.004, 0.038);
        bar(edge, side * 0.67, 0.001, z + 0.021, 0.825, 0.007, 0.017);
        for (let hole = 0; hole < 5; hole++)
          bar(recess, side * (0.36 + hole * 0.155), -0.0008, z, 0.109, 0.002, 0.023);
        if (k % 2 === 0)
          for (const x of [0.223, 1.119]) pin(edge, side * x, -0.001, z, 0.012, 0.011);
      }
      for (const z of [len * 0.43, len * 0.56])
        bar(ramp ? amber : paint, side * 0.067, -0.007, z, 0.168, 0.009, 0.047, side * 0.61);
      if (ramp) {
        bar(amber, side * 0.64, -0.003, len - 0.032, 1.246, 0.021, 0.06);
        pin(dark, side * 1.23, -0.032, 0, 0.08, 0.205, true);
        pin(edge, side * 1.341, -0.032, 0, 0.047, 0.028, true);
        pin(recess, side * 1.36, -0.032, 0, 0.022, 0.014, true);
      }
    }
    for (let i = 0; i < 13; i++) pin(i % 2 ? metal : dark, (i - 6) * 0.174, -0.025, 0, 0.028, 0.168, true);
    return finishStage();
  }
  const inner = tray(0), outer = tray(1), ramp = tray(2);
  // Fold against the front bulkhead, clear of the downward engine bells.
  // The lower deck pivots first, then the two outer leaves slide out.
  const carrier = new T.Group();
  carrier.name = 'Deployment hinge';
  carrier.position.z = bay.back;
  carrier.add(inner, outer, ramp);
  root.add(carrier);
  const anchors = batch('Rack anchors');
  anchors.bar(dark, 0, 0.055, bay.back - 0.098, 2.43, 0.164, 0.123);
  anchors.bar(amber, 0, 0.114, bay.back - 0.035, 2.38, 0.022, 0.007);
  for (const side of [-1, 1]) {
    const x = side * 0.654;
    anchors.bar(metal, x, 0.405, bay.back - 0.124, 0.13, 0.84, 0.145);
    anchors.bar(dark, x, 0.76, bay.back - 0.205, 0.205, 0.34, 0.394);
    anchors.bar(edge, x, 0.952, bay.back - 0.22, 0.266, 0.083, 0.51);
    anchors.bar(amber, x, 0.581, bay.back - 0.11, 0.15, 0.048, 0.18);
    anchors.pin(metal, x, 0.012, bay.back - 0.015, 0.097, 0.175, true);
    anchors.pin(edge, x, 0.012, bay.back - 0.015, 0.059, 0.198, true);
    anchors.pin(recess, x, 0.012, bay.back - 0.015, 0.028, 0.209, true);
  }
  anchors.finishStage();
  const jacks = batch('Levelling jacks');
  for (const u of [bay.back + 0.38, bay.hinge - 0.21]) {
    for (const side of [-1, 1]) {
      const x = side * 1.115, p = fromBay(u, x);
      const h = Math.max(0.14, profile.deck - height(p.x, p.z));
      jacks.pin(dark, x, -h + 0.019, u, 0.124, 0.057);
      jacks.pin(edge, x, -h / 2, u, 0.042, h - 0.025);
      jacks.pin(metal, x, -0.13, u, 0.079, 0.213);
      jacks.pin(amber, x, -0.221, u, 0.08, 0.023);
    }
  }
  const supports = jacks.finishStage();
  function deploy(t: number) {
    carrier.rotation.x = -1.11 * (1 - T.MathUtils.smootherstep(t, 0, 0.39));
    const extend = T.MathUtils.smootherstep(t, 0.28, 0.66);
    const slide = T.MathUtils.smootherstep(t, 0.51, 0.83);
    const lower = T.MathUtils.smootherstep(t, 0.8, 1);
    outer.position.set(0, -0.236 * (1 - T.MathUtils.smootherstep(extend, 0.87, 1)), section * extend);
    ramp.position.set(0, outer.position.y - 0.215 * (1 - T.MathUtils.smootherstep(slide, 0.88, 1)), outer.position.z + section * slide);
    ramp.rotation.x = lower * gradient;
    supports.scale.y = Math.max(0.001, T.MathUtils.smootherstep(t, 0.7, 0.91));
    supports.visible = t > 0.7;
  }
  deploy(0);
  return {
    root, profile, deploy,
    dispose() {
      root.removeFromParent();
      draws.forEach(draw => draw.dispose());
      apron.dispose();
      pins.dispose();
      finish.dispose();
    },
  };
}
