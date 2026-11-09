import * as THREE from 'three';
import {
  ambientDaylightFactor, getSolarCalibrationSettings, solarLightingFromSettings,
  solarDaylightFactorFromPosition, writeAutomaticMarsSunPosition,
  type SolarCalibrationSettings,
} from '@/lib/solarCalibration';
import { SUSPENDED_DUST_REFLECTANCE } from '@/lib/marsSurfacePalette';

/** Keep the selected illuminant's channel ratios, without a beige tint,
 * desaturation, or square-root lift of the selected color. */
export function writeMarsHazeColor(out: THREE.Color, dust: THREE.Color, sun: THREE.Color, strength: number, daylight: number) {
  const energy = Math.max(0, strength) * ambientDaylightFactor(daylight);
  return out.setRGB(Math.pow(dust.r, .72), Math.pow(dust.g, .72), Math.pow(dust.b, .72))
    .multiply(sun).multiplyScalar(energy);
}

export function createMarsFlightLighting() {
  return {
    settings: null as SolarCalibrationSettings | null,
    sunColor: new THREE.Color(), hazeColor: new THREE.Color(),
    direction: new THREE.Vector3(), position: [0, 0, 0] as [number, number, number],
    scratch: { azimuth: 0, elevation: 0, localSolarTimeHours: 0 },
    strength: 1, daylight: 1, glow: 1, directIntensity: 0, ambientIntensity: 0,
  };
}
export type MarsFlightLighting = ReturnType<typeof createMarsFlightLighting>;

/** Read the same store and automatic clock as Home, without setting either. */
export function updateMarsFlightLighting(state: MarsFlightLighting, now: number) {
  const settings = getSolarCalibrationSettings();
  if (state.settings !== settings) {
    const solar = solarLightingFromSettings(settings);
    state.settings = settings;
    state.sunColor.set(solar.color);
    state.position[0] = solar.position[0]; state.position[1] = solar.position[1]; state.position[2] = solar.position[2];
    state.strength = settings.intensity; state.glow = settings.glow;
  }
  if (settings.autoSunCycle) writeAutomaticMarsSunPosition(now, state.position, state.scratch);
  state.daylight = settings.autoSunCycle ? solarDaylightFactorFromPosition(state.position) : 1;
  state.direction.set(...state.position).normalize();
  state.directIntensity = state.strength * 3.25 * state.daylight;
  state.ambientIntensity = state.strength * 3.25 * ambientDaylightFactor(state.daylight);
  writeMarsHazeColor(state.hazeColor, SUSPENDED_DUST_REFLECTANCE, state.sunColor, state.strength, state.daylight);
  return state;
}
