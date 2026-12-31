'use client';

import { mechanism, thruster, touchdown } from '@/lib/motionSound';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useRouteFlight, useRouteReady } from './RouteFlightContext';
import { createFlightModels } from './flight/flightModels';
import { prepareFlightShaders } from './flight/prepareFlightShaders';
import { createLandingInteraction } from '@/lib/landingInteraction';
import { base, enlargement, landingYaw, padDrop } from '@/lib/landerLayout';
import { altitude as heightAt } from '../expedition/surface';
import { surfacePlaybackTime, SURFACE_ARRIVAL_SECONDS, TOUCHDOWN_SECONDS, DEPLOY_SECONDS } from './flight/arrivalTiming';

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
    const models = createFlightModels((x, z) => {
      const ground = groundRef.current;
      return ground?.geometry.userData.surfaceMeta ? heightAt(ground, x, z) : -.079;
    });
    const abort = new AbortController();
    models.group.visible = false;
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
      initialRotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, landingYaw, 0)),
      soil: createLandingInteraction(groundRef), soilCenter: new THREE.Vector3(), worldFeet: [], stage: '', completed: false, handoffStartedAt: null };
    return () => { abort.abort(); if (surface) surface.current = null; state.current?.soil.dispose(); state.current = null; models.dispose(); gl.shadowMap.needsUpdate = true; invalidate(); };
  }, [visible, scene, camera, gl, groundRef, invalidate, surface]);

  useLayoutEffect(() => {
    if (!landing || !state.current) return;
    const current = state.current;
    current.position.copy(camera.position); current.rotation.copy(camera.quaternion);
    current.fov = (camera as THREE.PerspectiveCamera).fov;
    scene.userData.arrivalActive = true;
    current.floor = current.models.fitSurface(current.landingRotation);
    current.worldFeet = current.models.feet.map(() => new THREE.Vector3());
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
    const previousTime = s.time;
    s.time += Math.min(rawDelta, .25);
    const t = surfacePlaybackTime(s.time);
    const { models } = s;
    models.group.visible = true;
    // Match the atmospheric trajectory's final 2.4 m/s vertical velocity.
    // Engines stop on contact; the pads and suspension absorb the last motion.
    const clearance = Math.max(0, 12 - 2.4 * t);
    const altitude = s.floor + clearance - .014 * THREE.MathUtils.smoothstep(t, 5, 5.22);
    models.ship.position.set(base.x, altitude, base.z);
    const deployed = THREE.MathUtils.clamp((s.time - TOUCHDOWN_SECONDS - .16) / (DEPLOY_SECONDS - .53), 0, 1);
    models.deploy(deployed, clearance);
    if (clearance > 0) thruster(0.72 + 0.28 * (1 - clearance / 12), clearance);
    if (clearance === 0 && surfacePlaybackTime(previousTime) < 5) {
      touchdown();
    }
    if (deployed > 0 && deployed < 1) mechanism(Math.sin(Math.PI * deployed) * 0.69, deployed);
    models.ship.quaternion.copy(s.initialRotation).slerp(s.landingRotation, THREE.MathUtils.smootherstep(t, 3.4, 5.18));
    models.ship.visible = true;
    models.exhaust.visible = t < 5;
    models.flameMat.uniforms.uTime.value = t;
    models.flameMat.uniforms.uPower.value = t < 5 ? 1 : 0;
    s.soilCenter.copy(models.ship.position); s.soilCenter.y = altitude - clearance - padDrop;
    s.soil.thrust(s.soilCenter, clearance, models.flameMat.uniforms.uPower.value, rawDelta);
    if (t >= 5) {
      models.ship.updateMatrixWorld(true);
      for (let index = 0; index < models.feet.length; index++) s.worldFeet[index].copy(models.feet[index]).applyMatrix4(models.ship.matrixWorld);
      s.soil.touchdown(s.worldFeet, .13 * enlargement);
    }

    // Hold the touchdown composition through the soft handoff cover. Restore
    // the saved Home camera only once that cover is fully opaque, so the
    // loading film never flies away from the lander toward the rover.
    const perspective = camera as THREE.PerspectiveCamera;
    const portrait = perspective.aspect < 1;
    // Match the orbital lens for the full handoff, then arc around to
    // the opening side of the deck. Pull back only as the wings open.
    const arc = THREE.MathUtils.smootherstep(s.time, .48, TOUCHDOWN_SECONDS + 1.6);
    const start = Math.atan2(7.4, 12.5);
    const yaw = THREE.MathUtils.lerp(start, landingYaw - .36, arc);
    const wide = THREE.MathUtils.smootherstep(deployed, 0, .54);
    const fit = THREE.MathUtils.lerp(portrait ? 1.3 : 1, Math.max(1, 1.23 / perspective.aspect), wide);
    const distance = THREE.MathUtils.lerp(Math.hypot(7.4, 12.5), 10.75, arc) * fit;
    s.target.copy(models.ship.position);
    s.target.x += 1.67 * wide * Math.sin(landingYaw);
    s.target.z += 1.67 * wide * Math.cos(landingYaw);
    s.target.y += .2 - .89 * arc;
    camera.position.set(
      s.target.x + distance * Math.sin(yaw),
      models.ship.position.y + (2.8 + 3.26 * arc) * fit,
      s.target.z + distance * Math.cos(yaw),
    );
    camera.lookAt(s.target);
    perspective.fov = 43;
    if (t >= 7.4 && s.handoffStartedAt === null) s.handoffStartedAt = s.time;
    // A slow frame can first reveal the handoff stage late. Give its 380 ms
    // cover the full fade duration even when the playback clock skips ahead.
    if (t >= 8.2 && s.handoffStartedAt !== null && s.time - s.handoffStartedAt >= .4) {
      camera.position.copy(s.position); camera.quaternion.copy(s.rotation);
      perspective.fov = s.fov;
    }
    perspective.updateProjectionMatrix();
    if (t < 7.4) gl.shadowMap.needsUpdate = true;
    const stage = t >= 7.4 ? 'handoff' : deployed >= .7 ? 'ramp' : deployed >= .075 ? 'deploying'
      : t >= 5 ? 'touchdown' : 'descent';
    if (stage !== s.stage) { s.stage = stage; setStage(stage); }
    if (s.time >= SURFACE_ARRIVAL_SECONDS) { s.completed = true; finish(); }
  }, .5);
  return null;
}
