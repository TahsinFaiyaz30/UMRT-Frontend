import * as T from 'three';
import type { Rover } from './rover';

// The CAD exports have no light nodes. Coordinates in metres on the front
// (+X) face of each deck, before display scaling or suspension motion.
const mounts: Record<Rover, [number, number, number]> = {
  AURION: [0.176, 0.382, 0.094],
  AXIOS: [0.013, 0.498, 0.178],
  YGGDRASIL: [0.17, 0.478, 0.18],
  TELOS: [0.092, 0.44, 0.175],
  'TELOS 2': [0.062, 0.58, 0.178],
  MAVEN: [0.405, 0.648, 0.172],
};

export function mountHeadlights(deck: T.Object3D, name: Rover, lite = false) {
  const [x, y, z] = mounts[name];
  // Keep the centre of Aurion's existing stereo optics clear. The other
  // front rails carry a small recessed work lamp on each side.
  const surrounds = name === 'AURION';
  const aperture = surrounds ? new T.RingGeometry(0.009, 0.014, 24) : new T.CircleGeometry(0.015, 20);
  const bezel = surrounds ? null : new T.CylinderGeometry(0.019, 0.021, 0.033, 20).rotateZ(-Math.PI / 2);
  const casing = bezel && new T.MeshStandardMaterial({ color: 0x333438, roughness: 0.38, metalness: 0.66 });
  const led = new T.MeshStandardMaterial({
    color: 0x857e72,
    emissive: 0xffe2be,
    emissiveIntensity: 0,
    roughness: 0.22,
    metalness: 0.55,
  });
  const lamps: T.SpotLight[] = [];
  for (const sign of [-1, 1]) {
    const lens = new T.Mesh(aperture, led);
    lens.rotation.y = Math.PI / 2;
    lens.position.set(x + (surrounds ? 0 : 0.025), y, sign * z);
    if (bezel && casing) {
      const body = new T.Mesh(bezel, casing);
      body.position.copy(lens.position);
      body.position.x -= 0.017;
      deck.add(body);
    }
    // Both endpoints belong to the same rigid assembly. The light follows
    // steering and pitch, even while the camera orbits independently.
    const beam = new T.SpotLight(led.emissive, 0, 0, 0.55, 0.88, 2);
    // The two small frusta move with the chassis, independently of solar time.
    beam.shadow.autoUpdate = false;
    beam.castShadow = !lite || sign === 1;
    beam.shadow.mapSize.set(lite ? 256 : 512, lite ? 256 : 512);
    beam.shadow.camera.near = 0.06;
    beam.shadow.normalBias = 0.008;
    beam.shadow.bias = -0.00014;
    beam.visible = false;
    beam.position.copy(lens.position);
    beam.position.x += 0.002;
    beam.target.position.copy(beam.position);
    beam.target.position.x += 2.5;
    beam.target.position.y -= y;
    beam.target.position.z += sign * 0.31;
    deck.add(lens, beam, beam.target);
    lamps.push(beam);
  }
  let previousScale = -1;
  return (sunlight: number, scale: number, moved = false) => {
    const power = 1 - T.MathUtils.smoothstep(sunlight, 0.06, 0.74);
    const refresh = power > 0 && (moved || !lamps[0].visible || scale !== previousScale);
    previousScale = scale;
    led.emissiveIntensity = 5 * power;
    for (const lamp of lamps) {
      lamp.visible = power > 0;
      lamp.intensity = 24 * power * scale * scale;
      lamp.distance = 8 * scale;
      if (refresh && lamp.castShadow) lamp.shadow.needsUpdate = true;
    }
    return refresh;
  };
}
