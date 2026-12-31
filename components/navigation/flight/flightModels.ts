import * as THREE from 'three';
import { acquireLander } from './landerAsset';
import { base, bay, landingYaw, padDrop, shipScale } from '@/lib/landerLayout';
import { createRoverBay } from './roverBay';
import { rigSolarWings } from './solarWings';

// Mouth centers and outward axes measured from the NASA model's nozzle lips.
// Six pairs, including the six canted engines; coordinates are asset-local.
const NOZZLES = [
  [-.101324, -.089065, -.618876, 0, -1, 0], [-.168658, -.085579, -.579922, -.074123, -.996296, .043602],
  [.101324, -.089065, -.618876, 0, -1, 0], [.168658, -.085579, -.579922, .074123, -.996296, .043602],
  [-.586571, -.085579, .143932, 0, -.996217, -.086904], [-.586646, -.089065, .221686, 0, -1, 0],
  [.586571, -.085579, .143932, 0, -.996217, -.086904], [.586646, -.089065, .221686, 0, -1, 0],
  [-.417913, -.085579, .436042, .074123, -.996296, .043602], [-.485285, -.089065, .397203, 0, -1, 0],
  [.417913, -.085579, .436042, -.074123, -.996296, .043602], [.485285, -.089065, .397203, 0, -1, 0],
];

