/**
 * A representative InSight-class EDL, not reconstructed mission telemetry.
 * SI units are retained throughout; only the time axis is compressed for the film.
 * NASA/JPL reference milestones (entry 128 km / 5.5 km/s, chute ~11 km /
 * 385 m/s, lander release ~1 km / 60 m/s):
 * https://www.jpl.nasa.gov/news/press_kits/insight/landing/mission/
 */
export const MARS_RADIUS = 3_389_500;
export const ENTRY_FILM_DURATION = 26;
export const filmDuration = ENTRY_FILM_DURATION;

export const ENTRY_FILM_TIMINGS = Object.freeze({
  cruiseRelease: 0.6,
  entry: 2,
  parachute: 11,
  shield: 14,
  powered: 18,
  surface: ENTRY_FILM_DURATION,
});

export type EntryStage = "coast" | "entry" | "parachute" | "shield" | "powered" | "surface";

export interface EntryFilmSample {
  /** Metres above the local landing plane. The surface scene owns the last 12 m. */
  altitude: number;
  /** Physical metres/second, independent of the cinematic time compression. */
  speed: number;
  /** Signed metres/second; descent is negative. */
  verticalSpeed: number;
  /** Metres along the great circle, measured from the entry interface. */
  downrange: number;
  /** Flight-path angle in radians below the local horizontal. */
  pitch: number;
  /** Normalized convective heating proxy, sqrt(density) * speed^3. */
  heat: number;
  /** Atmospheric density in kg/m^3. */
  density: number;
  /** Physical seconds relative to atmospheric entry. */
  physicalTime: number;
  stage: EntryStage;
  cruiseReleased: boolean;
  shieldReleased: boolean;
  landerReleased: boolean;
  /** Attached parachute inflation, from zero to one. */
  canopy: number;
}

const MU = 4.282837e13;
const SURFACE_DENSITY = 0.0187;
const SCALE_HEIGHT = 11_100;
const ENTRY_MASS = 608;
const HEAT_SHIELD_MASS = 60;
const ENTRY_CDA = 1.7 * Math.PI * 1.325 ** 2;
// An effective, Mach-averaged Cd; the 11.8 m canopy is not a rigid disc.
const CHUTE_CDA = 0.56 * Math.PI * 5.9 ** 2;
const INTEGRATION_STEP = 0.05;
const FILM_HZ = 60;
const FIELD_COUNT = 9;
const HANDOFF_ALTITUDE = 12;

interface State {
  time: number;
  altitude: number;
  speed: number;
  gamma: number;
  downrange: number;
}

