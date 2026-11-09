'use client';

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useRouteFlight, useRouteReady } from './RouteFlightContext';
import { createFlightModels } from './flight/flightModels';
import { prepareFlightShaders } from './flight/prepareFlightShaders';
import { createLandingInteraction } from '@/lib/landingInteraction';
import { surfacePlaybackTime, SURFACE_ARRIVAL_SECONDS } from './flight/arrivalTiming';

/** The loading film lands inside the existing HeroScene. No terrain, lights,
 * sky, soil maps or second surface renderer are created for this sequence. */
export function MarsArrival({ groundRef }: { groundRef: RefObject<THREE.Mesh | null> }) {
  const { visible, landing, setStage, finish, surface } = useRouteFlight();
  const { scene, camera, gl, invalidate } = useThree();
  const [ready, setReady] = useState(false);
  useRouteReady('lander', ready);
  const state = useRef<{
    models: ReturnType<typeof createFlightModels>; time: number; floor: number;
    position: THREE.Vector3; rotation: THREE.Quaternion; fov: number;
    target: THREE.Vector3;
    landingRotation: THREE.Quaternion; initialRotation: THREE.Quaternion;
    soil: ReturnType<typeof createLandingInteraction>; soilCenter: THREE.Vector3; worldFeet: THREE.Vector3[];
    stage: string; completed: boolean; handoffStartedAt: number | null;
  } | null>(null);

  // Warm the ship with the actual destination's materials/environment before
  // the ready signal. Only its own resources are released after arrival.
  useEffect(() => {
    if (!visible) return;
    if (surface) surface.current = groundRef.current;
    const models = createFlightModels();
    const abort = new AbortController();
    models.group.visible = false;
    models.ship.scale.setScalar(.65);
    models.ship.traverse(child => { if (child instanceof THREE.Mesh) { child.castShadow = true; child.receiveShadow = true; } });
    models.exhaust.traverse(child => { child.castShadow = false; });
    scene.add(models.group);
    void models.prepare(abort.signal).then(async () => {
      if (abort.signal.aborted) return;
      await prepareFlightShaders(gl, models.group, camera, scene, abort.signal);
      if (!abort.signal.aborted) setReady(true);
    }).catch(() => { if (!abort.signal.aborted) setReady(true); });
    state.current = { models, time: 0, floor: 0, position: camera.position.clone(), rotation: camera.quaternion.clone(),
      fov: (camera as THREE.PerspectiveCamera).fov, target: new THREE.Vector3(), landingRotation: new THREE.Quaternion(),
      initialRotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -.28, 0)),
      soil: createLandingInteraction(groundRef), soilCenter: new THREE.Vector3(), worldFeet: [], stage: '', completed: false, handoffStartedAt: null };
    return () => { abort.abort(); if (surface) surface.current = null; state.current?.soil.dispose(); state.current = null; models.dispose(); gl.shadowMap.needsUpdate = true; invalidate(); };
  }, [visible, scene, camera, gl, groundRef, invalidate, surface]);

  useLayoutEffect(() => {
    if (!landing || !state.current) return;
    const current = state.current;
    current.position.copy(camera.position); current.rotation.copy(camera.quaternion);
    current.fov = (camera as THREE.PerspectiveCamera).fov;
    scene.userData.arrivalActive = true;
    // Sample the actual height grid at the three foot positions, including soil
    // deformation. The existing terrain is never flattened or replaced.
    const ground = groundRef.current;
    const meta = ground?.geometry.userData.surfaceMeta as { size: number; segments: number } | undefined;
    const heightAt = (x: number, z: number) => {
      if (!ground || !meta) return -.079;
      const column = THREE.MathUtils.clamp((x / meta.size + .5) * meta.segments, 0, meta.segments);
      const row = THREE.MathUtils.clamp((z / meta.size + .5) * meta.segments, 0, meta.segments);
      const i = Math.floor(column), j = Math.floor(row), stride = meta.segments + 1;
      const nextI = Math.min(i + 1, meta.segments), nextJ = Math.min(j + 1, meta.segments);
      const p = ground.geometry.attributes.position;
      return ground.position.y + THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(p.getZ(j * stride + i), p.getZ(j * stride + nextI), column - i),
        THREE.MathUtils.lerp(p.getZ(nextJ * stride + i), p.getZ(nextJ * stride + nextI), column - i), row - j);
    };
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -.28);
    current.landingRotation.copy(yaw);
    const feet = current.models.feet;
    // Fit the actual three-pad support plane. Re-evaluate after tilt because
    // tilting the chassis changes each pad's horizontal contact position.
    for (let pass = 0; pass < 3 && feet.length === 3; pass++) {
      const points = feet.map(foot => {
        const point = foot.clone().multiplyScalar(.65).applyQuaternion(current.landingRotation);
        point.x += -5; point.z += -4; point.y = heightAt(point.x, point.z); return point;
      });
      const normal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).normalize();
      if (normal.y < 0) normal.negate();
      current.landingRotation.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal).multiply(yaw);
    }
    current.floor = feet.length ? Math.max(...feet.map(foot => {
      const point = foot.clone().multiplyScalar(.65).applyQuaternion(current.landingRotation);
      return heightAt(-5 + point.x, -4 + point.z) - point.y;
    })) : heightAt(-5, -4) + 2.0725 * .65;
    current.worldFeet = feet.map(() => new THREE.Vector3());
    invalidate();
    return () => {
      delete scene.userData.arrivalActive;
      current.models.group.visible = false;
      // A manual skip or route change can interrupt descent. Always return
      // camera ownership to the Home director at its saved composition.
      camera.position.copy(current.position); camera.quaternion.copy(current.rotation);
      (camera as THREE.PerspectiveCamera).fov = current.fov; camera.updateProjectionMatrix();
      gl.shadowMap.needsUpdate = true; invalidate();
    };
  }, [landing, camera, gl, scene, groundRef, invalidate]);

  useFrame((_, rawDelta) => {
    const s = state.current;
    if (!landing || !s || !s.models.loaded || s.completed) return;
    s.time += Math.min(rawDelta, .25);
    const t = surfacePlaybackTime(s.time);
    const { models } = s;
    models.group.visible = true;
    // Match the atmospheric trajectory's final 2.4 m/s vertical velocity.
    // Engines stop on contact; the pads and suspension absorb the last motion.
    const clearance = Math.max(0, 12 - 2.4 * t);
    const altitude = s.floor + clearance - .014 * THREE.MathUtils.smoothstep(t, 5, 5.22);
    models.ship.position.set(-5, altitude, -4);
    models.ship.quaternion.copy(s.initialRotation).slerp(s.landingRotation, THREE.MathUtils.smootherstep(t, 3.4, 5.18));
    models.ship.visible = true;
    models.exhaust.visible = t < 5;
    models.flameMat.uniforms.uTime.value = t;
    models.flameMat.uniforms.uPower.value = t < 5 ? 1 : 0;
    s.soilCenter.copy(models.ship.position); s.soilCenter.y = altitude - clearance - 2.0725 * .65;
    s.soil.thrust(s.soilCenter, clearance, models.flameMat.uniforms.uPower.value, rawDelta);
    if (t >= 5) {
      models.ship.updateMatrixWorld(true);
      for (let index = 0; index < models.feet.length; index++) s.worldFeet[index].copy(models.feet[index]).applyMatrix4(models.ship.matrixWorld);
      s.soil.touchdown(s.worldFeet, .13);
    }

    // Hold the touchdown composition through the soft handoff cover. Restore
    // the saved Home camera only once that cover is fully opaque, so the
    // loading film never flies away from the lander toward the rover.
    const portrait = camera instanceof THREE.PerspectiveCamera && camera.aspect < 1;
    // Broad three-quarter tracking view: descending terrain and converging
    // contact shadows provide depth without inflating the vehicle on screen.
    camera.position.set(7.4, 2.8, 12.5).multiplyScalar(portrait ? 1.3 : 1).add(models.ship.position);
    s.target.copy(models.ship.position); s.target.y += .2;
    camera.lookAt(s.target);
    const perspective = camera as THREE.PerspectiveCamera;
    perspective.fov = 43;
    if (t >= 7.4 && s.handoffStartedAt === null) s.handoffStartedAt = s.time;
    // A slow frame can first reveal the handoff stage late. Give its 380 ms
    // cover the full fade duration even when the playback clock skips ahead.
    if (t >= 8.2 && s.handoffStartedAt !== null && s.time - s.handoffStartedAt >= .4) {
      camera.position.copy(s.position); camera.quaternion.copy(s.rotation);
      perspective.fov = s.fov;
    }
    perspective.updateProjectionMatrix();
    if (t < 5.3) gl.shadowMap.needsUpdate = true;
    const stage = t >= 7.4 ? 'handoff' : t >= 5 ? 'touchdown' : 'descent';
    if (stage !== s.stage) { s.stage = stage; setStage(stage); }
    if (s.time >= SURFACE_ARRIVAL_SECONDS) { s.completed = true; finish(); }
  }, .5);
  return null;
}
