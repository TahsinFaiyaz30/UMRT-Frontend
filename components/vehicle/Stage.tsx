'use client';
import { useRef, useEffect } from 'react';
import type { mountStage, StageInput } from './vehicleScene';

export type StageStatus = 'loading' | 'live' | 'failed';

export function Stage({
  input,
  onStatus,
  className,
}: {
  input: StageInput;
  onStatus: (s: StageStatus) => void;
  className: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<ReturnType<typeof mountStage> | null>(null);
  const settings = useRef(input);
  useEffect(() => {
    settings.current = input;
    stage.current?.update(input);
  }, [input]);
  useEffect(() => {
    let closed = false;
    void import('./vehicleScene')
      .then(({ mountStage }) => {
        if (!closed && root.current) stage.current = mountStage(root.current, settings.current, onStatus);
      })
      .catch((error) => {
        if (!closed) {
          console.warn('Vehicle view unavailable', error);
          onStatus('failed');
        }
      });
    return () => {
      closed = true;
      stage.current?.dispose();
      stage.current = null;
    };
  }, [onStatus]);
  return (
    <div
      className={className}
      ref={root}
      tabIndex={0}
      role="img"
      aria-label={input.name + ' 3D view. Drag or use the left and right arrow keys to orbit.'}
    />
  );
}
