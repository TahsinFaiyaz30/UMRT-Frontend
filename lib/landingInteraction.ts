import * as THREE from 'three';

type GroundRef = { readonly current: THREE.Mesh | null };
export type LandingSoilContact = (
  point: THREE.Vector3, direction: THREE.Vector3, radius: number,
  pressure: number, releaseFraction: number, energy: number, packetLimit: number,
) => boolean;

// The existing soil component owns the receiver and all terrain/particle data.
// A lander owns only its small input state, never a second terrain or dust pool.
const receivers = new WeakMap<THREE.Mesh, LandingSoilContact>();
// Rolling contacts share the lander's soil mass budget and the pointer's
// regolith grid. The wheel rig meters these by distance travelled.
export function pressWheel(ground:THREE.Mesh,point:THREE.Vector3,direction:THREE.Vector3,load:number,energy:number){
  return receivers.get(ground)?.(point,direction,.196,.0048*load,.05+.35*energy,energy,Math.ceil(6*energy));
}
export function registerLandingSoil(ground: THREE.Mesh, contact: LandingSoilContact) {
  receivers.set(ground, contact);
  return () => { if (receivers.get(ground) === contact) receivers.delete(ground); };
}

const finitePoint = (point: THREE.Vector3) => Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z);

/** One bounded, disposable input source for one landing. All positions are world-space. */
export function createLandingInteraction(groundRef: GroundRef) {
  const point = new THREE.Vector3(), direction = new THREE.Vector3();
  let elapsed = 0, phase = 0, contacted = false, disposed = false;
  const receiver = () => groundRef.current ? receivers.get(groundRef.current) : undefined;
  return {
    thrust(center: THREE.Vector3, clearance: number, power: number, delta: number) {
      if (disposed || contacted || !finitePoint(center) || !Number.isFinite(clearance)
        || !Number.isFinite(power) || !Number.isFinite(delta)) return false;
      const contact = receiver();
      if (!contact || clearance > 3 || clearance < -.25 || power <= 0 || delta <= 0) { elapsed = 0; return false; }
      // Never replay a backlog after a slow frame or hidden tab. Six contacts
      // per pulse bound geometry edits and reuse the existing dust packet cap.
      elapsed = Math.min(.14, elapsed + Math.min(delta, .06));
      if (elapsed < .08) return false;
      elapsed -= .08;
      const energy = THREE.MathUtils.clamp(power, 0, 1) * (1 - THREE.MathUtils.smoothstep(clearance, .25, 3));
      if (energy <= .001) return false;
      let changed = false;
      for (let index = 0; index < 6; index++) {
        const angle = phase + index * Math.PI / 3;
        direction.set(Math.cos(angle), 0, Math.sin(angle));
        point.copy(center).addScaledVector(direction, .48 + Math.max(0, clearance) * .16);
        changed = contact(point, direction, .24, .002 * energy,
          (1 - Math.exp(-9 * .08 * energy)) * .82, energy, 16) || changed;
      }
      phase = (phase + 2.3999632297) % (Math.PI * 2);
      return changed;
    },
    touchdown(feet: readonly THREE.Vector3[], footRadius = .18) {
      if (disposed || contacted || !Number.isFinite(footRadius)) return false;
      const contact = receiver();
      if (!contact || feet.length === 0) return false;
      direction.set(0, 0, 0);
      let changed = false;
      for (let index = 0; index < Math.min(4, feet.length); index++) {
        if (!finitePoint(feet[index])) continue;
        contacted = true; elapsed = 0;
        point.copy(feet[index]);
        changed = contact(point, direction, THREE.MathUtils.clamp(footRadius, .08, .4), .014, .16, .55, 20) || changed;
      }
      return changed;
    },
    dispose() { disposed = true; elapsed = 0; },
  };
}
