import { acrossBay, alongBay, bay, dock, dockHeading, entrance, hitsLander, landerClearance } from './landerLayout';

// A compressed training traverse. Positions, rarity, driving rates and rewards
// are game rules, not reconstructed flight telemetry or geological abundances.
export const catalogue = 'https://science.nasa.gov/mission/mars-2020-perseverance/mars-rock-samples/';
export const sites = [
  {
    // Leave room for even the longest wheelbase to clear the ramp before
    // stopping at the first sample.
    x: 3.16,
    z: -1.096,
    name: 'Crosswind Lake',
    sol: 639,
    site: 'Observation Mountain',
    rock: 'Regolith',
    tier: 'Common',
    color: 0xd99256,
    note: 'Wind sorts the loose dust, sand and pebbles in this deposit. What stays behind when the finest grains blow away?',
  },
  {
    x: 8.2,
    z: 1.4,
    name: 'Montdenier',
    sol: 194,
    site: 'Rochette',
    rock: 'Igneous rock',
    tier: 'Common',
    color: 0x665a51,
    note: 'This core came from rock that cooled from molten material. An igneous sample can put a date on the history of the crater floor.',
  },
  {
    x: 4.6,
    z: 10,
    name: 'Swift Run',
    sol: 490,
    site: 'Skinner Ridge',
    rock: 'Sandstone',
    tier: 'Uncommon',
    color: 0xe7b486,
    note: 'The delta trapped grains carried by water. The grains in one rock can tell us about terrain far upstream.',
  },
  {
    x: -6.3,
    z: 7.6,
    name: 'Hazeltop',
    sol: 509,
    site: 'Wildcat Ridge',
    rock: 'Sedimentary rock',
    tier: 'Uncommon',
    color: 0xb27359,
    note: 'Fine sediment can settle from quiet water. The layers at Wildcat Ridge record a changing lake environment.',
  },
  {
    x: -10,
    z: -1.5,
    name: 'Comet Geyser',
    sol: 1088,
    site: 'Bunsen Peak',
    rock: 'Carbonate and silica',
    tier: 'Rare',
    color: 0xe4d6c0,
    note: 'Silica cement binds carbonate grains in this core. Both minerals can preserve traces of the environment where the rock formed.',
  },
  {
    x: 0.3,
    z: -11,
    name: 'Sapphire Canyon',
    sol: 1215,
    site: 'Cheyava Falls',
    rock: 'Sedimentary rock',
    tier: 'Rare',
    color: 0xba7253,
    note: 'Pale spots with dark rims tell a story of chemical reactions in the rock. A pattern alone cannot establish a biological origin.',
  },
];
export { base } from './landerLayout';
export const range = 13;
type Location = { x: number; z: number };
export const distance = (a: Location, b: Location) => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (x: number, min = -1, max = 1) => Math.max(min, Math.min(x, max));
export const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const approach = (v: number, target: number, step: number) => v + clamp(target - v, -step, step);
export const smooth = (n: number) => {
  const t = clamp(n, 0, 1);
  return t * t * (3 - 2 * t);
};
export const outcrops = [
  { x: 4, z: 2, r: 0.57 },
  { x: -2, z: 4, r: 0.75 },
  // Keep a drivable lane between this slab and the deployed starboard wing.
  { x: -8.45, z: -7.4, r: 0.66 },
  { x: 7, z: -5, r: 0.65 },
  { x: 2, z: 7, r: 0.6 },
  { x: -9, z: 3, r: 0.54 },
  { x: 9, z: 7, r: 0.62 },
];

export class Traverse {
  x = dock.x;
  z = dock.z;
  heading = dockHeading;
  speed = 0;
  yawRate = 0;
  slip = 0;
  throttle = 0;
  turn = 0;
  lift = 0;
  arm = 0;
  keys = new Set<string>();
  found = new Set<number>();
  discovered = new Set<number>();
  scan = 0;
  returning = false;
  paused = false;
  target = -1;
  sequence = 0;
  message = '';
  messageTime = 0;

