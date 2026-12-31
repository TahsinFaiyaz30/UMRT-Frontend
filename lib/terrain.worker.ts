import { terrainBuffers, type GridInput } from './terrainBuffers';

self.onmessage = ({ data }: MessageEvent<GridInput>) => {
  const fields = terrainBuffers(data);
  self.postMessage(fields, { transfer: Object.values(fields).map((array) => array.buffer) });
};
