/** Arrival starts after real preparation. Each mechanical event remains readable. */
export const ORBIT_ARRIVAL_SECONDS = 8.8;
export const TOUCHDOWN_SECONDS = 3;
export const DEPLOY_SECONDS = 3.4;
export const HANDOFF_SECONDS = TOUCHDOWN_SECONDS + DEPLOY_SECONDS;
export const SURFACE_ARRIVAL_SECONDS = HANDOFF_SECONDS + 1.3;
export const MARS_REVEAL_MS = 300;
export const SURFACE_INITIAL_RATE = 1.6;
export const ENTRY_PLAYBACK_BEATS = [0, 1.1, 3.8, 5.4, 6.8, ORBIT_ARRIVAL_SECONDS] as const;
const ENTRY_FILM_BEATS = [0, 2, 11, 14, 18, 26] as const;

/** Cubic interpolation with endpoint velocities; no allocations per frame. */
function interpolate(t: number, start: number, end: number, a: number, b: number, rateA: number, rateB: number) {
  const span = end - start, u = Math.max(0, Math.min(1, (t - start) / span));
  if (u === 0) return a;
  if (u === 1) return b;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * span * rateA
    + (-2 * u3 + 3 * u2) * b + (u3 - u2) * span * rateB;
}

/** Interpolate physical time, then invert the existing film's linear clock.
 * Smoothing film time alone would still jump in velocity where its compression
 * ratios change. The physical trajectory and order of releases are unmodified. */
export function createEntryPlayback(sample: (time: number) => { physicalTime: number }) {
  const physical = ENTRY_FILM_BEATS.map(time => sample(time).physicalTime);
  const rates = ENTRY_PLAYBACK_BEATS.slice(1).map((time, i) =>
    (physical[i + 1] - physical[i]) / (time - ENTRY_PLAYBACK_BEATS[i]));
  const tangents = [rates[0]];
  for (let i = 1; i < physical.length - 1; i++) {
    const before = ENTRY_PLAYBACK_BEATS[i] - ENTRY_PLAYBACK_BEATS[i - 1];
    const after = ENTRY_PLAYBACK_BEATS[i + 1] - ENTRY_PLAYBACK_BEATS[i];
    const w1 = 2 * after + before, w2 = after + 2 * before;
    tangents.push((w1 + w2) / (w1 / rates[i - 1] + w2 / rates[i]));
  }
  tangents.push(SURFACE_INITIAL_RATE);
  return (elapsedSeconds: number): number => {
    if (Number.isNaN(elapsedSeconds) || elapsedSeconds <= 0) return 0;
    if (elapsedSeconds >= ORBIT_ARRIVAL_SECONDS) return 26;
    let segment = 0;
    while (elapsedSeconds >= ENTRY_PLAYBACK_BEATS[segment + 1]) segment++;
    const time = interpolate(elapsedSeconds, ENTRY_PLAYBACK_BEATS[segment], ENTRY_PLAYBACK_BEATS[segment + 1],
      physical[segment], physical[segment + 1], tangents[segment], tangents[segment + 1]);
    return ENTRY_FILM_BEATS[segment] + (time - physical[segment]) / (physical[segment + 1] - physical[segment])
      * (ENTRY_FILM_BEATS[segment + 1] - ENTRY_FILM_BEATS[segment]);
  };
}

/** Slow continuously toward pad contact, hold the landing, then return Home. */
export function surfacePlaybackTime(elapsedSeconds: number): number {
  if (Number.isNaN(elapsedSeconds) || elapsedSeconds <= 0) return 0;
  if (elapsedSeconds >= SURFACE_ARRIVAL_SECONDS) return 9.2;
  if (elapsedSeconds < TOUCHDOWN_SECONDS) return interpolate(elapsedSeconds, 0, TOUCHDOWN_SECONDS, 0, 5, SURFACE_INITIAL_RATE, 0);
  if (elapsedSeconds < HANDOFF_SECONDS) return interpolate(elapsedSeconds, TOUCHDOWN_SECONDS, HANDOFF_SECONDS, 5, 7.4, 0, 1);
  return interpolate(elapsedSeconds, HANDOFF_SECONDS, SURFACE_ARRIVAL_SECONDS, 7.4, 9.2, 1, 0);
}
