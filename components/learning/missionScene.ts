import { audible } from '@/lib/sound';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { isLibrary, lessons, locations, type View } from './lessons';
import { makeSky } from './sky';
import { finishHardware } from './hardware';

const radians = THREE.MathUtils.degToRad;
const poses = {
  overview: [-0.35, 1.13, 0.52, 0.965],
  Communications: [-0.1, 0.84, -0.24, 1.87],
  Power: [-0.22, 1.75, 0.66, 1.54],
  Imaging: [-1.16, 1.96, -0.38, 2.15],
};

async function loadOrbiter() {
  const decoder = new DRACOLoader().setDecoderPath('/decoders/draco/').setWorkerLimit(2);
  try {
    const { scene } = await new GLTFLoader()
      .setDRACOLoader(decoder)
      .loadAsync('/models/mars-reconnaissance-orbiter.glb?v=1');
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = object.receiveShadow = true;
      finishHardware(object.material);
    });
    return scene;
  } finally {
    decoder.dispose();
  }
}

function release(object: THREE.Object3D) {
  const maps = new Set<THREE.Texture>();
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.dispose();
    const material = child.material;
    if (material.map) maps.add(material.map);
    material.dispose();
  });
  maps.forEach((texture) => {
    texture.dispose();
    texture.image?.close?.();
  });
}

export type SceneState = { view: View; paused: boolean; reading: boolean; reset: number; alternate: boolean };

