import { audible } from '@/lib/sound';
import * as T from 'three';
import { articulate } from './articulation';
import type { ProjectCameraFocus } from '@/lib/content';
import { GroundedSkybox } from 'three/examples/jsm/objects/GroundedSkybox.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadRover, release, type Rover } from './rover';
import { badge, buildIllustration, zones } from './hardware';

// The CAD exports share a floor and a forward axis. Coordinates are in metres.
const fleet: Record<
  string,
  { axles: number[]; track: number; height: number; yaw: number; pitch: number; span: number }
> = {
  AURION: { axles: [-0.579, 0.277], track: 0.302, height: 0.545, yaw: 0.77, pitch: 0.17, span: 1.96 },
  AXIOS: { axles: [-0.682, -0.287, 0.108], track: 0.339, height: 0.55, yaw: 0.54, pitch: 0.145, span: 2.05 },
  YGGDRASIL: {
    axles: [-0.497, -0.096, 0.287],
    track: 0.339,
    height: 0.768,
    yaw: 0.939,
    pitch: 0.202,
    span: 2.62,
  },
  TELOS: { axles: [-0.545, -0.19, 0.15], track: 0.335, height: 0.518, yaw: -0.49, pitch: 0.16, span: 1.94 },
  'TELOS 2': {
    axles: [-0.574, -0.228, 0.125],
    track: 0.313,
    height: 0.627,
    yaw: 0.64,
    pitch: 0.21,
    span: 2.32,
  },
  MAVEN: { axles: [-0.414, -0.019, 0.41], track: 0.304, height: 0.536, yaw: 0.72, pitch: 0.25, span: 2.06 },
};

export function modelName(name: string) {
  return name === 'ARM' ? 'AURION' : name;
}

export type StageInput = {
  name: string;
  studio: boolean;
  focus: boolean;
  detail?: ProjectCameraFocus;
  zone: number;
  logo?: HTMLImageElement;
  dark?: boolean;
  text: string;
  reset: number;
};