  camera = 0;
  pitch = 0;
  zoom = 1;
  look(dx: number, dy: number) {
    if (this.paused || this.sequence > 0) return;
    this.camera = wrap(this.camera + dx);
    this.pitch = clamp(this.pitch + dy, -0.225, 1.02);
  }
  cycleCamera() {
    this.camera = wrap(((Math.round(this.camera / (Math.PI / 2)) + 1) * Math.PI) / 2);
    this.pitch = 0;
    this.zoom = 1;
  }
  get moving() {
    return (
      !this.paused &&
      !!(
        this.speed ||
        this.yawRate ||
        this.throttle ||
        this.turn ||
        this.lift ||
        this.keys.size ||
        this.target >= 0 ||
        this.scan > 0
      )
    );
  }
  get home() {
    const u = alongBay(this.x, this.z);
    return u >= 3.08 && u <= bay.hinge - 0.18 && Math.abs(acrossBay(this.x, this.z)) < 0.65;
  }
  get linedUp() {
    const u = alongBay(this.x, this.z);
    return u > bay.back && (Math.abs(acrossBay(this.x, this.z)) < 0.67 || distance(this, entrance) < 0.6);
  }
  get complete() {
    return this.found.size === sites.length;
  }
  get goal() {
    if (this.returning || this.complete) return -1;
    let best = Infinity,
      index = -1;
    sites.forEach((s, i) => {
      if (!this.found.has(i) && distance(s, this) < best) {
        best = distance(s, this);
        index = i;
      }
    });
    return index;
  }
  get waypoint() {
    return sites[this.goal] || (this.linedUp ? dock : entrance);
  }
  get bearing() {
    return wrap(Math.atan2(this.waypoint.z - this.z, this.waypoint.x - this.x) - this.heading);
  }
  get inReach() {
    return this.goal >= 0 && distance(this, this.waypoint) <= 2.6;
  }
  stop() {
    this.throttle = this.turn = this.lift = this.speed = this.yawRate = this.slip = 0;
    this.keys.clear();
  }
  alert(message: string, secs = 2.8) {
    this.message = message;
    this.messageTime = secs;
  }
  ping() {
    this.scan = 3.6;
    sites.forEach((s, i) => {
      if (distance(this, s) < 7) this.discovered.add(i);
    });
    this.alert(
      this.goal === -1
        ? 'Follow the ramp beacon'
        : this.discovered.has(this.goal)
          ? 'Signal resolved · ' + this.waypointName
          : 'Faint return · follow the bearing',
    );
  }
  get waypointName() {
    return sites[this.goal]?.name || (this.linedUp ? 'Rover bay' : 'Ramp entrance');
  }
  collect() {
    if (this.paused || this.target >= 0) return;
    if (!this.inReach) {
      this.ping();
      return;
    }
    this.stop();
    this.target = this.goal;
    this.sequence = 0;
    this.messageTime = 0;
  }
  tick(dt: number, reach: number, grade: number) {
    if (this.paused) return;
    this.scan = Math.max(0, this.scan - dt);
    this.messageTime = Math.max(0, this.messageTime - dt);
    const pressed = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
    let drive = clamp(this.throttle + pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown'));
    let steer = clamp(this.turn + pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft'));
    let maxTurn = 1.24 - 0.24 * Math.abs(this.speed);
    const sampling = this.target >= 0;
    if (sampling) {
      this.arm = approach(this.arm, 0, 1.15 * dt);
      const s = sites[this.target],
        error = distance(this, s) - reach;
      const delta = wrap(Math.atan2(s.z - this.z, s.x - this.x) - this.heading);
      maxTurn = 1.62;
      steer = clamp(delta * 3.6);
      drive = Math.abs(delta) < 0.14 ? clamp(error * 1.35, -0.56, 0.56) : 0;
      if (
        this.sequence > 0 ||
        (Math.abs(error) < 0.034 && Math.abs(delta) < 0.031 && Math.abs(this.speed) < 0.11)
      ) {
        this.stop();
        this.sequence += dt;
        if (this.sequence > 5.5) {
          this.found.add(this.target);

          this.alert(sites[this.target].name + ' secured', 4);
          this.target = -1;
          this.sequence = 0;
        }
        return;
      }
    } else
      this.arm = clamp(
        this.arm + dt * (this.lift + pressed('KeyR', 'PageUp') - pressed('KeyF', 'PageDown')),
        -0.43,
        0.78,
      );
    const brake = !sampling && this.keys.has('Space');
    // The basalt belongs to the suspension model. Only the spacecraft
    // and survey perimeter exclude the chassis. Brake over the remaining
    // path along the intended heading, leaving tangential travel free.
    const forwardX = Math.cos(this.heading),
      forwardZ = Math.sin(this.heading);
    const direction = Math.sign(drive);
    const lander = direction
      ? landerClearance(this.x, this.z, direction * forwardX, direction * forwardZ)
      : Infinity;
    const radial = direction * (this.x * forwardX + this.z * forwardZ);
    const boundary =
      Math.sqrt(Math.max(0, range ** 2 - (this.x * forwardZ - this.z * forwardX) ** 2)) - radial;
    const clearance = Math.min(lander, boundary);
    const requested =
      Math.abs(drive) * (drive >= 0 ? 2 : 1.28) * clamp(1 - direction * grade * 0.78, 0.55, 1.14);
    const desired = brake
      ? 0
      : direction * Math.min(requested, Math.sqrt(3.6 * Math.max(0, clearance - 0.002)));
    const accel = brake ? 3.6 : sampling || Math.abs(desired) < Math.abs(this.speed) ? 2.28 : 1.16;
    this.speed = approach(this.speed, desired, accel * dt);
    this.yawRate = approach(this.yawRate, steer * maxTurn, dt * (sampling ? 6 : 3.5));
    this.heading = wrap(this.heading + this.yawRate * dt);
    this.slip = clamp(
      Math.abs(desired - this.speed) * 0.24 + Math.abs(this.yawRate * this.speed) * 0.1,
      0,
      0.63,
    );
    const dx = Math.cos(this.heading) * this.speed * dt,
      dz = Math.sin(this.heading) * this.speed * dt;
    const nx = this.x + dx,
      nz = this.z + dz;
    const outside = Math.hypot(nx, nz) > range;
    const atLander = hitsLander(nx, nz);
    if (!outside && !atLander) {
      this.x = nx;
      this.z = nz;
    } else {
      // Guard against hitting the limit mid-turn or after a long frame.
      this.speed = approach(this.speed, 0, 3.6 * dt);
    }
    if (outside || atLander || (drive && clearance < 0.012)) {
      if (sampling) {
        this.target = -1;
        this.alert('Approach the sample from another side');
      } else if (drive)
        this.alert(
          outside || boundary < lander
            ? 'Survey boundary · reverse to turn back'
            : this.home ? 'Docked · switch rover or drive out'
            : 'Lander clearance · approach via the ramp',
          1.1,
        );
    }
    if (this.returning && this.home) this.returning = false;
    sites.forEach((s, i) => {
      if (distance(s, this) < 3.5) this.discovered.add(i);
    });
  }
}