export function mountMission(
  host: HTMLElement,
  input: SceneState,
  markers: HTMLElement[],
  pin: HTMLElement,
  survey: HTMLElement,
  ready: (state: 'mars' | 'earth' | 'failed') => void,
) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const canvas = renderer.domElement;
  host.append(canvas);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 600);
  const sky = makeSky();
  const uniforms = sky.material.uniforms;
  const location = uniforms.location.value.set(282.3, -9.7);
  let terrain: DataView | undefined;
  let surveyRequested = false;

  function surveyCanyon() {
    if (!surveyRequested) {
      surveyRequested = true;
      fetch('/textures/solar/learning-valles.bin')
        .then(async (response) => {
          if (!response.ok || disposed) return;
          const buffer = await response.arrayBuffer();
          if (buffer.byteLength !== 512 * 320 * 2 || disposed) return;
          terrain = new DataView(buffer);
          invalidate();
        })
        .catch(() => {
          /* Coordinates remain available offline. */
        });
    }
    const column = Math.floor((location.x - 270) * 16),
      row = Math.floor(-location.y * 16);
    const metres = terrain?.getInt16(2 * (row * 512 + column), true);
    const position = (-location.y).toFixed(2) + '° S  ' + location.x.toFixed(2) + '° E';
    survey.textContent = metres == null ? position : position + '  /  ' + (metres / 1000).toFixed(1) + ' km';
  }
  const vehicle = new THREE.Group();
  const key = new THREE.DirectionalLight(0xfff1db, 4.1);
  key.position.set(38, 115, 90);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -57, right: 57, top: 57, bottom: -57, near: 10, far: 250 });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.00018;
  key.shadow.normalBias = 0.042;
  const rim = new THREE.DirectionalLight(0xb9d9ff, 1.8);
  rim.position.set(-1, 0.23, -0.47);
  const fill = new THREE.HemisphereLight(0xc6d9ff, 0xffaa74, 0.38);
  scene.add(sky, vehicle, key, rim, fill);

  let disposed = false,
    marsReady = false,
    earthReady = false;
  const loader = new THREE.TextureLoader();
  const textures: THREE.Texture[] = [];
  async function texture(name: string, raw = false) {
    const map = await loader.loadAsync('/textures/solar/' + name + '.webp');
    if (disposed) {
      map.dispose();
      return null;
    }
    map.colorSpace = raw ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.anisotropy = 4;
    textures.push(map);
    return map;
  }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const base = new THREE.Vector3(-2, -10, 0);
  const origin = new THREE.Vector3();
  const targetPoint = new THREE.Vector3();
  const angles = new THREE.Euler(0, 0, 0, 'ZXY');
  const target = new THREE.Quaternion();
  const projected = new THREE.Vector3();
  const points = lessons.map(({ point }) => new THREE.Vector3(...point));
  let frame = 0,
    last = 0,
    elapsed = 0,
    width = 0,
    height = 0;
  let zoom = 1,
    initialized = false,
    earthShown = false;
  let yaw = 0,
    pitch = 0,
    lon = 0,
    lat = 0;
  let view = input.view,
    reset = input.reset;
  let mode = input.alternate;
  let pointer: number | null = null,
    lastX = 0,
    lastY = 0;
  let visible = true;
  let loadingEarth = false;
  let marsError = false,
    earthError = false;

  function invalidate() {
    if (!disposed && !frame && visible && !document.hidden && !input.reading) {
      frame = requestAnimationFrame(render);
    }
  }

  function failed() {
    if (!disposed) {
      initialized = false;
      ready('failed');
    }
  }
  function loadEarth() {
    if (loadingEarth || disposed) return;
    loadingEarth = true;
    Promise.all([texture('earth'), texture('earth-night'), texture('earth-clouds', true)])
      .then(([surface, lights, clouds]) => {
        if (disposed) return;
        uniforms.world.value = surface;
        uniforms.night.value = lights;
        uniforms.clouds.value = clouds;
        earthReady = true;
        invalidate();
      })
      .catch(() => {
        earthError = true;
        if (isLibrary(input.view)) failed();
      });
  }

  Promise.all([
    loadOrbiter().then((model) => {
      if (disposed) release(model);
      else vehicle.add(model);
    }),
    texture('mars'),
    texture('learning-valles', true),
  ])
    .then(([, surface, relief]) => {
      if (disposed) return;
      uniforms.mars.value = surface;
      uniforms.slopes.value = relief;
      marsReady = true;
      invalidate();
    })
    .catch(() => {
      marsError = true;
      if (!isLibrary(input.view)) failed();
    });

  function render(now: number) {
    frame = 0;
    if (!width || !height || input.reading || disposed) return;
    const dt = Math.min(0.065, (now - last) / 1000);
    const moving = !motion.matches && !input.paused;
    const compact = width >= 520 && width > height && height <= 590;
    const narrow = width <= 800 && !compact;
    const changed = view !== input.view || mode !== input.alternate;
    if (initialized && changed) {
      const next = lessons.findIndex(item => item.topic === input.view);
      audible()?.play('press', input.alternate ? 'switch' : 'stopB', 0.108 + 0.01 * Math.max(0, next),
        input.alternate ? 0.35 : -0.18, 1, 5800, 0.15);
    }
    if (changed || reset !== input.reset) {
      yaw = pitch = 0;
      location.set(282.3, -9.7);
      view = input.view;
      mode = input.alternate;
      reset = input.reset;
    }
    const earth = isLibrary(view);
    if (earth ? earthError : marsError) return failed();
    if (earth) loadEarth();
    if (earth ? !earthReady : !marsReady) return;
    const cut = !initialized || earth !== earthShown;
    if (moving && !earth && !changed && pointer === null && !cut && now - last < 32) {
      invalidate();
      return;
    }
    last = now;
    if (moving && pointer === null) elapsed += dt;
    const blend = cut || motion.matches ? 1 : 1 - Math.exp(-dt * (pointer === null ? 6 : 24));
    uniforms.onEarth.value = earth;
    vehicle.visible = !earth;
    let animating = false;
    if (isLibrary(view)) {
      const spot = locations[view];
      const dLon = radians(spot.lon) + yaw - lon;
      const shortest = Math.atan2(Math.sin(dLon), Math.cos(dLon));
      lon += shortest * blend;
      const dLat = THREE.MathUtils.clamp(radians(spot.lat) + pitch, -1.48, 1.48) - lat;
      lat += dLat * blend;
      animating = Math.abs(shortest) + Math.abs(dLat) > 0.00005;
      const radius = narrow ? Math.min(width * 0.35, height * 0.16) : Math.min(width * 0.295, height * 0.438);
      const cx = width * (narrow ? 0.727 : 0.794),
        cy = height * (narrow ? 0.195 : 0.523);
      uniforms.globe.value.set(cx, height - cy, radius);
      uniforms.orientation.value.set(lon, lat);
      // Show the pin only as its location comes round the limb.
      const delta = radians(spot.lon) - lon;
      const phi = radians(spot.lat);
      const x = Math.sin(delta) * Math.cos(phi);
      const y = Math.sin(phi) * Math.cos(lat) - Math.cos(phi) * Math.cos(delta) * Math.sin(lat);
      pin.style.transform = 'translate3d(' + (cx + x * radius) + 'px,' + (cy - y * radius) + 'px,0)';
      const facing = Math.sin(phi) * Math.sin(lat) + Math.cos(phi) * Math.cos(delta) * Math.cos(lat);
      pin.style.opacity = facing > 0.4 && cx + x * radius < width - 84 && cy - y * radius > 120 ? '1' : '0';
    } else {
      const [rx, ry, rz, scale] = poses[view];
      const shadow = view === 'Power' && mode ? 1 : 0;
      const nadir = view === 'Imaging' && mode ? 1 : 0;
      if (nadir) surveyCanyon();
      const dark = (uniforms.nightfall.value = THREE.MathUtils.lerp(uniforms.nightfall.value, shadow, blend));
      const look = (uniforms.downlook.value = THREE.MathUtils.lerp(uniforms.downlook.value, nadir, blend));
      key.intensity = 4.1 * (1 - dark);
      // Soft fill retains the hardware silhouette during the eclipse demo.
      rim.intensity = 1.8 - dark * 0.94;
      fill.intensity = 0.38 - dark * 0.04;
      vehicle.visible = look < 0.98;
      const index = lessons.findIndex((l) => l.topic === view);
      targetPoint.copy(base);
      if (index >= 0) targetPoint.lerp(points[index], 0.85);
      origin.lerp(targetPoint, blend);
      zoom += (scale - zoom) * blend;
      // A gentle change of observer position keeps the solar wings in frame.
      // The independent trackball rotation is always under visitor control.
      angles.set(
        rx + pitch + 0.031 * Math.cos(elapsed * 0.22),
        ry + yaw + 0.046 * Math.sin(elapsed * 0.21),
        rz,
      );
      target.setFromEuler(angles);
      vehicle.quaternion.slerp(target, blend);
      vehicle.position.copy(origin).applyQuaternion(vehicle.quaternion).negate();
      const span = narrow
        ? Math.min(width * 1.05, height * (height < 700 ? .38 : .446))
        : Math.min(width * .565, height * (compact ? .67 : 1.02));
      camera.position.z = (90 * height) / (2 * Math.tan(radians(16)) * span * zoom);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      camera.projectionMatrix.elements[8] = narrow ? 0.04 : compact ? -.458 : -.393;
      camera.projectionMatrix.elements[9] =
        (narrow ? (view === 'overview' ? 0.24 : 0.427) : compact ? -.025 : -.035) - look * 3.5;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      camera.updateMatrixWorld();
      vehicle.updateMatrixWorld();
      // A bounded illustrative pass keeps the canyon survey in view.
      uniforms.travel.value = Math.sin(elapsed / 75) * 2.8;
      if (view === 'overview')
        for (let i = 0; i < markers.length; i++) {
          projected.copy(points[i]).applyMatrix4(vehicle.matrixWorld).project(camera);
          const x = ((projected.x + 1) * width) / 2,
            y = ((1 - projected.y) * height) / 2;
          markers[i].style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
          markers[i].toggleAttribute('data-compact', i === 0 ? x < width * 0.4 + 152 : x > width - 135);
        }
      animating =
        (moving && !nadir) ||
        vehicle.quaternion.angleTo(target) > 0.0004 ||
        origin.distanceTo(targetPoint) > 0.004 ||
        Math.abs(shadow - dark) > 0.001 ||
        Math.abs(nadir - look) > 0.001;
    }
    renderer.render(scene, camera);
    if (cut) {
      initialized = true;
      earthShown = earth;
      ready(earth ? 'earth' : 'mars');
    }
    if (animating) invalidate();
  }

  function resize() {
    width = host.clientWidth;
    height = host.clientHeight;
    const pixelRatio = Math.min(devicePixelRatio, 1.7, Math.sqrt(2700000 / Math.max(1, width * height)));
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    uniforms.size.value.set(width, height);
    uniforms.narrow.value = width <= 800;
    invalidate();
  }
  function down(event: PointerEvent) {
    if (event.button !== 0 || pointer !== null) return;
    pointer = event.pointerId;
    host.setPointerCapture(pointer);
    lastX = event.clientX;
    lastY = event.clientY;
  }
  function move(event: PointerEvent) {
    if (event.pointerId !== pointer) return;
    const dx = event.clientX - lastX,
      dy = event.clientY - lastY;
    if (isLibrary(view)) {
      const radius = uniforms.globe.value.z || width;
      yaw -= dx / radius;
      pitch = THREE.MathUtils.clamp(pitch + dy / radius, -2.15, 1);
    } else if (view === 'Imaging' && mode) {
      location.x = THREE.MathUtils.clamp(location.x - (dx * 6) / height, 277, 294);
      location.y = THREE.MathUtils.clamp(location.y + (dy * 6) / height, -15, -5);
    } else {
      yaw += dx * 0.009;
      pitch = THREE.MathUtils.clamp(pitch + dy * 0.008, -1.4, 1.4);
    }
    lastX = event.clientX;
    lastY = event.clientY;
    invalidate();
  }
  function end(event: PointerEvent) {
    if (event.pointerId === pointer) pointer = null;
  }
  const observer = new ResizeObserver(resize);
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) invalidate();
  });
  observer.observe(host);
  viewport.observe(host);
  motion.addEventListener('change', invalidate);
  document.addEventListener('visibilitychange', invalidate);
  host.addEventListener('pointerdown', down);
  host.addEventListener('pointermove', move);
  host.addEventListener('lostpointercapture', end);
  canvas.addEventListener('webglcontextlost', failed);
  canvas.addEventListener('webglcontextrestored', restore);
  function restore() {
    initialized = false;
    invalidate();
  }
  resize();
  return {
    invalidate,
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      viewport.disconnect();
      motion.removeEventListener('change', invalidate);
      document.removeEventListener('visibilitychange', invalidate);
      host.removeEventListener('pointerdown', down);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('lostpointercapture', end);
      canvas.removeEventListener('webglcontextlost', failed);
      canvas.removeEventListener('webglcontextrestored', restore);
      release(scene);
      key.shadow.dispose();
      textures.forEach((map) => map.dispose());
      renderer.dispose();
      canvas.remove();
    },
  };
}