function contactShadow(studio: boolean, name: string) {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 1024;
  const ctx = surface.getContext('2d')!;
  ctx.translate(512, 512);
  ctx.scale(256, 256);
  function spot(x: number, y: number, w: number, h: number, density: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, 'rgba(7,5,5,' + density + ')');
    gradient.addColorStop(0.5, 'rgba(7,5,5,' + density * 0.51 + ')');
    gradient.addColorStop(1, 'rgba(7,5,5,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  if (studio) {
    ctx.lineWidth = 0.002;
    ctx.strokeStyle = '#88877e88';
    ctx.beginPath();
    ctx.arc(0, 0, 0.852, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 180; i++) {
      ctx.rotate(Math.PI / 90);
      ctx.fillStyle = i % 15 ? '#605f5788' : '#272720';
      ctx.fillRect(0.852, 0, i % 15 ? 0.025 : 0.07, 0.004);
    }
  }
  const rover = fleet[name];
  if (rover) {
    const mid = (rover.axles[0] + rover.axles[rover.axles.length - 1]) / 2;
    spot(mid, 0, 0.833, 0.5, 0.73);
    for (const x of rover.axles)
      for (const z of [-rover.track, rover.track]) {
        spot(x, z, 0.149, 0.114, 0.78);
        spot(x, z, 0.067, 0.095, 0.98);
      }
  } else if (name === 'ICARUS' || name === 'MAARC') {
    spot(0, 0, 0.69, 0.51, 0.58);
    for (const s of [-1, 1]) spot(0, s * 0.149, 0.32, 0.038, 0.96);
  } else {
    spot(0.21, 0, 1.07, 0.68, 0.74);
  }
  const shadow = new T.Mesh(
    new T.PlaneGeometry(4, 4),
    new T.MeshBasicMaterial({ transparent: true, map: new T.CanvasTexture(surface), depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.006;
  return shadow;
}

// The lettering is part of the panorama pass. Aerials and wheels always occlude it.
function makeRange(onLoad: () => void, onError: () => void) {
  const paper = document.createElement('canvas'),
    ctx = paper.getContext('2d')!;
  const print = new T.CanvasTexture(paper);
  print.colorSpace = T.SRGBColorSpace;
  const pixels = new T.Vector2();
  const map = new T.TextureLoader().load('/textures/rover-range.webp', onLoad, undefined, onError);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const range = new GroundedSkybox(map, 1.52, 54, 128);
  range.material.toneMapped = false;
  range.position.y = 1.52;
  range.rotation.y = 2.32;
  range.renderOrder = -100;
  range.material.onBeforeCompile = (program) => {
    program.uniforms.lettering = { value: print };
    program.uniforms.pixels = { value: pixels };
    program.fragmentShader =
      'uniform sampler2D lettering;uniform vec2 pixels;\n' +
      program.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      vec2 st=gl_FragCoord.xy/pixels;
      vec4 ink=texture2D(lettering,st);
      vec3 raw=diffuseColor.rgb;
      float luma=dot(raw,vec3(.24,.62,.14));
      vec3 land=mix(raw,vec3(luma),.83)*vec3(1.07,.48,.28);
      land*=.08+.91*smoothstep(.015,.3,st.y);
      vec2 direction=vMapUv*vec2(640.,320.);
      vec2 cell=floor(direction);
      vec3 hash=fract(cell.xyx*vec3(.1031,.1030,.0973));
      hash+=dot(hash,hash.yxz+33.33);
      hash=fract((hash.xxy+hash.yxx)*hash.zyx);
      vec2 center=(fract(direction)-(.12+.76*hash.xy))/max(fwidth(direction),vec2(.001));
      float stars=pow(hash.z,14.)*exp(-dot(center,center)*1.45);
      float horizon=.66+.019*sin(170.*vMapUv.x)+.014*sin(442.*vMapUv.x)+.004*sin(955.*vMapUv.x);
      float rise=st.y-horizon;
      vec3 air=vec3(.003,.004,.011)+vec3(.132,.044,.024)*exp(-abs(rise)*16.);
      air+=vec3(.65,.81,1.)*stars*smoothstep(0.,.12,rise);
      land=mix(land,air,smoothstep(-.09,.028,rise));
      land+=vec3(.053,.014,.003)*exp(-abs(rise+.012)*48.);
      land*=1.-.46*smoothstep(.25,.68,length(st-.5));
      diffuseColor.rgb=mix(land,ink.rgb,ink.a);
    `,
      );
  };
  function paint(width: number, height: number, name: string, font: string, cssHeight: number) {
    if (width !== paper.width || height !== paper.height) print.dispose();
    pixels.set(width, height);
    paper.width = width;
    paper.height = height;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff8e8';
    ctx.font = '700 100px ' + font;
    const size = Math.min(height * 0.248, (width * 0.9 * 100) / Math.max(1, ctx.measureText(name).width));
    ctx.font = '700 ' + size + 'px ' + font;
    const center = width / height < 1.08 ? 0.264 : 0.234;
    ctx.fillText(name, width / 2, Math.max(height * center + size * .35, 106 * height / cssHeight + size * .78));
    print.needsUpdate = true;
  }
  return { range, paint, map, print };
}

function pose(input: StageInput) {
  const { studio, focus, name, zone } = input;
  if (studio && focus && zones[zone]) {
    const { p, w } = zones[zone];
    return {
      target: new T.Vector3(...p),
      yaw: zone === 0 ? -0.16 : 0.11,
      pitch: zone === 0 ? 0.19 : 0.074,
      span: w * 2.1,
    };
  }
  if (studio) return { target: new T.Vector3(-0.124, 0.506, 0), yaw: 0.65, pitch: 0.269, span: 1.82 };
  if (focus) {
    switch (input.detail) {
      case 'chassis':
        return { target: new T.Vector3(-0.111, 0.348, 0.205), yaw: 0.374, pitch: 0.304, span: 0.711 };
      case 'mobility':
        return { target: new T.Vector3(-0.116, 0.218, 0.316), yaw: -0.13, pitch: 0.165, span: 0.656 };
      case 'manipulator':
        return { target: new T.Vector3(0.31, 0.851, 0.071), yaw: 0.49, pitch: 0.16, span: 0.489 };
      case 'avionics':
        return { target: new T.Vector3(-0.308, 1.403, 0), yaw: 0.997, pitch: 0.22, span: 0.707 };
      case 'science':
        return { target: new T.Vector3(0.1, 1.054, 0.112), yaw: 0.228, pitch: 0.794, span: 0.795 };
      case 'aerial':
        return { target: new T.Vector3(0.303, 0.259, 0.31), yaw: 0.713, pitch: 0.237, span: 0.738 };
    }
  }
  if (name === 'ICARUS') return { target: new T.Vector3(0, 0.38, 0), yaw: -0.23, pitch: 0.57, span: 1.78 };
  if (name === 'MAARC') return { target: new T.Vector3(0, 0.38, 0), yaw: 0.35, pitch: 0.37, span: 1.72 };
  if (name === 'ARM') return { target: new T.Vector3(0.065, 0.831, 0), yaw: 0.24, pitch: 0.201, span: 1.13 };
  if (name === 'LAB') return { target: new T.Vector3(0.21, 0.73, 0), yaw: 0.66, pitch: 0.35, span: 2.55 };
  const { height, yaw, pitch, span } = fleet[name] ?? fleet.AURION;
  return { target: new T.Vector3(0, height, 0), yaw, pitch, span };
}

export function mountStage(
  host: HTMLDivElement,
  initial: StageInput,
  report: (state: 'loading' | 'live' | 'failed') => void,
) {
  const { studio } = initial;
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: studio,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = studio ? 0.86 : 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement;
  host.appendChild(canvas);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.015, 100);
  const sky = studio ? null : makeRange(ready, failed);
  if (sky) scene.add(sky.range);
  const lighting = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer),
    env = pmrem.fromScene(lighting, 0.04);
  lighting.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = studio ? 1.24 : 0.77;
  const sun = new T.DirectionalLight(studio ? 0xfffaf2 : 0xffdbac, studio ? 2.38 : 3.48);
  sun.position.set(...((studio ? [2, 4, 2] : [-1, 1.36, -4]) as [number, number, number]));
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(matchMedia('(pointer:coarse)').matches ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.1, far: 12 });
  sun.shadow.normalBias = 0.0012;
  sun.shadow.bias = -0.00016;
  const fill = new T.DirectionalLight(0xf9faff, studio ? 1.3 : 1.72);
  fill.position.set(3, 2, 4);
  scene.add(sun, fill, new T.HemisphereLight(0xe0efff, 0xb49a78, studio ? 0.52 : 0.69));
  const ground = new T.Mesh(
    new T.PlaneGeometry(24, 24),
    new T.ShadowMaterial({ color: 0x100e0b, opacity: studio ? 0.13 : 0.56, depthWrite: false }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.002;
  ground.receiveShadow = true;
  scene.add(ground);

  let request: AbortController | undefined;
  let vehicle: T.Group | undefined,
    shadow: ReturnType<typeof contactShadow>,
    decal: ReturnType<typeof badge> | undefined;
  let last: StageInput | undefined,
    aim = pose(initial),
    goal = pose(initial);
  let width = 1,
    height = 1,
    frame = 0,
    visible = true,
    disposed = false,
    complete = false,
    shown = false;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const font = getComputedStyle(host).getPropertyValue('--font-display').trim() || 'Arial';
  function update(input: StageInput) {
    const model = modelName(input.name);
    if (!last || model !== modelName(last.name)) {
      request?.abort();
      if (vehicle) release(vehicle);
      if (shadow) release(shadow);
      vehicle = undefined;
      shadow = contactShadow(studio, model);
      scene.add(shadow);
      shown = false;
      function install(group: T.Group) {
        vehicle = group;
        scene.add(group);
        renderer.shadowMap.needsUpdate = true;
        invalidate();
      }
      if (fleet[model]) {
        report('loading');
        request = new AbortController();
        const { signal } = request;
        void loadRover(model as Rover, signal)
          .then((group) => {
            if (disposed || signal.aborted) release(group);
            else {
              articulate(group, model as Rover);
              install(group);
            }
          })
          .catch(() => {
            if (!signal.aborted) failed();
          });
      } else if (model === 'MAARC' || model === 'ICARUS' || model === 'LAB') {
        install(buildIllustration(model));
      } else failed();
    }
    if (sky && (!last || input.name !== last.name || input.focus !== last.focus))
      paintBackdrop(input);
    if (
      studio &&
      (!last ||
        input.zone !== last.zone ||
        input.logo !== last.logo ||
        input.text !== last.text ||
        input.dark !== last.dark)
    ) {
      if (decal) release(decal);
      decal = zones[input.zone] ? badge(input.zone, input.text, input.logo, input.dark) : undefined;
      if (decal) scene.add(decal);
    }
    if (
      !last ||
      input.zone !== last.zone ||
      input.name !== last.name ||
      input.reset !== last.reset ||
      input.focus !== last.focus
    ) {
      goal = pose(input);
      aim.yaw = goal.yaw + Math.atan2(Math.sin(aim.yaw - goal.yaw), Math.cos(aim.yaw - goal.yaw));
    }
    last = input;
    invalidate();
  }
  // Mirrors the side-by-side Projects layout on low landscape screens.
  function sideBySide() {
    return !studio && width >= 520 && height <= 590 && width > height;
  }
  function paintBackdrop(input: StageInput = last ?? initial) {
    const title = input.focus || sideBySide() ? '' : input.name;
    sky?.paint(canvas.width, canvas.height, title, font, height);
  }
  function resize() {
    width = Math.max(host.clientWidth, 1);
    height = Math.max(host.clientHeight, 1);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8, Math.sqrt(3000000 / (width * height))));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    paintBackdrop();
    invalidate();
  }
  function invalidate() {
    if (!frame && visible && vehicle && !disposed && complete && !document.hidden)
      frame = requestAnimationFrame(draw);
  }
  let time = 0;
  function draw(now: number) {
    frame = 0;
    if (!vehicle) return;
    const t = motion.matches || !shown ? 1 : 1 - Math.exp(-Math.min(65, now - time) * 0.012);
    time = now;
    const delta =
      Math.abs(aim.pitch - goal.pitch) +
      Math.abs(aim.yaw - goal.yaw) +
      Math.abs(aim.span - goal.span) +
      aim.target.distanceTo(goal.target);
    const k = delta < 0.0005 ? 1 : t;
    aim.target.lerp(goal.target, k);
    aim.yaw += (goal.yaw - aim.yaw) * k;
    aim.pitch += (goal.pitch - aim.pitch) * k;
    aim.span += (goal.span - aim.span) * k;
    const compact = sideBySide();
    const margin = compact ? 1.22 : !studio && height < 700 ? 1.12 : 1;
    const span = aim.span * Math.max(margin, (studio ? 1.16 : 0.96) / camera.aspect);
    const radius = span / (2 * Math.tan(T.MathUtils.degToRad(camera.fov * 0.5)));
    camera.position.setFromSphericalCoords(radius, Math.PI / 2 - aim.pitch, aim.yaw).add(aim.target);
    camera.lookAt(aim.target);
    camera.setViewOffset(
      width,
      height,
      compact ? -width * (last?.focus ? .208 : .13) : 0,
      studio ? 0 : compact ? -height * .02 : -height * .015,
      width,
      height,
    );
    renderer.render(scene, camera);
    if (!shown) {
      shown = true;
      report('live');
    }
    if (k !== 1) invalidate();
  }
  let pointer: number | undefined,
    x = 0,
    y = 0;
  function down(e: PointerEvent) {
    if (e.button || pointer !== undefined) return;
    pointer = e.pointerId;
    host.setPointerCapture(pointer);
    x = e.clientX;
    y = e.clientY;
  }
  function orbit(dx: number, dy: number) {
    const oldYaw = goal.yaw;
    const center = last?.focus ? pose(last).yaw : null;
    const limit = studio ? 0.61 : 0.87;
    goal.yaw =
      center !== null ? T.MathUtils.clamp(goal.yaw - dx, center - limit, center + limit) : goal.yaw - dx;
    // A small index stop when a deliberate turn crosses a side view.
    if (Math.floor(oldYaw / (Math.PI / 2)) !== Math.floor(goal.yaw / (Math.PI / 2))) {
      audible()?.play('index', 'detent', 0.055 + Math.min(0.04, Math.abs(dx) * 0.33),
        0.31 * Math.sign(dx), 0.97, 5600, 0.32);
    }
    goal.pitch = T.MathUtils.clamp(goal.pitch + dy, 0.022, studio && last?.focus ? 0.5 : 1.13);
    invalidate();
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    orbit((e.clientX - x) * 0.009, (e.clientY - y) * 0.006);
    x = e.clientX;
    y = e.clientY;
  }
  function up() {
    pointer = undefined;
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      orbit(e.key === 'ArrowLeft' ? -0.33 : 0.33, 0);
    }
  }
  function failed() {
    if (!disposed) report('failed');
  }
  function restore() {
    shown = false;
    renderer.shadowMap.needsUpdate = true;
    invalidate();
  }
  const observer = new ResizeObserver(resize),
    viewport = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      invalidate();
    });
  observer.observe(host);
  viewport.observe(host);
  host.addEventListener('pointerdown', down);
  host.addEventListener('pointermove', move);
  host.addEventListener('lostpointercapture', up);
  host.addEventListener('keydown', key);
  document.addEventListener('visibilitychange', invalidate);
  canvas.addEventListener('webglcontextlost', failed);
  canvas.addEventListener('webglcontextrestored', restore);
  update(initial);
  resize();
  function ready() {
    if (!disposed) {
      complete = true;
      invalidate();
    }
  }
  if (sky) {
    void document.fonts.ready.then(() => {
      if (!disposed) resize();
    });
  } else ready();
  return {
    update,
    dispose() {
      disposed = true;
      request?.abort();
      cancelAnimationFrame(frame);
      observer.disconnect();
      viewport.disconnect();
      host.removeEventListener('pointerdown', down);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('lostpointercapture', up);
      host.removeEventListener('keydown', key);
      document.removeEventListener('visibilitychange', invalidate);
      canvas.removeEventListener('webglcontextlost', failed);
      canvas.removeEventListener('webglcontextrestored', restore);
      release(scene);
      sky?.print.dispose();
      env.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
