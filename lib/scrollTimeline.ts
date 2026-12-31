/**
 * Normalised scroll timeline (0..1) and phase helpers.
 * Keep phase ranges and easings in one place so the scroll director
 * and any debug UI stay in sync.
 */

export type PhaseName =
  | 'hero_intro'
  | 'zoom_in'
  | 'full_model_reveal'
  | 'part_focus_1'
  | 'part_focus_2_left'
  | 'part_focus_3_right'
  | 'final_recenter'
  | 'free_explore_unlock';

export type Phase = {
  name: PhaseName;
  start: number;
  end: number;
  label: string;
  hotspotIndex: number | null;
};

export const phases: Phase[] = [
  { name: 'hero_intro',          start: 0.00, end: 0.12, label: 'First contact',      hotspotIndex: null },
  { name: 'zoom_in',             start: 0.12, end: 0.25, label: 'The machine',       hotspotIndex: null },
  { name: 'full_model_reveal',   start: 0.25, end: 0.38, label: 'Rover systems',    hotspotIndex: null },
  { name: 'part_focus_1',        start: 0.38, end: 0.51, label: 'Payload frame',       hotspotIndex: 0 },
  { name: 'part_focus_2_left',   start: 0.51, end: 0.64, label: 'Science arm',       hotspotIndex: 1 },
  { name: 'part_focus_3_right',  start: 0.64, end: 0.76, label: 'Mobility',          hotspotIndex: 2 },
  { name: 'final_recenter',      start: 0.76, end: 0.92, label: 'System teardown',   hotspotIndex: null },
  { name: 'free_explore_unlock', start: 0.92, end: 1.00, label: 'Manual control',    hotspotIndex: null },
];

/** Linear interpolation, clamped. */
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

/** Smoothstep easing. */
export const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** Get the local 0..1 progress within a phase. */
export function localProgress(p: Phase, global: number): number {
  if (p.end === p.start) return 1;
  return clamp((global - p.start) / (p.end - p.start));
}

/** Eased local progress. */
export function easedProgress(p: Phase, global: number): number {
  return smoothstep(localProgress(p, global));
}

/** Look up the active phase for a global progress value. */
export function phaseAt(global: number): Phase {
  for (const p of phases) {
    if (global < p.end) return p;
  }
  return phases[phases.length - 1];
}

/** Hotspot in focus for a given global progress (or null). */
export function activeHotspot(global: number): number | null {
  const p = phaseAt(global);
  return p.hotspotIndex;
}

/** Has the user reached the free-explore phase yet? */
export const isInFreeExplore = (global: number) => global >= phases[phases.length - 1].start;
