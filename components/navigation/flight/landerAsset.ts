import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
type Asset = { users: number; promise: Promise<THREE.Group>; retire: () => void; timer?: ReturnType<typeof setTimeout> };
let active: Asset | undefined;

type OwnedWorker = Worker & { _callbacks?: Record<string, { reject: (reason: unknown) => void }> };
// Three r175 implementation hooks: dispose alone terminates workers without
// rejecting their tasks. Libraries also need the same owned abort signal.
type DracoInternals = DRACOLoader & {
  workerPool: OwnedWorker[];
  workerSourceURL: string;
  _initDecoder: () => Promise<void>;
  _loadLibrary: (url: string, type: string) => Promise<ArrayBuffer | string>;
  _getWorker: (id: number, cost: number) => Promise<OwnedWorker>;
  decodeGeometry: (buffer: ArrayBuffer, config: object) => Promise<THREE.BufferGeometry>;
};

function createAsset(): Asset {
  const abort = new AbortController(), signal = abort.signal;
  const entry: Asset = { users: 0, promise: Promise.resolve(new THREE.Group()), retire: () => undefined };
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
  const disposed = new WeakSet<object>();
  const imageURLs = new Set<string>();
  let retired = false;
  const disposeTexture = (texture: THREE.Texture) => {
    if (disposed.has(texture)) return;
    disposed.add(texture); texture.dispose();
    const image = texture.source?.data as { close?: () => void } | undefined;
    // Different texture objects can share one decoded bitmap.
    if (image && typeof image.close === 'function' && !disposed.has(image)) { disposed.add(image); image.close(); }
  };
  const trackTexture = (texture: THREE.Texture) => { if (retired) disposeTexture(texture); else textures.add(texture); };
  const trackMaterial = (material: THREE.Material) => {
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) trackTexture(value);
    if (retired) { if (!disposed.has(material)) { disposed.add(material); material.dispose(); } }
    else materials.add(material);
  };
  const trackGeometry = (geometry: THREE.BufferGeometry) => {
    if (retired) { if (!disposed.has(geometry)) { disposed.add(geometry); geometry.dispose(); } }
    else geometries.add(geometry);
  };
  const trackObject = (object: THREE.Object3D) => object.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    trackGeometry(child.geometry);
    (Array.isArray(child.material) ? child.material : [child.material]).forEach(trackMaterial);
  });
  const disposeResources = () => {
    retired = true;
    imageURLs.forEach(url => URL.revokeObjectURL(url)); imageURLs.clear();
    textures.forEach(disposeTexture); textures.clear();
    for (const material of materials) { disposed.add(material); material.dispose(); }
    materials.clear();
    for (const geometry of geometries) { disposed.add(geometry); geometry.dispose(); }
    geometries.clear();
  };
  const draco = new DRACOLoader().setDecoderPath('/decoders/draco/').setWorkerLimit(1) as DracoInternals;
  draco._loadLibrary = async (url, type) => {
    const response = await fetch(`/decoders/draco/${url}`, { signal });
    if (!response.ok) throw new Error(`Spacecraft decoder download failed (${response.status})`);
    return type === 'arraybuffer' ? response.arrayBuffer() : response.text();
  };
  const initDecoder = draco._initDecoder.bind(draco);
  draco._initDecoder = async () => {
    signal.throwIfAborted();
    await initDecoder();
    // Initialization can create its Blob URL after an earlier dispose call.
    if (signal.aborted) { disposeDecoder(); throw signal.reason; }
  };
  const getWorker = draco._getWorker.bind(draco);
  // GLTFLoader calls preload without awaiting it. Decode tasks still receive
  // failures, but an aborted speculative preload must not reject unhandled.
  draco.preload = () => { void draco._initDecoder().catch(() => undefined); return draco; };
  draco._getWorker = async (id, cost) => {
    signal.throwIfAborted();
    const worker = await getWorker(id, cost);
    if (signal.aborted) { disposeDecoder(); throw signal.reason; }
    return worker;
  };
  const decodeGeometry = draco.decodeGeometry.bind(draco);
  draco.decodeGeometry = async (...args) => {
    const geometry = await decodeGeometry(...args);
    // Own a decoded primitive before GLTFLoader adds further attributes, which
    // can reject independently of the successful Draco decode.
    trackGeometry(geometry); return geometry;
  };
  const disposeDecoder = () => {
    for (const worker of draco.workerPool) {
      for (const callback of Object.values(worker._callbacks ?? {})) callback.reject(signal.reason ?? new DOMException('Spacecraft retired', 'AbortError'));
    }
    draco.dispose();
    draco.workerSourceURL = '';
  };
  entry.retire = () => {
    if (retired) return;
    abort.abort(new DOMException('Spacecraft retired', 'AbortError'));
    disposeDecoder(); disposeResources();
  };
  const loader = new GLTFLoader().setDRACOLoader(draco);
  loader.register(parser => {
    // Partial results need ownership even when another primitive fails before
    // the parser can return a scene. Late ImageBitmap results retire here too.
    const loadImage = parser.loadImageSource.bind(parser);
    parser.loadImageSource = async (index, imageLoader) => {
      const ownedLoader = Object.create(imageLoader) as THREE.Loader;
      ownedLoader.load = (url, onLoad, onProgress, onError) => {
        const isBlob = url.startsWith('blob:');
        if (isBlob) imageURLs.add(url);
        const releaseURL = () => { if (imageURLs.delete(url)) URL.revokeObjectURL(url); };
        if (retired) { releaseURL(); onError?.(signal.reason); return; }
        // GLTFLoader only revokes embedded-image URLs on success. Own failure
        // and abort too, without changing the shared/global image loader.
        const result: unknown = imageLoader.load(url, image => { releaseURL(); onLoad?.(image); }, onProgress, error => { releaseURL(); onError?.(error); });
        if (result instanceof THREE.Texture) trackTexture(result);
        return result;
      };
      const texture = await loadImage(index, ownedLoader); trackTexture(texture); return texture;
    };
    const assignTexture = parser.assignTexture.bind(parser);
    parser.assignTexture = async (...args) => { const texture = await assignTexture(...args); if (texture) trackTexture(texture); return texture; };
    const loadGeometry = parser.loadGeometries.bind(parser);
    parser.loadGeometries = primitives => Promise.all(primitives.map(async primitive => {
      const [geometry] = await loadGeometry([primitive]); trackGeometry(geometry); return geometry;
    }));
    const loadMaterial = parser.loadMaterial.bind(parser);
    parser.loadMaterial = async (...args) => { const material = await loadMaterial(...args); trackMaterial(material); return material; };
    const loadMesh = parser.loadMesh.bind(parser);
    parser.loadMesh = async (...args) => { const mesh = await loadMesh(...args); trackObject(mesh); return mesh; };
    return { name: 'UMRT_owned_lander_resources' };
  });
  const deadline = setTimeout(() => abort.abort(new DOMException('Spacecraft loading timed out', 'TimeoutError')), 20_000);
  entry.promise = new Promise<THREE.Group>((resolve, reject) => {
    const onAbort = () => { disposeDecoder(); disposeResources(); clearTimeout(deadline); reject(signal.reason); };
    signal.addEventListener('abort', onAbort, { once: true });
    void (async () => {
      const response = await fetch('/models/insight-lander.glb', { signal });
      if (!response.ok) throw new Error(`Spacecraft download failed (${response.status})`);
      const data = await response.arrayBuffer(); signal.throwIfAborted();
      const gltf = await loader.parseAsync(data, '/models/');
      gltf.scenes.forEach(trackObject); signal.throwIfAborted();
      resolve(gltf.scene);
    })().catch(error => { abort.abort(error); reject(error); }).finally(() => {
      signal.removeEventListener('abort', onAbort); clearTimeout(deadline); disposeDecoder();
    });
  });
  // Ready rejects immediately on abort, independently of an in-flight bitmap.
  void entry.promise.catch(() => { if (active === entry) active = undefined; });
  return entry;
}

/** Shared immutable NASA maps/geometry. Clone the hierarchy; release its lease
 * only after that clone is removed. The last lease evicts every resource. */
export function acquireLander() {
  if (!active) active = createAsset();
  const entry = active;
  clearTimeout(entry.timer); entry.users++;
  let released = false;
  return { ready: entry.promise, release() {
    if (released) return; released = true; entry.users--;
    if (entry.users) return;
    entry.timer = setTimeout(() => {
      if (entry.users) return;
      entry.retire();
      if (active === entry) active = undefined;
    }, 0);
  } };
}
