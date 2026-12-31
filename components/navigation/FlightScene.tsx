'use client';

import { entrySound } from '@/lib/motionSound';
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createEntryVehicle } from './flight/entryVehicle';
import { enlargement, landingYaw } from '@/lib/landerLayout';
import { createTransitWorld, MARS_RADIUS } from './flight/transitWorld';
import { prepareFlightShaders } from './flight/prepareFlightShaders';
import { sampleEntryFilm, type EntryFilmSample } from './flight/entryTrajectory';
import { createEntryPlayback, ORBIT_ARRIVAL_SECONDS } from './flight/arrivalTiming';
import { useRouteFlight } from './RouteFlightContext';
import type { FlightDestination } from '@/lib/routeFlight';
import { createMarsFlightLighting, updateMarsFlightLighting, type MarsFlightLighting } from './flight/marsLighting';

export type { FlightDestination } from '@/lib/routeFlight';
export interface FlightSceneProps {
  destination: FlightDestination; ready: boolean; reducedMotion: boolean;
  onComplete: () => void; onSurface: () => void;
  onFailure?: () => void; onStage?: (stage: string) => void;
}
type Film = {
  vehicle: ReturnType<typeof createEntryVehicle>; world: ReturnType<typeof createTransitWorld>;
  models?: ReturnType<typeof import('./flight/flightModels').createFlightModels>;
  sample: EntryFilmSample; cruiseRelease: number | null; shieldRelease: number | null; shellRelease: number | null;
  elapsed: number; time: number; coast: number; started: boolean; complete: boolean; firstFrame: boolean; stage: string; planetAvailable: boolean;
  forward: THREE.Quaternion; upright: THREE.Quaternion; target: THREE.Vector3; chase: THREE.Vector3; coastView: THREE.Vector3;
  key: THREE.DirectionalLight; fill: THREE.HemisphereLight;
  prepared: boolean;
  lighting: MarsFlightLighting;
};
const smooth = (value: number, from: number, to: number) => THREE.MathUtils.smoothstep(value, from, to);
const entryPlaybackTime = createEntryPlayback(sampleEntryFilm);

/** Synchronous cruise geometry: no model download, decoder, PMREM capture,
 * solar raymarcher or shader warm-up gate before the first spacecraft frame. */
