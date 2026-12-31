'use client';

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useRouteFlight } from '@/components/navigation/RouteFlightContext';
import { createCruiseVehicle } from '@/components/navigation/flight/cruiseVehicle';
import { flightState } from './spaceFlightState';

/** The same enclosed spacecraft as the other routes, drawn by the native
 * Team composer. No second canvas, destination model, texture or decoder. */
export function TeamTransitCraft() {
  const { scene, camera, invalidate } = useThree();
  const { visible, destination, reduced } = useRouteFlight();
  const owned = useRef<{
    craft: ReturnType<typeof createCruiseVehicle>;
    key: THREE.DirectionalLight;
    fill: THREE.HemisphereLight;
    elapsed: number;
    view: THREE.Vector3;
    target: THREE.Vector3;
    up: THREE.Vector3;
    matrix: THREE.Matrix4;
    attitude: THREE.Quaternion;
    viewRotation: THREE.Quaternion;
  } | null>(null);

  useEffect(() => {
    if (!visible || destination !== 'solar') return;
    const craft = createCruiseVehicle();
    const key = new THREE.DirectionalLight('#fff1df', 3.2);
    const fill = new THREE.HemisphereLight('#bcc9df', '#28180e', .7);
    key.target = craft.group;
    // Position before its first draw, after the native camera has updated.
    craft.group.visible = false;
    scene.add(craft.group, key, fill);
    const state = {
      craft, key, fill, elapsed: 0,
      view: new THREE.Vector3(), target: new THREE.Vector3(0, .2, 0),
      up: new THREE.Vector3(0, 1, 0), matrix: new THREE.Matrix4(),
      attitude: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, -.28, 0)),
      viewRotation: new THREE.Quaternion(),
    };
    owned.current = state;
    invalidate();
    return () => {
      if (owned.current === state) owned.current = null;
      craft.dispose();
      key.removeFromParent(); fill.removeFromParent(); key.dispose(); fill.dispose();
      invalidate();
    };
  }, [visible, destination, scene, invalidate]);

  useFrame((_, delta) => {
    const state = owned.current;
    if (!state || !(camera instanceof THREE.PerspectiveCamera)) return;
    const { craft, key, fill } = state;
    const progress = flightState.arrivalProgress;
    // The camera and ship share the rig's clock, including slow first frames.
    // Departure is real translation beyond the frame, never scale animation.
    const departure = reduced ? progress : THREE.MathUtils.smootherstep(progress, .08, .96);
    if (!reduced) state.elapsed += Math.min(delta, .05);
    craft.group.visible = progress < 1;
    key.visible = fill.visible = craft.group.visible;
    if (!craft.group.visible) return;

    const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
    const distance = 9.6;
    const halfHeight = Math.tan(halfFov) * distance;
    const halfWidth = halfHeight * camera.aspect;
    // Existing Team lens keeps its shorter dimension at 45 degrees. This
    // keeps the unscaled, metre-size craft comfortably framed on phones too.
    const drift = reduced ? 0 : Math.sin(state.elapsed * .22) * .14;
    craft.group.position.set(-halfWidth * .12 + drift - departure * (halfWidth + 4.5),
      -.08 * halfHeight + departure * .6, -distance - departure * 2.4)
      .applyQuaternion(camera.quaternion).add(camera.position);

    // Reuse the other loader's slow tracking view around a fixed cruise
    // attitude, with no tumbling, deployed landing legs or engine exhaust.
    const angle = .78 + state.elapsed * .025;
    state.view.set(Math.cos(angle) * 9.2, -2.7, Math.sin(angle) * 9.2);
    state.matrix.lookAt(state.view, state.target, state.up);
    state.viewRotation.setFromRotationMatrix(state.matrix).invert();
    craft.group.quaternion.copy(camera.quaternion).multiply(state.viewRotation).multiply(state.attitude);
    key.position.set(-18, 24, 14).applyQuaternion(camera.quaternion).add(craft.group.position);
    fill.quaternion.copy(camera.quaternion);
  }, -1);
  return null;
}
