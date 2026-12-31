import { Vector3, type Group, type PerspectiveCamera } from 'three';
import { audible } from '@/lib/sound';
import { clamp, distance, type Traverse } from '@/lib/expedition';
import type { Rig } from '../vehicle/articulation';

const unit = (v: number) => clamp(v, 0, 1);

// Keep history per drive. Measure the solved rig, including autonomous
// alignment and coasting. No key repeat, raycast, or independent physics loop.
export function roverSound(run: Traverse) {
  const spin = new Float64Array(6), compression = new Float64Array(6);
  const relative = new Vector3();
  let rig: Rig | undefined;
  let lastSpeed = 0, jaw = 0, lid = 0, shoulder = 0, elbow = 0, wrist = 0, yaw = 0;
  let previousScan = 0, lastSequence = 0, wasHolding = false, count = run.found.size;
  let tread = 0, lastShock = 0, lastDeck = 0, nextContact = 0.32;
  let contactHold = 0;
  let echoed = false;
  const right = new Vector3();
  return (dt: number, vehicle: Rig, group: Group, camera: PerspectiveCamera, grade: number, holding: boolean) => {
    const bus = audible();
    if (!bus || dt <= 0 || run.paused) {
      rig = undefined;
      return;
    }
    // An asset change is a new pose, not a velocity spike.
    const fresh = rig !== vehicle;
    rig = vehicle;
    const motors = rig.motors;
    const motion = Math.abs(motors.upper.rotation.z - shoulder) + Math.abs(motors.fore.rotation.z - elbow)
      + Math.abs(motors.hand.rotation.z - wrist) + Math.abs(motors.upper.rotation.y - yaw);
    shoulder = motors.upper.rotation.z;
    yaw = motors.upper.rotation.y;
    elbow = motors.fore.rotation.z;
    wrist = motors.hand.rotation.z;
    const travel = motors.jawTravel;
    const pinch = Math.abs(travel - jaw) / dt;
    const sliding = Math.abs(motors.lid.position.x - lid) / dt;
    jaw = travel;
    lid = motors.lid.position.x;
    const acceleration = Math.abs(run.speed - lastSpeed) / dt;
    lastSpeed = run.speed;
    let metal = 0, angular = 0, shock = 0, side = 0, rock = 0;
    const n = rig.wheels.length;
    for (let i = 0; i < n; i++) {
      const w = rig.wheels[i];
      metal += Number(w.onDeck);
      rock += unit(w.rock * 15) * Number(!w.onDeck);
      angular += Math.abs(w.spin.rotation.z - spin[i]) / dt;
      // Listen to the compression stroke only. Extension is the rebound
      // of the same contact, and should not retrigger a second impact.
      const velocity = (w.steer.position.y - compression[i]) / dt;
      if (velocity > shock) {
        shock = velocity;
        side = Math.sign(w.center.z);
      }
      spin[i] = w.spin.rotation.z;
      compression[i] = w.steer.position.y;
    }
    if (fresh) {
      lastSequence = run.sequence;
      previousScan = run.scan;
      wasHolding = holding;
      count = run.found.size;
      lastDeck = metal / n;
      tread = lastShock = contactHold = 0;
      echoed = false;
      return;
    }
    metal /= n;
    rock /= n;
    angular /= n;
    relative.copy(group.position).sub(camera.position);
    const intensity = clamp(5.2 / (2.7 + relative.length()), 0.32, 1.16);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const pan = clamp(relative.dot(right) / Math.max(0.5, relative.length()) * 1.8);
    const speed = unit(angular / 12);
    const load = unit(0.36 * acceleration + run.slip + Math.abs(grade) * 3.5);
    // A tiny geared drive. Wheel speed moves the mesh spectrum, motor load
    // affects level. No combustion-like fundamental or regular ignition pulses.
    const range = unit(1 - (relative.length() - 2.5) / 10);
    const air = 0.52 + 0.48 * range;
    contactHold = Math.max(0, contactHold - dt);
    const lip = Math.abs(metal - lastDeck);
    const bump = shock > 0.36 && shock > lastShock * 1.35;
    if (angular > 0.04) {
      const effort = Math.sqrt(speed) * intensity;
      bus.roll('shaft', 'mesh', 0.68 + 0.42 * speed,
        effort * (0.091 + load * 0.049), air * (3400 + speed * 1850), pan);
      const soil = effort * (1 - metal) * (1 - 0.63 * rock);
      bus.roll('wheel', 'sand', 0.82 + speed * 0.25, soil * (0.32 + 0.21 * load),
        air * (2800 + 3100 * speed + 1100 * run.slip), pan);
      if (run.slip > 0.06) {
        bus.roll('slip', 'sift', 0.86 + 0.31 * run.slip, soil * run.slip * 0.56,
          air * (3950 + 3350 * run.slip), pan + 0.2 * run.yawRate);
      }
      tread += angular * dt * rig.spec.radius * group.scale.x;
      if (tread >= nextContact && lip === 0 && !bump && contactHold === 0) {
        tread = 0;
        nextContact = (metal > 0.04 ? 0.72 : 0.43) * (0.8 + 0.46 * Math.random());
        if (metal > 0.04) {
          bus.play('deck', ['tread', 'flex'], 0.035 * metal * effort, pan + 0.16 * side, 1.15, 3050 * air);
        } else if (rock > 0.04) {
          bus.play('rock', ['stone', 'flex'], (0.044 + 0.125 * rock) * effort, pan + side * 0.42, 1.08, 3750 * air);
        }
      }
    }
    // A wheel leaving the deck and a suspension jolt can be the same event.
    // Choose its material once, then let that impact decay across all wheels.
    if (lip > 0 && angular > 0.04) {
      if (contactHold < 0.13) {
        bus.play('edge', 'deck', (0.038 + 0.135 * lip) * intensity, pan + side * 0.28, 1.14, 3400 * air, 0.24);
      }
      contactHold = 0.28;
      tread = 0;
    } else if (bump && contactHold === 0) {
      const force = unit((shock - 0.29) * 0.78) * intensity;
      bus.play('bump', ['bumpA', 'bumpB'], force * (0.119 - 0.067 * metal),
        pan + side * 0.39, 1.08 + 0.06 * metal, 2190 * air, 0.36);
      contactHold = 0.36;
      tread = 0;
    }
    lastDeck = metal;
    lastShock = Math.max(shock, lastShock * Math.exp(-dt * 8));
    const servo = unit(motion / dt * 0.52 + sliding * 1.1);
    if (servo > 0.015) {
      bus.roll('servo', 'joint', 0.84 + servo * 0.235, Math.sqrt(servo) * 0.101 * intensity,
        air * (3200 + 1190 * servo), pan + 0.11 * Math.sin(shoulder));
    }
    if (pinch > 0.006) {
      const jawSpeed = unit(pinch * 4);
      bus.roll('jaw', 'mesh', 1.06 + 0.18 * jawSpeed, 0.085 * Math.sqrt(jawSpeed) * intensity, 5850 * air, pan);
    }
    if (!wasHolding && holding) bus.play('grasp', 'clamp', 0.19 * intensity, pan, 0.86, 5250 * air);
    if (run.sequence >= 3.66 && lastSequence < 3.66) bus.play('release', 'release', 0.129 * intensity, pan);
    const impact = 3.66 + Math.sqrt(2 * 0.32 / 3.71);
    if (run.sequence >= impact && lastSequence < impact) bus.play('canister', 'cup', 0.265 * intensity, pan, 0.86, 7150 * air);
    if (run.found.size > count) bus.play('secured', 'latch', (run.complete ? 0.22 : 0.157) * intensity, pan, 0.92, 3950 * air);
    // The scanner itself is radio. The operator hears a relay, then a single
    // monitor return on interception. Bearing pans it and distance dims it.
    if (run.scan > previousScan) {
      echoed = false;
      bus.play('emit', 'switch', 0.128, 0, 0.93, 6100);
    }
    if (!echoed && previousScan > 1.65 && run.goal >= 0) {
      const separation = distance(run, run.waypoint);
      const intersects = 3.6 - 1.95 * separation / 7;
      if (separation <= 7 && previousScan >= intersects && run.scan <= intersects) {
        echoed = true;
        bus.play('echo', 'receiver', 0.095 - separation * 0.006, Math.sin(run.bearing) * 0.86, 1, 4950 - 325 * separation);
      }
    }
    previousScan = run.scan;
    lastSequence = run.sequence;
    wasHolding = holding;
    count = run.found.size;
  };
}
