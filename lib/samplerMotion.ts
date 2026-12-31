import { clamp, smooth, wrap } from '@/lib/expedition';

type Point = { x: number; y: number; z: number };
const mix = (from: number, to: number, t: number) => from + (to - from) * t;
const pitch = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

// Leave articulation in reserve for ground undulations. Measure to the pinch
// point between the pads, not to the far end of the extended CAD arm.
export function pickupReach(s: Point, e: Point, w: Point, t: Point) {
  const span = length(s, e) + length(e, w) + length(w, t) - 0.035;
  return Math.min(t.x, s.x + Math.sqrt(Math.max(0, span * span - s.y * s.y)));
}

export function samplerMotion(s: Point, e: Point, w: Point, t: Point, bin: Point) {
  const a = length(s, e),
    b = length(e, w),
    tool = length(w, t);
  const first = pitch(s, e),
    second = pitch(e, w),
    third = pitch(w, t);
  const lateral = t.z - s.z;
  const horizontal = (p: Point) =>
    Math.sqrt(Math.max(0.001, (p.x - s.x) ** 2 + (p.z - s.z) ** 2 - lateral * lateral));
  const yaw = (p: Point, r: number) => Math.atan2(lateral, r) - Math.atan2(p.z - s.z, p.x - s.x);
  const binRadius = horizontal(bin),
    binYaw = yaw(bin, binRadius);
  const pose = { yaw: 0, shoulder: 0, elbow: 0, wrist: 0, weight: 0 };
  return function solve(ground: Point, time: number) {
    const approach = 1 - smooth((time - 0.86) / 0.68);
    const raised = smooth((time - 2.08) / 0.83);
    const swing = smooth((time - 2.55) / 0.91) - smooth((time - 4.52) / 0.91);
    const lower = smooth((time - 3.07) / 0.52) - smooth((time - 4.16) / 0.45);
    const groundRadius = horizontal(ground);
    const high = Math.max(bin.y + 0.15, s.y + 0.28);
    const height = mix(mix(ground.y + 0.19 * approach, high, raised), bin.y, lower);
    const radius = mix(groundRadius, binRadius, swing);
    // Aim down as far as the real link lengths allow. A steep approach
    // keeps the lower pad clear of the soil as the gripper closes.
    const dy = height - s.y,
      d = Math.hypot(radius, dy),
      angle = Math.atan2(dy, radius);
    const limit = Math.acos(clamp((d * d + tool * tool - (a + b - 0.0002) ** 2) / (2 * d * tool)));
    const desired = mix(-1.44, -0.13, raised) - 0.41 * lower;
    const rake = angle + clamp(wrap(desired - angle), -limit, limit);
    const x = radius - tool * Math.cos(rake),
      y = dy - tool * Math.sin(rake);
    const bend = -Math.acos(clamp((x * x + y * y - a * a - b * b) / (2 * a * b)));
    const theta = Math.atan2(y, x) - Math.atan2(b * Math.sin(bend), a + b * Math.cos(bend));
    pose.weight = smooth(time / 0.86) - smooth((time - 4.52) / 0.98);
    pose.yaw = mix(yaw(ground, groundRadius), binYaw, swing);
    pose.shoulder = theta - first;
    pose.elbow = theta + bend - second - pose.shoulder;
    pose.wrist = rake - third - pose.shoulder - pose.elbow;
    return pose;
  };
}
