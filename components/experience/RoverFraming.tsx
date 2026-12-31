'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Matrix4, PerspectiveCamera, Quaternion, Vector3, type Mesh } from 'three';
import type { ModelRigHandle } from './ModelRig';
import { useExpedition } from '../expedition/Expedition';

type Frame = { x: number; y: number; w: number; h: number };

/**
 * Fit the camera's off-axis projection to the empty CSS grid cell. Work from
 * the existing per-part bounds, never the CAD vertices. Pose, physical scale,
 * ground contacts and pointer raycasts stay in the same world coordinates.
 */
function makeFitter() {
  const view = new Matrix4();
  const point = new Vector3();
  return (camera: PerspectiveCamera, parts: Mesh[], frame: Frame, width: number, height: number, fill: number) => {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    camera.updateMatrixWorld();
    for (const mesh of parts) {
      const box = mesh.geometry.boundingBox;
      if (!mesh.visible || !box || box.isEmpty()) continue;
      view.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
      for (let i = 0; i < 8; ++i) {
        point.set(
          i & 1 ? box.max.x : box.min.x,
          i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z,
        ).applyMatrix4(view);
        if (point.z >= -camera.near) continue;
        const x = -point.x / point.z;
        const y = point.y / point.z;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    if (right <= left || bottom <= top) return;
    const focal = height * camera.zoom / (2 * Math.tan(camera.fov * Math.PI / 360));
    const zoom = fill * Math.min(frame.w / (right - left), frame.h / (bottom - top)) / focal;
    const x = (width + (left + right) * focal) * .5 - frame.x / zoom;
    const y = (height + (top + bottom) * focal) * .5 - frame.y / zoom;
    camera.setViewOffset(width, height, x, y, width / zoom, height / zoom);
  };
}

export function RoverFraming({ rigRef }: { rigRef: RefObject<ModelRigHandle | null> }) {
  const { game, picker, name } = useExpedition();
  const { camera, scene, size, invalidate } = useThree();
  const frame = useRef<Frame | null>(null);
  const last = useMemo(() => ({
    position: new Vector3(), rotation: new Quaternion(), fov: 0, free: false,
    pose: -1, separation: -1,
  }), []);
  const fit = useMemo(makeFitter, []);

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || (game && !picker)) return;
    const cell = document.querySelector<HTMLElement>(picker ? '[data-rover-frame="picker"]' : '[data-rover-frame="tour"]');
    if (!cell) return;
    const measure = () => {
      // Offset coordinates are relative to the pinned stage, independent of scroll.
      const w = cell.offsetWidth, h = cell.offsetHeight;
      frame.current = { x: cell.offsetLeft + w / 2, y: cell.offsetTop + h / 2, w, h };
      last.pose = -1;
      invalidate();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(cell);
    measure();
    return () => {
      observer.disconnect();
      frame.current = null;
      camera.clearViewOffset();
    };
  }, [camera, game, picker, name, invalidate, size.width, size.height, last]);

  // Run after the suspension and orbit controls, before the single surface draw.
  useFrame(() => {
    const cell = frame.current, rig = rigRef.current;
    if (!cell?.w || !cell.h || !rig?.group || !rig.parts || !(camera instanceof PerspectiveCamera)) return;
    if (scene.userData.arrivalActive || (game && !picker)) return;
    const free = !picker && !!scene.userData.freeExploreActive;
    // The manual viewer keeps the visitor's pan and zoom until the layout
    // changes or the visitor moves the separation slider. Idle frames do no
    // extra matrix work or projections, even with an animated sky.
    if (last.pose >= 0 && last.free === free && camera.view?.enabled) {
      if (free && rig.separation === last.separation) return;
      if (last.pose === rig.poseVersion && last.fov === camera.fov &&
          last.position.distanceToSquared(camera.position) < 1e-10 &&
          1 - Math.abs(last.rotation.dot(camera.quaternion)) < 1e-10) return;
    }
    last.free = free;
    last.pose = rig.poseVersion;
    last.separation = rig.separation;
    last.position.copy(camera.position);
    last.rotation.copy(camera.quaternion);
    last.fov = camera.fov;
    rig.group.updateWorldMatrix(true, true);
    fit(camera, rig.parts, cell, size.width, size.height, free ? .90 : picker ? .94 : .97);
  }, 0.5);

  return null;
}