function densityAt(altitude: number) {
  return SURFACE_DENSITY * Math.exp(-Math.max(0, altitude) / SCALE_HEIGHT);
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function smooth01(t: number) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function blendState(a: State, b: State, t: number): State {
  return {
    time: lerp(a.time, b.time, t),
    altitude: lerp(a.altitude, b.altitude, t),
    speed: lerp(a.speed, b.speed, t),
    gamma: lerp(a.gamma, b.gamma, t),
    downrange: lerp(a.downrange, b.downrange, t),
  };
}

/** Ballistic spherical-planet equations, with Mars gravity and exponential air. */
function rate(state: State, parachuteTime: number): State {
  const radius = MARS_RADIUS + state.altitude;
  const gravity = MU / (radius * radius);
  const elapsed = state.time - parachuteTime;
  const canopy = smooth01(elapsed / 4);
  const mass = elapsed >= 15 ? ENTRY_MASS - HEAT_SHIELD_MASS : ENTRY_MASS;
  const cda = ENTRY_CDA + CHUTE_CDA * canopy * canopy;
  const drag = 0.5 * densityAt(state.altitude) * state.speed ** 2 * cda / mass;
  return {
    time: 1,
    altitude: state.speed * Math.sin(state.gamma),
    speed: -drag - gravity * Math.sin(state.gamma),
    gamma: (state.speed / radius - gravity / state.speed) * Math.cos(state.gamma),
    downrange: state.speed * Math.cos(state.gamma) * MARS_RADIUS / radius,
  };
}

function advance(state: State, derivative: State, step: number): State {
  return {
    time: state.time + step,
    altitude: state.altitude + derivative.altitude * step,
    speed: state.speed + derivative.speed * step,
    gamma: state.gamma + derivative.gamma * step,
    downrange: state.downrange + derivative.downrange * step,
  };
}

function integrate(state: State, parachuteTime: number): State {
  const dt = INTEGRATION_STEP;
  const a = rate(state, parachuteTime);
  const b = rate(advance(state, a, dt / 2), parachuteTime);
  const c = rate(advance(state, b, dt / 2), parachuteTime);
  const d = rate(advance(state, c, dt), parachuteTime);
  return advance(state, {
    time: 1,
    altitude: (a.altitude + 2 * b.altitude + 2 * c.altitude + d.altitude) / 6,
    speed: (a.speed + 2 * b.speed + 2 * c.speed + d.speed) / 6,
    gamma: (a.gamma + 2 * b.gamma + 2 * c.gamma + d.gamma) / 6,
    downrange: (a.downrange + 2 * b.downrange + 2 * c.downrange + d.downrange) / 6,
  }, dt);
}

function buildFilm() {
  const initial: State = {
    time: 0,
    altitude: 128_000,
    speed: 5_500,
    gamma: -12 * Math.PI / 180,
    downrange: 0,
  };
  const ballistic = [initial];
  let state = initial;
  let parachuteTime = Infinity;
  let maxHeat = 0;

  // Runs once on module load, never in a render frame. The upper bound guards
  // against accidental parameter edits producing an unbounded integration.
  for (let step = 0; step < 14_000 && state.altitude > 1_000; step++) {
    if (parachuteTime === Infinity && state.speed <= 385) parachuteTime = state.time;
    maxHeat = Math.max(maxHeat, Math.sqrt(densityAt(state.altitude)) * state.speed ** 3);
    const next = integrate(state, parachuteTime);
    state = next.altitude < 1_000
      ? blendState(state, next, (state.altitude - 1_000) / (state.altitude - next.altitude))
      : next;
    ballistic.push(state);
  }
  if (!Number.isFinite(parachuteTime) || state.altitude > 1_000.001) {
    throw new Error("Entry trajectory did not reach the terminal descent conditions");
  }

  const separation = state;
  const initialDown = -separation.speed * Math.sin(separation.gamma);
  const initialHorizontal = separation.speed * Math.cos(separation.gamma);
  const gravity = MU / (MARS_RADIUS + separation.altitude) ** 2;
  // One physical second after backshell separation, engines light. Guidance
  // first targets 7.7 m/s at 50 m, then 2.4 m/s at the surface-scene handoff.
  // These are net upward accelerations; engine thrust also counters gravity.
  const ignitionAltitude = separation.altitude - initialDown - gravity / 2;
  const ignitionDown = initialDown + gravity;
  const braking = (ignitionDown ** 2 - 7.7 ** 2) / (2 * (ignitionAltitude - 50));
  const brakingDuration = (ignitionDown - 7.7) / braking;
  const terminalBraking = (7.7 ** 2 - 2.4 ** 2) / (2 * (50 - HANDOFF_ALTITUDE));
  const terminalDuration = (7.7 - 2.4) / terminalBraking;
  const poweredDuration = 1 + brakingDuration + terminalDuration;

  function physicalAt(time: number): State {
    if (time < 0) {
      // A short approach shot before entry. Cruise release is shown here;
      // the real mission performed it seven minutes before the interface.
      return {
        ...initial,
        time,
        altitude: initial.altitude + initial.speed * Math.sin(initial.gamma) * time,
        downrange: initial.speed * Math.cos(initial.gamma) * MARS_RADIUS / (MARS_RADIUS + initial.altitude) * time,
      };
    }
    if (time < separation.time) {
      const index = Math.min(ballistic.length - 2, Math.floor(time / INTEGRATION_STEP));
      const a = ballistic[index];
      const b = ballistic[index + 1];
      return blendState(a, b, (time - a.time) / (b.time - a.time));
    }

    const elapsed = Math.max(0, Math.min(poweredDuration, time - separation.time));
    let altitude: number;
    let down: number;
    if (elapsed <= 1) {
      altitude = separation.altitude - initialDown * elapsed - gravity * elapsed ** 2 / 2;
      down = initialDown + gravity * elapsed;
    } else if (elapsed <= 1 + brakingDuration) {
      const burn = elapsed - 1;
      altitude = ignitionAltitude - ignitionDown * burn + braking * burn ** 2 / 2;
      down = ignitionDown - braking * burn;
    } else {
      const burn = elapsed - 1 - brakingDuration;
      altitude = 50 - 7.7 * burn + terminalBraking * burn ** 2 / 2;
      down = 7.7 - terminalBraking * burn;
    }
    const burn = Math.max(0, elapsed - 1);
    const horizontal = initialHorizontal * Math.exp(-burn / 4);
    const drift = initialHorizontal * (Math.min(1, elapsed) + 4 * (1 - Math.exp(-burn / 4)));
    return {
      time,
      altitude: Math.max(HANDOFF_ALTITUDE, altitude),
      speed: Math.hypot(down, horizontal),
      gamma: -Math.atan2(down, horizontal),
      downrange: separation.downrange + drift,
    };
  }

  function physicalTimeAt(film: number) {
    if (film < 2) return lerp(-12, 0, film / 2);
    if (film < 11) return lerp(0, parachuteTime, (film - 2) / 9);
    if (film < 14) return lerp(parachuteTime, parachuteTime + 15, (film - 11) / 3);
    if (film < 18) return lerp(parachuteTime + 15, separation.time, (film - 14) / 4);
    return separation.time + poweredDuration * (film - 18) / 8;
  }

  const table = new Float64Array((ENTRY_FILM_DURATION * FILM_HZ + 1) * FIELD_COUNT);
  for (let frame = 0; frame <= ENTRY_FILM_DURATION * FILM_HZ; frame++) {
    const film = frame / FILM_HZ;
    const physicalTime = physicalTimeAt(film);
    const sample = physicalAt(physicalTime);
    const density = densityAt(sample.altitude);
    const offset = frame * FIELD_COUNT;
    table[offset] = sample.altitude;
    table[offset + 1] = sample.speed;
    table[offset + 2] = sample.speed * Math.sin(sample.gamma);
    table[offset + 3] = sample.downrange;
    table[offset + 4] = -sample.gamma;
    table[offset + 5] = film < 14 ? Math.min(1, Math.sqrt(density) * sample.speed ** 3 / maxHeat) : 0;
    table[offset + 6] = density;
    table[offset + 7] = physicalTime;
    table[offset + 8] = film >= 11 && film < 18 ? smooth01((physicalTime - parachuteTime) / 4) : 0;
  }
  return table;
}

// The temporary integrator states are discarded. Each frame reads just two
// adjacent rows of this ~110 KB lookup table; an output object avoids allocation.
const FILM = buildFilm();

export function sampleEntryFilm(tSeconds: number, out?: EntryFilmSample): EntryFilmSample {
  const time = Number.isNaN(tSeconds) ? 0 : Math.max(0, Math.min(ENTRY_FILM_DURATION, tSeconds));
  const frame = time * FILM_HZ;
  const index = Math.min(ENTRY_FILM_DURATION * FILM_HZ - 1, Math.floor(frame));
  const mix = frame - index;
  const offset = index * FIELD_COUNT;
  const next = offset + FIELD_COUNT;
  const target = out ?? {} as EntryFilmSample;
  target.altitude = lerp(FILM[offset], FILM[next], mix);
  target.speed = lerp(FILM[offset + 1], FILM[next + 1], mix);
  target.verticalSpeed = lerp(FILM[offset + 2], FILM[next + 2], mix);
  target.downrange = lerp(FILM[offset + 3], FILM[next + 3], mix);
  target.pitch = lerp(FILM[offset + 4], FILM[next + 4], mix);
  target.heat = lerp(FILM[offset + 5], FILM[next + 5], mix);
  target.density = lerp(FILM[offset + 6], FILM[next + 6], mix);
  target.physicalTime = lerp(FILM[offset + 7], FILM[next + 7], mix);
  // Release is a discrete event. Do not interpolate the attached canopy toward
  // zero in the last frame before the lander has separated from its backshell.
  const nextCanopy = next === ENTRY_FILM_TIMINGS.powered * FILM_HZ * FIELD_COUNT
    ? FILM[offset + 8] : FILM[next + 8];
  target.canopy = time >= ENTRY_FILM_TIMINGS.powered ? 0 : lerp(FILM[offset + 8], nextCanopy, mix);
  target.stage = time < 2 ? "coast"
    : time < 11 ? "entry"
    : time < 14 ? "parachute"
    : time < 18 ? "shield"
    : time < ENTRY_FILM_DURATION ? "powered" : "surface";
  target.cruiseReleased = time >= ENTRY_FILM_TIMINGS.cruiseRelease;
  target.shieldReleased = time >= ENTRY_FILM_TIMINGS.shield;
  target.landerReleased = time >= ENTRY_FILM_TIMINGS.powered;
  return target;
}