export function FlightScene(props: FlightSceneProps) {
  const { scene, camera, gl, invalidate } = useThree();
  const { report, surface } = useRouteFlight();
  const audioStage = useRef<EntryFilmSample['stage']>('coast');
  const latest = useRef(props); latest.current = props;
  const film = useRef<Film | null>(null);
  const { destination } = props;
  useEffect(() => {
    const abort = new AbortController();
    const vehicle = createEntryVehicle(destination === 'mars' ? enlargement : 1), world = createTransitWorld(destination === 'mars');
    const key = new THREE.DirectionalLight('#fff1df', 3.2); key.position.set(-18, 24, 14);
    const fill = new THREE.HemisphereLight('#bcc9df', '#28180e', .7);
    scene.add(world.group, vehicle.group, key, fill);
    const saved = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), background: scene.background,
      fog: scene.fog, far: camera.far, near: camera.near, fov: (camera as THREE.PerspectiveCamera).fov };
    scene.background = new THREE.Color('#000104'); scene.fog = null;
    camera.near = .5; camera.far = MARS_RADIUS * 12;
    (camera as THREE.PerspectiveCamera).fov = 42; camera.updateProjectionMatrix();
    const current: Film = { vehicle, world, key, fill, lighting: createMarsFlightLighting(), prepared: destination !== 'mars', elapsed: 0, time: 0, coast: 0, started: false, complete: false, firstFrame: false, stage: 'cruise', planetAvailable: false,
      sample: sampleEntryFilm(0), cruiseRelease: null, shieldRelease: null, shellRelease: null,
      forward: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, -.28, 0)),
      upright: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -.28, 0)), target: new THREE.Vector3(), chase: new THREE.Vector3(), coastView: new THREE.Vector3() };
    film.current = current;
    latest.current.onStage?.('cruise');
    const deadline = setTimeout(() => abort.abort(), 10000);
    void world.prepare(abort.signal).then(async () => {
      if (destination === 'mars' && !abort.signal.aborted) {
        await prepareFlightShaders(gl, scene, camera, scene, abort.signal);
        current.prepared = true;
      }
    }).catch(() => {
      if (film.current?.world === world) latest.current.onFailure?.();
    }).finally(() => clearTimeout(deadline));
    invalidate();
    return () => {
      clearTimeout(deadline); abort.abort(); film.current = null; report('canvas', false);
      vehicle.dispose(); world.dispose(); key.removeFromParent(); fill.removeFromParent(); key.dispose();
      scene.background = saved.background; scene.fog = saved.fog;
      camera.position.copy(saved.position); camera.quaternion.copy(saved.quaternion);
      camera.near = saved.near; camera.far = saved.far; (camera as THREE.PerspectiveCamera).fov = saved.fov; camera.updateProjectionMatrix();
    };
  }, [camera, destination, gl, invalidate, report, scene]);

  // Home already holds the decoded lander lease. Acquire its shared source in
  // the background only after readiness; the first cruise frame needs none of it.
  useEffect(() => {
    if (!props.ready || destination !== 'mars' || props.reducedMotion) return;
    const current = film.current;
    if (!current) return;
    const abort = new AbortController();
    let models: Film['models'];
    void import('./flight/flightModels').then(async ({ createFlightModels }) => {
      if (abort.signal.aborted) return;
      models = createFlightModels();
      // The shield is rotationally symmetric. Align the enclosed payload's
      // ramp axis with the final terrain camera before releasing the shell.
      models.ship.rotation.y = landingYaw + .28;
      models.ship.visible = false;
      current.vehicle.landerMount.add(models.ship);
      await models.prepare(abort.signal);
      if (!abort.signal.aborted) await prepareFlightShaders(gl, models.ship, camera, scene, abort.signal);
      if (!abort.signal.aborted) { current.models = models; invalidate(); }
    }).catch(() => { if (!abort.signal.aborted) latest.current.onFailure?.(); });
    return () => { abort.abort(); current.models = undefined; models?.dispose(); };
  }, [destination, props.ready, props.reducedMotion, invalidate, gl, camera, scene]);

  useFrame((_, rawDelta) => {
    const f = film.current, options = latest.current;
    if (!f) return;
    if (!f.firstFrame && gl.info.render.frame > 0) { f.firstFrame = true; report('canvas', true); }
    if (f.complete) return;
    const delta = Math.min(rawDelta, .1);
    if (!options.reducedMotion) f.elapsed += delta;
    if (!f.started && options.ready && (options.reducedMotion || f.prepared && (options.destination !== 'mars' || f.models))) {
      f.started = true; f.planetAvailable = f.world.prepared;
    }
    // Playback should not stretch into a long film on a 20–30 FPS device.
    // Bound only resume/stall spikes; the simulation still samples its path.
    if (f.started) f.time += Math.min(rawDelta, .25);
    else if (!options.reducedMotion) f.coast += delta * 10;
    const mars = options.destination === 'mars';
    const t = mars ? entryPlaybackTime(f.time) : f.time;
    const sample = sampleEntryFilm(t, f.sample);
    const entering = mars && f.started && !options.reducedMotion;
    const travel = options.reducedMotion ? 0 : f.coast + (f.started ? 10 * f.time : 0);
    f.world.grains.visible = !entering || sample.altitude > 80000;
    f.world.update(travel);
    if (entering) {
      entrySound(sample, audioStage.current);
      audioStage.current = sample.stage;
    }
    const ship = f.vehicle.group;
    ship.position.set(0, 0, -travel);
    if (entering) {
      // The blunt shield faces the relative airflow. The parachute trails on
      // that same axis; the lander becomes upright for its terminal burn.
      f.chase.set(0, -Math.sin(sample.pitch), -Math.cos(sample.pitch));
      f.target.set(0, -1, 0);
      ship.quaternion.setFromUnitVectors(f.target, f.chase).multiply(f.upright);
      if (sample.cruiseReleased && f.cruiseRelease === null) f.cruiseRelease = sample.physicalTime;
      if (sample.shieldReleased && f.shieldRelease === null) f.shieldRelease = sample.physicalTime;
      if (sample.landerReleased && f.shellRelease === null) f.shellRelease = sample.physicalTime;
    } else ship.quaternion.copy(f.forward);
    f.vehicle.update({
      cruise: f.cruiseRelease === null ? -1 : sample.physicalTime - f.cruiseRelease,
      shield: f.shieldRelease === null ? -1 : sample.physicalTime - f.shieldRelease,
      backshell: f.shellRelease === null ? -1 : sample.physicalTime - f.shellRelease,
      canopy: entering ? sample.canopy : 0, heat: entering ? sample.heat : 0,
      time: sample.physicalTime,
    });
    if (f.models) {
      f.models.ship.visible = sample.landerReleased;
      f.models.exhaust.visible = sample.landerReleased;
      f.models.flameMat.uniforms.uPower.value = sample.landerReleased ? 1 : 0;
      f.models.flameMat.uniforms.uTime.value = f.elapsed;
    }
    const portrait = camera instanceof THREE.PerspectiveCamera && camera.aspect < 1;
    // Widen the tracking shot to include the full suspension-line length.
    // Return to the exact terrain-camera lens/offset during the terminal burn.
    const parachuteView = entering ? smooth(t, 9, 11.4) * (1 - smooth(t, 18, 21.8)) : 0;
    const terminalView = entering ? smooth(t, 18.6, 22.4) : 0;
    // A real changing vantage point supplies angular star motion and reveals
    // spacecraft depth. The vehicle holds attitude; it does not bob or spin.
    // Once ready, the approach inherits this exact pose without a camera cut.
    const coastAngle = .78 + f.coast * .0045;
    f.coastView.set(Math.cos(coastAngle) * 9.2, -2.7, Math.sin(coastAngle) * 9.2);
    // A side-on three-quarter view reveals the shell's depth. Under canopy
    // the camera looks upward, keeping the cloth silhouetted against the sky
    // instead of enlarging a global map into a blurred ground close-up.
    f.chase.set(10.2 + parachuteView * 17.8, 1.8 - parachuteView * 4.8, 9.5 + parachuteView * 55.5);
    // Raise the tracking camera to reveal the actual planetary limb. Moving
    // Mars millions of metres into view previously looked like a backdrop.
    f.chase.lerp(f.coastView, entering ? 1 - smooth(t, 0, 2) : 1);
    f.target.set(7.4, 2.8, 12.5);
    f.chase.lerp(f.target, terminalView).multiplyScalar(portrait ? 1.3 : 1);
    camera.position.copy(ship.position).add(f.chase);
    f.target.copy(ship.position); f.target.y += .2 + parachuteView * 12;
    camera.lookAt(f.target);
    camera.rotateZ(.035 * (1 - terminalView) * (1 - parachuteView));
    const perspective = camera as THREE.PerspectiveCamera;
    const fov = entering ? 39 + 3 * smooth(t, 0, 2) + terminalView : 39;
    if (perspective.fov !== fov) { perspective.fov = fov; perspective.updateProjectionMatrix(); }
    // A camera-relative tangent frame keeps metre-size hardware precise beside
    // a 3,389.5-km planet. Physical altitude and downrange come from the solver.
    // Mars enters the frame during the opening pan, never as a small toy globe.
    const radius = MARS_RADIUS;
    f.world.planet.position.set(0, -radius - sample.altitude, -travel);
    // Frame the mapped canyon belt rather than a featureless northern plain.
    f.world.planet.rotation.set(1.61973 + sample.downrange / radius, -.34678, -.33052);
    f.world.planet.visible = f.started && f.planetAvailable && mars && !options.reducedMotion;
    f.world.reveal(1);
    const sky = scene.background as THREE.Color;
    const air = entering ? 1 - smooth(sample.altitude, 8000, 70000) : 0;
    // Loading-only skylight fills in with atmospheric depth. This separate
    // flight renderer never writes to the Home lighting or calibration store.
    const lighting = mars ? updateMarsFlightLighting(f.lighting, performance.now()) : undefined;
    sky.setRGB(.0003, .0003, .0012);
    if (lighting) {
      sky.lerp(lighting.hazeColor, Math.pow(air, 1.8));
      f.key.color.set('#fff1df').lerp(lighting.sunColor, air);
      f.key.intensity = THREE.MathUtils.lerp(3.2, lighting.directIntensity, air);
      // The scene uses a translating local frame. Keep the directional target
      // with the craft so long coasts cannot rotate the selected sunlight.
      f.key.target = f.vehicle.group;
      f.key.position.set(-18, 24, 14).lerp(f.target.copy(lighting.direction).multiplyScalar(38), air).add(f.vehicle.group.position);
      f.fill.color.set('#bcc9df').lerp(lighting.sunColor, air);
      f.fill.groundColor.set('#28180e');
      f.fill.intensity = THREE.MathUtils.lerp(.7, lighting.ambientIntensity * .27, air);
    }
    f.world.atmosphere(entering ? sample.altitude : 200000, sample.downrange, surface?.current, lighting);
    const stage = entering ? sample.stage === 'coast' ? 'approach' : sample.stage === 'surface' ? 'powered' : sample.stage : f.started ? 'approach' : 'cruise';
    if (stage !== f.stage) { f.stage = stage; options.onStage?.(stage); }
    if (options.reducedMotion && f.started && f.time > .12) { f.complete = true; options.onComplete(); return; }
    if (mars && f.time >= ORBIT_ARRIVAL_SECONDS) {
      // The final 12 metres continue in the existing deformable terrain scene.
      f.complete = true; options.onSurface();
    } else if (!mars && t >= 1.8) { f.complete = true; options.onComplete(); }
  });
  return null;
}
export default FlightScene;
