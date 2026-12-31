'use client';

import { mechanism } from '@/lib/motionSound';
import { forwardRef, useEffect, useImperativeHandle, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import { loadRover, liteModel, release } from '../vehicle/rover';
import { createDustReceiver, type DustReceiver, type DustMemory } from '../vehicle/dustFilm';
import { mountHeadlights } from '../vehicle/headlights';
import { articulate, type Rig } from '../vehicle/articulation';
import { useExpedition } from '../expedition/Expedition';
import { createTraverseScene, makeLandscape } from '../expedition/traverseScene';
import { altitude, groundRig, trackBed } from '../expedition/surface';

export type ModelRigHandle = {
  readonly group: T.Group | null;
  readonly parts: T.Mesh[] | undefined;
  readonly poseVersion: number;
  readonly separation: number;
};
type Props = {
  sunlight: RefObject<number>;
  groundRef: RefObject<T.Mesh | null>;
  progress?: RefObject<number>;
};

export const ModelRig = forwardRef<ModelRigHandle, Props>(function ModelRig(
  { groundRef, progress, sunlight },
  ref,
) {
  const group = useRef<T.Group>(null);
  const { name, picker, game, retry, setLoaded, setFailed } = useExpedition();
  const dustHistory = useRef(new Map<string, DustMemory>());
  const rig = useRef<(Rig & { headlights: ReturnType<typeof mountHeadlights> }) | null>(null),
    field = useRef<ReturnType<typeof createTraverseScene> | null>(null);
  const { scene, gl, invalidate, camera, size } = useThree();
  const bed = useRef<ReturnType<typeof trackBed> | null>(null);
  const previous = useRef({
    version: 0, explode: -1, mode: -1, arm: 0, sampling: false,
    position: new T.Vector3(), rotation: new T.Quaternion(),
  });
  const saved = useRef<{ position: T.Vector3; rotation: T.Quaternion; fov: number } | null>(null);
  const target = useRef(new T.Vector3());
  useImperativeHandle(
    ref,
    () => ({
      get group() {
        return group.current;
      },
      get parts() {
        return rig.current?.parts;
      },
      get poseVersion() {
        return previous.current.version;
      },
      get separation() {
        return previous.current.explode;
      },
    }),
    [],
  );
  useEffect(() => {
    if (!groundRef.current) return;
    const floor = groundRef.current;
    const land = makeLandscape(floor, liteModel());
    scene.add(land);
    return () => {
      release(land);
      delete floor.userData.wheelStones;
      bed.current?.dispose();
      bed.current = null;
    };
  }, [groundRef, scene]);
  useEffect(() => {
    const floor = groundRef.current;
    let dust: DustReceiver | undefined;
    const request = new AbortController(),
      host = group.current!;
    const { signal } = request;
    const lite = liteModel();
    const fetchAsset = async () => {
      try {
        setFailed(false);
        const root = await loadRover(name, signal, lite).catch((error) => {
          if (signal.aborted || lite) throw error;
          return loadRover(name, signal, true);
        });
        if (signal.aborted) {
          release(root);
          return;
        }
        const vehicle = articulate(root, name);
        if (floor) {
          const history: DustMemory = dustHistory.current.get(name) ?? new Map();
          dustHistory.current.set(name, history);
          dust = createDustReceiver(root, history);
          floor.userData.roverDust = dust;
        }
        const headlights = mountHeadlights(root.getObjectByName('deck')!, name, lite);
        rig.current = { ...vehicle, headlights };
        host.add(root);
        previous.current.version++;
        host.userData.occludes = vehicle.occludes;
        gl.shadowMap.needsUpdate = true;
        invalidate();
        setLoaded(name);
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    };
    const timer = window.setTimeout(fetchAsset, 50);
    return () => {
      window.clearTimeout(timer);
      request.abort();
      delete host.userData.occludes;
      if (floor && floor.userData.roverDust === dust) delete floor.userData.roverDust;
      dust?.dispose();
      if (rig.current) release(rig.current.root);
      rig.current = null;
      setLoaded(null);
    };
  }, [name, gl, invalidate, retry, setFailed, setLoaded, groundRef]);
  useEffect(() => {
    if (!game || !groundRef.current) return;
    const redraw = () => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
    bed.current ??= trackBed(groundRef.current, liteModel(), gl);
    const map = createTraverseScene(game, groundRef.current, bed.current, redraw);
    field.current = map;
    scene.add(map.field);
    redraw();
    return () => {
      map.dispose();
      field.current = null;
      redraw();
    };
  }, [game, scene, gl, groundRef, invalidate]);

  useFrame((state, delta) => {
    const root = group.current,
      ground = groundRef.current;
    if (!ground || !root || scene.userData.arrivalActive) return;
    if (field.current) field.current.field.visible = !picker;
    const lens = camera as T.PerspectiveCamera;
    const prev = previous.current;
    const dt = Math.min(delta, 0.09);
    const active = !!game || picker;
    if (active && !saved.current)
      saved.current = { position: lens.position.clone(), rotation: lens.quaternion.clone(), fov: lens.fov };
    if (!active && saved.current) {
      const snapshot = saved.current;
      lens.position.copy(snapshot.position);
      lens.quaternion.copy(snapshot.rotation);
      lens.fov = snapshot.fov;
      lens.updateProjectionMatrix();
      saved.current = null;
    }
    const vehicle = rig.current;
    if (!vehicle) return;
    const explode = active ? 0 : (progress?.current ?? 0);
    if (game && !picker && field.current) {
      field.current.frame(dt, vehicle, root, lens);
    } else {
      root.position.set(0, altitude(ground, 0, 0), 0);
      root.scale.setScalar(vehicle.spec.scale);
      const angle = picker ? 0.14 : 0;
      vehicle.pose(explode, false);
      groundRig(ground, vehicle, root, angle, dt);
      if (picker) {
        const ratio = size.width / size.height;
        const compact = ratio < 1.12;
        const dist = compact ? Math.max(8.4, 7.05 / ratio) : Math.max(8.45, 10.7 / ratio);
        lens.position.set(0.625 * dist, 1.15 + 0.154 * dist, 0.781 * dist);
        target.current.set(0, 1.35, 0);
        lens.lookAt(target.current);
        if (lens.fov !== 35) {
          lens.fov = 35;
          lens.updateProjectionMatrix();
        }
      }
    }
    bed.current?.flush();
    const mode = picker ? 1 : game ? 2 : 0;
    const arm = game?.arm ?? 0;
    if (mode === 0 && prev.mode === 0 && prev.explode !== explode) {
      mechanism(Math.abs(prev.explode - explode) / Math.max(dt, 0.01), explode, explode - 0.5);
    }
    const sampling = !!game && !picker && game.target >= 0;
    // Use the actual solved pose, including coasting, suspension settling,
    // touch input and the arm. Even one stale frame can sweep a dark band
    // across a moving chassis. Orbiting the camera leaves these maps intact.
    const changed = mode !== prev.mode || explode !== prev.explode ||
      sampling || prev.sampling || arm !== prev.arm ||
      prev.position.distanceToSquared(root.position) > 0.000001 ||
      1 - Math.abs(prev.rotation.dot(root.quaternion)) > 0.0000001;
    if (changed) {
      prev.version++;
      prev.position.copy(root.position);
      prev.rotation.copy(root.quaternion);
      prev.mode = mode;
      prev.explode = explode;
      prev.sampling = sampling;
      prev.arm = arm;
      gl.shadowMap.needsUpdate = true;
    }
    if (vehicle.headlights(sunlight.current, root.scale.x, gl.shadowMap.needsUpdate)) {
      gl.shadowMap.needsUpdate = true;
    }
  });
  return <group ref={group} name="rover-model-rig" />;
});
