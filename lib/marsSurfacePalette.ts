import * as THREE from 'three';

// The existing Home palette. Loading borrows these values without recoloring it.
export const TERRAIN_LOW_COLOR = '#571a0f';
export const TERRAIN_HIGH_COLOR = '#a9472c';
export const MARS_RENDER_EXPOSURE = 1.18;
export const SUSPENDED_DUST_REFLECTANCE = new THREE.Color(TERRAIN_LOW_COLOR)
  .lerp(new THREE.Color(TERRAIN_HIGH_COLOR), .52)
  .lerp(new THREE.Color('#c97852'), .58);