/** Bounded, owned resources for the navigation film. No global GPU cache. */
export function createFlightModels(height?: (x: number, z: number) => number) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  let disposed = false;
  const geometry = <T extends THREE.BufferGeometry>(value: T): T => { geometries.add(value); return value; };
  const material = <T extends THREE.Material>(value: T): T => { materials.add(value); return value; };
  const group = new THREE.Group();
  const ship = new THREE.Group();
  ship.name = 'Interplanetary navigation lander';
  ship.scale.setScalar(shipScale);
  group.add(ship);
  const feet: THREE.Vector3[] = [];
  const platform = createRoverBay(height ?? (() => 0));
  if (height) group.add(platform.root);
  else {
    // In flight the folded stack moves with the lander. The surface
    // renderer takes over levelling the deck at the matching camera cut.
    platform.root.rotation.y = 0;
    platform.root.position.set(0, (bay.rise + 0.24 - padDrop) / shipScale, 0);
    platform.root.scale.setScalar(1 / shipScale);
    ship.add(platform.root);
  }
  let wings: ReturnType<typeof rigSolarWings>;
  // Use the same three-pad support plane for touchdown and for a drive
  // entered later. Refit after each tilt, which changes the XZ contacts.
  function fitSurface(rotation: THREE.Quaternion) {
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), landingYaw);
    rotation.copy(yaw);
    if (!height) return padDrop;
    const points = feet.map(() => new THREE.Vector3());
    const sample = (i: number) => {
      const point = points[i].copy(feet[i]).multiplyScalar(shipScale).applyQuaternion(rotation);
      point.x += base.x;
      point.z += base.z;
      const h = height(point.x, point.z);
      const offset = h - point.y;
      point.y = h;
      return offset;
    };
    for (let pass = 0; pass < 3 && feet.length === 3; pass++) {
      for (let i = 0; i < 3; i++) sample(i);
      const normal = points[1].sub(points[0]).cross(points[2].sub(points[0])).normalize();
      if (normal.y < 0) normal.negate();
      rotation.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal).multiply(yaw);
    }
    return feet.length ? Math.max(...feet.map((_, i) => sample(i))) : height(base.x, base.z) + padDrop;
  }
  function deploy(t: number, clearance = 0) {
    if (!height) return;
    wings?.deploy(Math.min(1, t / 0.85));
    platform.root.position.y = platform.profile.deck + clearance + 0.24 * (1 - THREE.MathUtils.smoothstep(t, 0.66, 0.87));
    platform.deploy(THREE.MathUtils.clamp((t - 0.15) / 0.85, 0, 1));
  }
  let lease: ReturnType<typeof acquireLander> | undefined;
  let loaded = false;
  let preparation: Promise<void> | undefined;
  const prepare = (signal: AbortSignal) => {
    if (preparation) return preparation;
    lease = acquireLander();
    preparation = lease.ready.then(source => {
      if (disposed || signal.aborted) return;
      const craft = source.clone(true);
      craft.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(craft), size = box.getSize(new THREE.Vector3());
      const scale = 5.3 / Math.max(size.x, size.z);
      const center = box.getCenter(new THREE.Vector3());
      if (height) wings = rigSolarWings(craft);
      const normalized = new THREE.Group();
      craft.scale.setScalar(scale);
      craft.position.set(-center.x * scale, -padDrop / shipScale - box.min.y * scale, -center.z * scale);
      normalized.add(craft); ship.add(normalized);
      ship.updateWorldMatrix(true, true);
      for (const name of ['leg_b', 'leg_l', 'leg_r']) {
        const leg = craft.getObjectByName(name);
        if (!leg) continue;
        const bounds = new THREE.Box3().setFromObject(leg);
        const foot = new THREE.Vector3(), vertex = new THREE.Vector3();
        let count = 0;
        // The lowest vertices form the actual circular pad, not the midpoint
        // of a bounding box containing the entire angled landing strut. NASA's
        // legs have multiple material primitives, so GLTFLoader creates Groups
        // containing meshes instead of making the named leg itself a Mesh.
        leg.traverse(part => {
          if (!(part instanceof THREE.Mesh)) return;
          const positions = part.geometry.getAttribute('position');
          for (let index = 0; index < positions.count; index++) {
            vertex.fromBufferAttribute(positions, index).applyMatrix4(part.matrixWorld);
            if (vertex.y <= bounds.min.y + .002 * scale) { foot.add(vertex); count++; }
          }
        });
        if (count) { foot.divideScalar(count); foot.y = bounds.min.y; feet.push(ship.worldToLocal(foot)); }
      }
      // Keep the shared renderer's depth pass free of lander bitmaps. A
      // rover swap can evict the lander immediately before a shadow draw.
      const depth=material(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}));
      craft.traverse(child=>{
        if(!(child instanceof THREE.Mesh))return;
        child.castShadow=child.receiveShadow=true;
        child.customDepthMaterial=depth;
        child.onBeforeShadow=()=>{if(depth.alphaTest===0)depth.map=null;};
      });
      for (const [x, y, z, ax, ay, az] of NOZZLES) {
        const plume = new THREE.Mesh(plumeGeo, flameMat);
        plume.position.set(x, y, z).multiplyScalar(scale).add(craft.position);
        plume.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(ax, ay, az).normalize());
        exhaust.add(plume);
      }
      loaded = true;
    });
    return preparation;
  };
  const exhaust = new THREE.Group(); ship.add(exhaust); exhaust.visible = false;
  const flameMat = material(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uPower: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; uniform float uPower; uniform float uTime; void main(){vUv=uv;vec3 p=position;p.y*=.75+.25*uPower+.015*sin(uTime*21.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
    fragmentShader: 'varying vec2 vUv; uniform float uPower; uniform float uTime; void main(){float rim=pow(sin(vUv.x*3.14159265),2.);float tail=pow(vUv.y,1.6);float pulse=.9+.1*sin(vUv.y*38.-uTime*22.);gl_FragColor=vec4(mix(vec3(.35,.48,.8),vec3(.85,.76,.55),vUv.y),rim*tail*pulse*uPower*.18);}',
  }));
  const plumeGeo = geometry(new THREE.CylinderGeometry(.069, .26, 1.6, 28, 1, true).translate(0, -.8, 0));
  return { group, ship, feet, prepare, fitSurface, deploy, profile: platform.profile,
    get loaded() { return loaded; }, exhaust, flameMat,
    dispose() {
      if (disposed) return;
      disposed = true; group.removeFromParent(); ship.removeFromParent();
      platform.dispose(); wings?.dispose();
      group.clear(); ship.clear(); lease?.release();
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose());
      geometries.clear(); materials.clear(); textures.clear();
    },
  };
}
