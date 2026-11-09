'use client';

import { useEffect } from 'react';
import { useGLTF } from '@react-three/drei';
import type { Object3D } from 'three';
import { disposeObjectResources } from '@/lib/threeDisposal';

// A shared rover may survive React's effect replay or a direct Home/Join
// handoff. Only its final owner may close the decoded images and loader cache.
const owners = new WeakMap<Object3D, { users: number; timer?: ReturnType<typeof setTimeout> }>();
export function useOwnedModel(scene: Object3D, path: string) {
  useEffect(() => {
    const entry = owners.get(scene) ?? { users: 0 };
    owners.set(scene, entry);
    clearTimeout(entry.timer);
    entry.users++;
    return () => {
      entry.users--;
      if (entry.users !== 0) return;
      entry.timer = setTimeout(() => {
        if (entry.users !== 0) return;
        disposeObjectResources(scene, { textures: true });
        useGLTF.clear(path);
        owners.delete(scene);
      }, 0);
    };
  }, [scene, path]);
}
