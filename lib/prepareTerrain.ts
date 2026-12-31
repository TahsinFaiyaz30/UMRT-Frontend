import { terrainBuffers, type GridBuffers, type GridInput } from './terrainBuffers';

// Keep the original height field for deformation, distance sampling and
// recovery on browsers where a worker cannot be started (including CSP).
export async function prepareTerrain(input: GridInput): Promise<GridBuffers> {
  if (typeof Worker === 'undefined') return terrainBuffers(input);
  let worker: Worker | undefined;
  let timeout: number | undefined;
  try {
    const job = new Worker(new URL('./terrain.worker.ts', import.meta.url), { name: 'Mars terrain' });
    worker = job;
    return await new Promise<GridBuffers>((resolve, reject) => {
      job.onmessage = ({ data }) => resolve(data);
      job.onerror = (event) => {
        event.preventDefault();
        reject(event.error);
      };
      job.onmessageerror = reject;
      timeout = window.setTimeout(() => reject(Error('Terrain worker timeout')), 5000);
      const heights = input.heights.slice();
      job.postMessage({ ...input, heights }, [heights.buffer]);
    });
  } catch {
    worker?.terminate();
    return terrainBuffers(input);
  } finally {
    if (timeout !== undefined) window.clearTimeout(timeout);
    worker?.terminate();
  }
}
