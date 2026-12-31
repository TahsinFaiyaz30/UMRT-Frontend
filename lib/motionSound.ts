import { audible } from './sound';
import type { EntryFilmSample } from '@/components/navigation/flight/entryTrajectory';

const unit = (v: number) => Math.min(1, Math.max(0, v));

// A mechanism has to actually move (unfolding the ramp or unfolding a rover).
// Orbiting the camera, flying through vacuum and reading a page are silent.
export function mechanism(speed: number, distance: number, pan = 0) {
  const audio = audible();
  if (!audio || speed < 0.02) return;
  const v = unit(speed);
  const load = 0.65 + 0.35 * Math.sin(Math.PI * unit(distance));
  audio.roll('actuator', 'joint', 0.84 + v * 0.21, 0.115 * Math.sqrt(v) * load, 2350 + v * 1550, pan);
}

// The trajectory is compressed in time. Sample the actual dynamic pressure
// instead of pitching up a recording to match the playback speed.
export function entrySound(sample: EntryFilmSample, previous: EntryFilmSample['stage']) {
  const bus = audible();
  if (!bus) return;
  const q = 0.5 * sample.density * sample.speed ** 2;
  const load = Math.sqrt(unit((q - 5) / 4200));
  if (sample.stage !== previous) {
    if (sample.stage === 'parachute') {
      bus.play('mortar', 'latch', 0.23, 0.09, 0.79, 4600);
      // Fabric reaches full tension about 0.25 s after deployment.
      bus.play('tension', 'inflate', 0.46 + 0.24 * load, -0.08, 0.94, 6700);
    }
    if (sample.stage === 'shield') bus.play('separation', 'shell', 0.29, -0.18, 0.84, 3100);
    if (sample.stage === 'powered') {
      bus.stop('canopy', 0.038);
      bus.play('release', 'latch', 0.18, 0.25, 0.95, 3200);
    }
  }
  if (sample.landerReleased) {
    thruster(0.72 + 0.28 * unit((-sample.verticalSpeed - 2.4) / 42), sample.altitude);
    return;
  }
  if (sample.stage === 'coast') return;
  bus.roll('hull', 'hull', 0.98, 0.53 * load * (1 - 0.61 * sample.canopy),
    680 + 2600 * sample.heat + 1300 * load, -0.045);
  if (sample.canopy > 0) {
    const tension = Math.sqrt(unit(q / 340));
    bus.roll('canopy', 'nylon', 0.91 + 0.12 * tension, sample.canopy * (0.055 + 0.24 * tension),
      1650 + 3800 * tension, 0.18);
  }
}

// Share one exhaust voice across the airborne and terrain renderers. Dust
// enters only as the plume nears the ground. No tonal layer or revving.
export function thruster(power: number, clearance: number) {
  const audio = audible();
  if (!audio || power <= 0) return;
  const wash = (1 - unit(clearance / 10)) ** 2;
  const force = unit(power);
  audio.roll('exhaust', 'jet', 0.82 + 0.025 * force, (0.23 + 0.27 * wash) * force,
    2200 + 900 * force + 2200 * wash, -0.065);
  audio.roll('plume', 'sift', 1.09, 0.38 * wash * force, 6400, 0.2);
}

export function touchdown() {
  const audio = audible();
  if (!audio) return;
  audio.stop('exhaust', 0.012);
  audio.stop('plume', 0.049);
  audio.play('touchdown', 'strut', 0.395, 0, 0.83, 3450);
  audio.play('bracket', 'latch', 0.132, -0.19, 0.83, 3650);
  audio.play('settle', 'grains', 0.168, 0.23, 0.96, 4900);
}

// Dry granular contacts are heard only while material is being displaced.
export function soilSound(energy: number, speed: number, pan: number) {
  const v = unit(speed);
  audible()?.roll('brush', 'sift', 0.84 + 0.31 * v, 0.43 * unit(energy), 2850 + 5350 * v, pan);
}

export function friction(speed: number, pressure: number, pan: number) {
  if (speed < 0.017 || pressure < 0.025) return;
  const v = unit(speed);
  audible()?.roll('cloth', 'cloth', 0.81 + v * 0.25,
    unit(pressure) * Math.sqrt(v) * 0.16, 1900 + v * 3550, pan * 0.67);
}
