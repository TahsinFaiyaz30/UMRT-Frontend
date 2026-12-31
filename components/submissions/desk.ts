import { audible } from '@/lib/sound';
import { friction } from '@/lib/motionSound';
import * as T from 'three';
import type { SubmissionRecord } from '@/lib/content';
import { pickVariant, resolveMediaRef } from '@/lib/content';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

function stock(w: number, h: number) {
  const sheet = document.createElement('canvas');
  sheet.width = w;
  sheet.height = h;
  const texture = new T.CanvasTexture(sheet);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, ctx: sheet.getContext('2d')! };
}

function loadPhoto(src: string | undefined) {
  if (!src) return Promise.resolve(null);
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  return image
    .decode()
    .then(() => image)
    .catch(() => null);
}

const ink = '#101c24',
  paper = '#f5f3e8',
  red = '#f54c21';
const W = 1000,
  H = 1350;
function cover(
  ctx: CanvasRenderingContext2D,
  item: SubmissionRecord,
  font: string,
  mono: string,
  photo: HTMLImageElement | null,
  logo: HTMLImageElement | null,
) {
  const { competition, year, gateLabel, gate, rover } = item;
  const accent = competition === 'ARC' ? '#208caa' : red;
  const left = 112,
    right = 944;
  function text(value: string, x: number, y: number, size: number, face = font, color = ink, max = 832) {
    ctx.fillStyle = color;
    ctx.font = '700 ' + size + 'px ' + face;
    ctx.fillText(value, x, y, max);
  }
  function fill(x: number, y: number, w: number, h: number, color = ink) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  fill(0, 0, W, H, paper);
  fill(0, 0, 73, H, accent);
  if (logo) ctx.drawImage(logo, 102, 36, 102, 102);
  text('UMRT', 218, 86, 49);
  text('UIU MARS ROVER TEAM', 220, 120, 21, mono);
  ctx.textAlign = 'right';
  text('ENGINEERING ARCHIVE', right, 83, 23, mono);
  text('DHAKA  /  BD', right, 119, 21, mono);
  ctx.textAlign = 'left';
  fill(left, 165, 832, 4);
  text(competition, left - 6, 370, 205, font, ink, 449);
  text(year, 565, 370, 156, font, accent, 375);
  text(gateLabel, left, 454, 58, font, ink, 832);
  const height = 542;
  if (photo) {
    const ratio = Math.max(832 / photo.width, height / photo.height);
    const w = 832 / ratio,
      h = height / ratio;
    ctx.drawImage(photo, (photo.width - w) / 2, (photo.height - h) / 2, w, h, left, 519, 832, height);
  } else {
    fill(left, 519, 832, height, ink);
    text(rover ?? gate, left + 36, 710, 138, font, paper, 754);
    text(item.status.toUpperCase(), left + 39, 795, 34, mono, paper, 752);
    if (item.rubricScores.length) {
      const step = 745 / item.rubricScores.length;
      item.rubricScores.forEach((s, i) => {
        const h = (147 * s.score) / s.maxScore;
        fill(left + 40 + step * i, 1010 - h, step - 12, h, i === 0 ? accent : paper);
      });
    } else text(item.scoreSummary.toUpperCase(), left + 36, 972, 98, font, paper, 760);
  }
  fill(left, 1046, 832, 15, accent);
  text('RECORD', left, 1132, 22, mono);
  text(gate, left, 1201, 58);
  text('ROVER', 416, 1132, 22, mono);
  text(rover ?? 'UMRT', 413, 1195, 43, mono, ink, 492);
  fill(left, 1241, 832, 3);
  text('TEAM REVIEW SUMMARY', left, 1301, 23, mono);
  // A cutaway of the laced tire. It also serves as a registration mark on the cover.
  ctx.save();
  ctx.translate(885, 1157);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  for (const radius of [19, 42, 55]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.stroke();
  }
  for (let i = 0; i < 24; i++) {
    ctx.rotate(Math.PI / 12);
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(41, 7);
    ctx.lineTo(53, 0);
    ctx.stroke();
  }
  ctx.restore();
  ctx.textAlign = 'right';
  text(competition + '  /  ' + year + '  /  ' + gate, right, 1301, 23, mono);
  ctx.textAlign = 'left';
}

// Printed on the reverse side of the hinged cover. The facing sheet is live HTML.
function frontispiece(
  ctx: CanvasRenderingContext2D,
  item: SubmissionRecord,
  font: string,
  mono: string,
  photo: HTMLImageElement | null,
) {
  const accent = item.competition === 'ARC' ? '#1485a7' : red;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  function label(text: string, y: number, size: number, face = font, color = ink) {
    ctx.fillStyle = color;
    ctx.font = '700 ' + size + 'px ' + face;
    ctx.fillText(text, 71, y, 828);
  }
  ctx.fillStyle = accent;
  ctx.fillRect(71, 82, 818, 9);
  label('UIU MARS ROVER TEAM     /     ' + item.competition + ' ' + item.year, 158, 26, mono);
  label(item.rover ?? item.competition, 316, 146);
  ctx.fillStyle = '#142630';
  ctx.fillRect(71, 370, 818, 554);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#c9dedc25';
  ctx.beginPath();
  for (let x = 101; x < 889; x += 48) {
    ctx.moveTo(x, 370);
    ctx.lineTo(x, 924);
  }
  for (let y = 407; y < 924; y += 48) {
    ctx.moveTo(71, y);
    ctx.lineTo(889, y);
  }
  ctx.stroke();
  if (photo) {
    const k = Math.min(790 / photo.width, 538 / photo.height);
    ctx.drawImage(
      photo,
      480 - (photo.width * k) / 2,
      647 - (photo.height * k) / 2,
      photo.width * k,
      photo.height * k,
    );
  } else label(item.gate, 684, 98, font, paper);
  ctx.fillStyle = accent;
  ctx.fillRect(71, 924, 818, 9);
  label('COMPETITION RESULT', 1016, 26, mono);
  label(item.scoreSummary, 1114, 70);
  label(item.status, 1177, 34);
  ctx.fillStyle = ink;
  ctx.fillRect(71, 1232, 818, 2);
  label('UMRT   /   ENGINEERING ARCHIVE                         01', 1287, 22, mono);
  const shade = ctx.createLinearGradient(887, 0, 1000, 0);
  shade.addColorStop(0, '#230b0000');
  shade.addColorStop(1, '#331f0942');
  ctx.fillStyle = shade;
  ctx.fillRect(887, 0, 113, H);
}

export type Slide = 'left' | 'right' | { x: number; y: number };
function vector(direction: Slide) {
  if (typeof direction !== 'string') return direction;
  return { x: direction === 'right' ? 1 : -1, y: 0 };
}
type Selection = { record: SubmissionRecord; direction: Slide };
const smooth = (a: number, b: number, t: number) => T.MathUtils.smoothstep(t, a, b);
const mix = T.MathUtils.lerp;

// Project the actual report onto the top sheet. CSS and Three use different
// origins, so map clip-space to CSS pixels before the perspective divide.
function pageProjector() {
  const viewport = new T.Matrix4(),
    sheet = new T.Matrix4(),
    projection = new T.Matrix4();
  const eye = new T.Vector3(),
    edge = new T.Vector3();
  const left = -0.881,
    top = 1.323,
    right = 0.98,
    z = 0.101;
  return function project(
    camera: T.PerspectiveCamera,
    book: T.Group,
    hinge: T.Group,
    page: HTMLElement,
    w: number,
    h: number,
    scale: number,
  ) {
    viewport.set(w / 2, 0, 0, w / 2, 0, -h / 2, 0, h / 2, 0, 0, 1, 0, 0, 0, 0, 1);
    sheet.makeScale(1 / scale, -1 / scale, 1).setPosition(left, top, z);
    projection
      .copy(viewport)
      .multiply(camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse)
      .multiply(book.matrixWorld)
      .multiply(sheet);
    const m = projection.elements;
    const factor = 1 / m[15];
    for (let i = 0; i < 16; i++) m[i] *= factor;
    m[2] = m[6] = m[8] = m[9] = m[11] = m[14] = 0;
    m[10] = 1;
    page.style.transform = 'matrix3d(' + m.join(',') + ')';
    // The outside edge of the rotating cover casts a moving occlusion
    // boundary on the text. Project it from the camera onto the page plane.
    book.worldToLocal(eye.copy(camera.position));
    edge.set(1.99, 0, -0.007).applyMatrix4(hinge.matrix);
    const occlusion = eye.x + ((edge.x - eye.x) * (eye.z - z)) / Math.max(0.001, eye.z - edge.z);
    const clip = T.MathUtils.clamp((occlusion - left) / (right - left), 0, 1);
    page.style.clipPath = clip > 0 ? 'inset(0 0 0 ' + clip * 100 + '%)' : 'none';
    page.style.visibility = clip >= 0.999 ? 'hidden' : 'visible';
  };
}

export function mountDesk(el: HTMLSpanElement, initial: SubmissionRecord, ready: (on: boolean) => void) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  el.append(canvas);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(25, 1, 0.1, 50);
  const pile = new T.Group();
  scene.add(pile);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const font = getComputedStyle(el).getPropertyValue('--font-display').trim() || 'Arial';
  const mono = getComputedStyle(el).getPropertyValue('--font-body').trim() || 'monospace';
  const materials = new Map<string, T.MeshStandardMaterial>();
  const geometries = new Map<string, T.BufferGeometry>();
  const textures: T.Texture[] = [];
  function finish(color: string, map?: T.Texture) {
    if (map) textures.push(map);
    const id = color + (map?.uuid ?? '');
    if (!materials.has(id))
      materials.set(id, new T.MeshStandardMaterial({ color, map: map ?? null, roughness: 0.84 }));
    return materials.get(id)!;
  }
  function shape(
    parent: T.Object3D,
    g: T.BufferGeometry,
    m: T.MeshStandardMaterial,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function slab(
    parent: T.Object3D,
    m: T.MeshStandardMaterial,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const id = [w, h, d].join('/');
    if (!geometries.has(id))
      geometries.set(id, new RoundedBoxGeometry(w, h, d, 1, Math.min(d * 0.35, 0.012)));
    return shape(parent, geometries.get(id)!, m, x, y, z);
  }
  const edge = stock(64, 128);
  for (let i = 0; i < 128; i++) {
    const value = 210 + Math.round(36 * Math.sin(i * 47));
    edge.ctx.fillStyle = 'rgb(' + value + ',' + (value - 4) + ',' + (value - 15) + ')';
    edge.ctx.fillRect(0, i, 64, 1);
  }
  const leaf = finish('#ffffff', edge.texture);
  const back = finish('#eae6d5'),
    binding = finish('#30393c'),
    white = finish('#ffffff');
  const ring = new T.TorusGeometry(0.093, 0.012, 9, 28);
  const hole = new T.CircleGeometry(0.026, 18);
  const steel = finish('#879399');
  steel.metalness = 0.42;
  steel.roughness = 0.28;
  const face = new T.PlaneGeometry(2, 2.7);
  const inside = stock(W, H);
  const insideFace = new T.Mesh(face, finish('#ffffff', inside.texture));
  insideFace.rotation.y = Math.PI;
  insideFace.position.set(0.996, 0, -0.0066);
  function volume(i: number) {
    const body = new T.Group(),
      hinge = new T.Group();
    pile.add(body);
    body.add(hinge);
    slab(body, binding, 0, 0, 0, 2.015, 2.718, 0.018);
    slab(body, leaf, 0, 0, 0.052, 1.976, 2.682, 0.082);
    slab(body, back, 0.004, 0, 0.095, 1.986, 2.681, 0.008);
    slab(
      body,
      finish(['#ef5733', '#8db9c8', '#f4a640'][i % 3]),
      1.026,
      0.963 - i * 0.32,
      0.067,
      0.142,
      0.278,
      0.023,
    );
    hinge.position.set(-0.996, 0, 0.106);
    slab(hinge, white, 0.996, 0, 0, 2, 2.7, 0.012);
    const outer = shape(hinge, face, finish(['#f0ead8', '#b7c5c8', '#e5d7b0'][i % 3]), 0.996, 0, 0.0064);
    const archive = stock(160, 216);
    const idle = finish('#ffffff', archive.texture);
    const stripe = slab(
      hinge,
      finish(['#b73d1c', '#11637a', '#ca6231'][i % 3]),
      0.074,
      0,
      0.008,
      0.135,
      2.69,
      0.006,
    );
    // Twenty-one rings share one instanced draw, as do the holes.
    const loops = new T.InstancedMesh(ring, steel, 21),
      holes = new T.InstancedMesh(hole, binding, 21);
    const matrix = new T.Matrix4();
    for (let j = 0; j < 21; j++) {
      const y = 1.244 - j * 0.1244;
      loops.setMatrixAt(j, matrix.makeRotationX(Math.PI / 2).setPosition(-1, y, 0.053));
      holes.setMatrixAt(j, matrix.identity().setPosition(0.071, y, 0.007));
    }
    body.add(loops);
    hinge.add(holes);
    return { body, hinge, outer, stripe, loops, holes, idle, archive };
  }
  const stack = Array.from({ length: 7 }, (_, i) => volume(i));
  // Only the exposed print and the next print require full-size cover maps.
  const prints = [stock(W, H), stock(W, H)].map((s) => ({
    ...s,
    material: finish('#ffffff', s.texture),
    token: 0,
  }));
  let front = 0;
  const angleAt = (i: number) => [-0.124, 0.049, 0.168, -0.075, 0.092, 0.221, -0.039][i];
  const heightAt = (i: number) => 0.238 - i * 0.123;
  function rest(i: number) {
    const group = stack[i].body;
    group.position.set(0.014 * i, -0.018 * i, heightAt(i));
    group.rotation.set(0, 0, angleAt(i));
    group.scale.setScalar(1);
  }
  stack.forEach((_, i) => rest(i));
  const shade = new T.Mesh(
    new T.PlaneGeometry(80, 80),
    new T.MeshBasicMaterial({ color: 0x060d16, transparent: true, depthWrite: false, opacity: 0 }),
  );
  shade.position.z = 0.182;
  shade.renderOrder = 1;
  shade.visible = false;
  scene.add(shade);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(16, 16),
    new T.ShadowMaterial({ opacity: 0.6, color: 0x010508 }),
  );
  shadow.receiveShadow = true;
  shadow.position.z = heightAt(stack.length - 1) - 0.015;
  scene.add(shadow);
  const key = new T.DirectionalLight(0xfff7e6, 2.31);
  key.position.set(-3, 4.4, 6.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 3;
  Object.assign(key.shadow.camera, { left: -2.8, right: 2.8, bottom: -2.8, top: 2.8, near: 0.1, far: 16 });
  key.shadow.bias = -0.00022;
  key.shadow.normalBias = 0.0015;
  scene.add(key, new T.AmbientLight(0xe2f3ff, 1.4));

  let disposed = false,
    frame = 0,
    visible = true,
    contextLost = false,
    last = 0;
  let x = 0,
    y = 0,
    tx = 0,
    ty = 0,
    dragX = 0,
    dragY = 0;
  let sw = 0,
    sh = 0,
    w = 0,
    h = 0,
    distance = 9,
    focal = 0,
    scale = 1;
  let current = initial,
    queued: Selection | undefined;
  let slide: (Selection & { progress: number; from: T.Vector3 }) | undefined;
  let reader:
    | {
        dialog: HTMLDialogElement;
        layer: HTMLElement;
        page: HTMLElement;
        progress: number;
        finish?: () => void;
      }
    | undefined;
  const logo = loadPhoto('/media/marks/mark-umrt-256.webp');
  const project = pageProjector();
  const destination = new T.Vector3();
  function invalidate() {
    if (!frame && (visible || reader || slide) && !disposed && !contextLost && !document.hidden)
      frame = requestAnimationFrame(draw);
  }
  function printCover(item: SubmissionRecord, index: number, slot: number) {
    const press = prints[slot],
      token = ++press.token;
    stack[index].outer.material = press.material;
    stack[index].stripe.visible = false;
    const print = (photo: HTMLImageElement | null, badge: HTMLImageElement | null) => {
      cover(press.ctx, item, font, mono, photo, badge);
      press.texture.needsUpdate = true;
      invalidate();
    };
    print(null, null);
    const asset = resolveMediaRef(item.coverMedia);
    void Promise.all([
      loadPhoto(asset ? pickVariant(asset, 960) : undefined),
      logo,
      document.fonts.ready,
    ]).then(([photo, badge]) => {
      if (!disposed && token === press.token) print(photo, badge);
    });
  }
  let bufferW = 0,
    bufferH = 0,
    pixelRatio = 0;
  function resize() {
    if (disposed) return;
    const slot = el.getBoundingClientRect();
    sw = Math.max(1, slot.width);
    sh = Math.max(1, slot.height);
    focal = (sh * 0.5) / Math.tan(T.MathUtils.degToRad(camera.fov * 0.5));
    distance = Math.max(7.92, (6.68 * sh) / sw);
    let cx = sw * 0.5,
      cy = sh * 0.5;
    w = sw;
    h = sh;
    if (reader) {
      w = reader.layer.clientWidth || innerWidth;
      h = reader.layer.clientHeight || innerHeight;
      cx += slot.left;
      cy += slot.top;
      const spread = w >= 770 && w / h >= 1.08 && h >= 500;
      const head = h < 500 ? 50 : 72;
      scale = Math.max(
        1,
        Math.min(
          (w - (spread ? 56 : 13)) / (spread ? 4.13 : 2.16),
          Math.max(h < 500 ? 196 : 133, (h - head - 21) / 2.75),
          365,
        ),
      );
      const targetX = w / 2 + (spread ? 0.99 : -0.023) * scale;
      const pageHeight = Math.min(2.646 * scale, h - head - 16);
      const targetY = h / 2 + head * 0.5 - 7 + (2.646 * scale - pageHeight) * 0.5;
      const depth = Math.min(distance - 1.55, focal / scale);
      destination.set(
        ((targetX - cx) * depth) / focal,
        ((cy - targetY) * depth) / focal,
        -depth - (0.101 * depth * scale) / focal,
      );
      reader.page.style.width = 1.861 * scale + 'px';
      reader.page.style.height = pageHeight + 'px';
      reader.page.style.setProperty('--stock', scale + 'px');
      Object.assign(canvas.style, { top: '0', left: '0' });
    } else if (slide) {
      // Give the lifted book room to clear the other spines on the way down.
      const v = vector(slide.direction);
      const dx = Math.ceil(sw * (0.16 + 0.64 * Math.abs(v.x)));
      const dy = Math.ceil(sh * (0.15 + 0.72 * Math.abs(v.y)));
      cx += dx;
      cy += dy;
      w += 2 * dx;
      h += 2 * dy;
      Object.assign(canvas.style, { top: -dy + 'px', left: -dx + 'px' });
    } else Object.assign(canvas.style, { top: '0', left: '0' });
    const budget = reader ? 2900000 : 2100000;
    const dpr = Math.min(2, devicePixelRatio, Math.sqrt(budget / (w * h)));
    if (w !== bufferW || h !== bufferH || pixelRatio !== dpr) {
      bufferW = w;
      bufferH = h;
      pixelRatio = dpr;
      renderer.setDrawingBufferSize(Math.round(w), Math.round(h), dpr);
    }
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    camera.setViewOffset(sw, sh, sw * 0.5 - cx, sh * 0.5 - cy, w, h);
    invalidate();
  }
  function select(record: SubmissionRecord, direction: Slide = 'left') {
    if (slide || (reader && reader.progress > 0)) {
      queued = { record, direction };
      return;
    }
    if (record.id === current.id) {
      if (record !== current) {
        current = record;
        printCover(record, 0, front);
      }
      return;
    }
    slide = { record, direction, progress: 0, from: stack[0].body.position.clone() };
    printCover(record, 1, 1 - front);
    resize();
  }
  function dequeue() {
    const next = queued;
    queued = undefined;
    if (next) select(next.record, next.direction);
  }
  function file(delta: number) {
    if (!slide) return;
    const previous = slide.progress;
    const p = (slide.progress = motion.matches ? 1 : Math.min(1, slide.progress + delta / 850));
    const { direction, from } = slide;
    const { x: dx, y: dy } = vector(direction);
    // Pull the volume clear, lower it past the other six books, then tuck
    // it into the newly vacated bottom slot. No cover swaps in view.
    const out = smooth(0, 0.435, p),
      drop = smooth(0.395, 0.613, p),
      tuck = smooth(0.55, 1, p);
    const arc = out - tuck;
    const last = stack.length - 1;
    const old = stack[0].body;
    const oldX = old.position.x, oldY = old.position.y;
    old.position.set(
      from.x * (1 - out) + dx * 2.52 * arc + 0.014 * last * tuck,
      from.y * (1 - out) + dy * 3.13 * arc - 0.018 * last * tuck,
      mix(from.z, heightAt(last) + 0.003, drop) + 0.61 * Math.sin(Math.PI * out),
    );
    old.rotation.set(
      -dy * 0.19 * Math.sin(Math.PI * out),
      dx * 0.33 * Math.sin(Math.PI * out),
      mix(angleAt(0), angleAt(last), drop) - (dx || dy) * 0.19 * arc,
    );
    const speed = Math.hypot(old.position.x - oldX, old.position.y - oldY) * 80 / Math.max(1, delta);
    // The book clears the stack during the arc. Only the first lift and
    // the insertion under the pile create sliding friction.
    const strength = Math.min(1, speed);
    if (!motion.matches && p >= 0.07 && previous < 0.07) {
      // The leading edge lifts clear in 200 ms.
      friction(speed, 0.39 + 0.08 * Math.abs(dy), dx * 0.52);
    }
    if (p >= 0.613 && previous < 0.613) {
      const weight = Math.min(1, 0.56 + last * 0.04 + 0.18 * strength);
      audible()?.play('stack', ['coverA', 'coverB', 'pile'], 0.156 * weight, dx * 0.37, 0.97 + 0.069 * strength, 4600);
    }
    if (!motion.matches && p >= 0.628 && previous < 0.628) {
      // Keep a complete friction stroke for the final tuck under the stack.
      audible()?.play('tuck', ['slideA', 'slideB', 'slideC'], 0.082 + 0.056 * strength,
        dx * 0.23, 1.14 + 0.24 * strength, 3700 + 2000 * strength);
    }
    const rise = smooth(0.14, 0.68, p);
    for (let i = 1; i <= last; i++) {
      const body = stack[i].body;
      body.position.set(0.014 * (i - rise), -0.018 * (i - rise), heightAt(i - rise));
      body.rotation.z = mix(angleAt(i), angleAt(i - 1), rise);
    }
    if (p < 1) return;
    current = slide.record;
    front = 1 - front;
    slide = undefined;
    const bottom = stack.shift()!;
    stack.push(bottom);
    bottom.outer.material = bottom.idle;
    // Keep the outgoing print on the actual parked volume while freeing
    // its large texture slot for the next incoming book.
    bottom.archive.ctx.drawImage(prints[1 - front].ctx.canvas, 0, 0, 160, 216);
    bottom.archive.texture.needsUpdate = true;
    stack.forEach((_, i) => rest(i));
    resize();
    dequeue();
    if (reader && !slide) stack[0].hinge.add(insideFace);
  }
  function readPose(delta: number) {
    if (!reader) return;
    const { dialog, page } = reader;
    const before = reader.progress;
    const sign = reader.finish ? -1 : 1;
    const p = (reader.progress = motion.matches
      ? sign === 1
        ? 1
        : 0
      : T.MathUtils.clamp(reader.progress + (sign * delta) / 1170, 0, 1));
    const { body, hinge } = stack[0];
    const opening = smooth(0.035, 0.687, p);
    const travel = smooth(0.255, 1, p);
    const lift = Math.sin(travel * Math.PI);
    const depth = Math.min(distance - 1.55, focal / scale);
    const k = (depth * scale) / focal;
    const straight = smooth(0.15, 0.91, p);
    const dest = body.position.copy(destination).applyMatrix4(camera.matrixWorld);
    const mx = dest.x,
      my = dest.y,
      mz = dest.z;
    body.position.set(
      mx * travel - 0.28 * lift,
      my * travel - 0.037 * lift,
      mix(heightAt(0), mz, travel) + 0.47 * lift,
    );
    body.rotation.set(0, 0, angleAt(0) + x * 0.054);
    body.quaternion.slerp(camera.quaternion, straight);
    body.scale.setScalar(mix(1, k, travel));
    const hingeSpeed = Math.abs(-Math.PI * opening - hinge.rotation.y) * 182 / Math.max(1, delta);
    // The heavy cover turns as one board. Keep the sheet's complete flex
    // and release together. Reversing a closing book cannot fire a second turn.
    const v = Math.min(1, hingeSpeed);
    if (sign > 0 && before < 0.113 && p >= 0.113) {
      audible()?.play('open', ['leafA', 'leafB'], 0.295 + 0.20 * v, -0.19, 0.86 + 0.16 * v, 8400 + 3700 * v);
    }
    if (sign > 0 && p >= 0.642 && before < 0.642 && !motion.matches) {
      audible()?.play('spine', 'pile', 0.075 + v * 0.049, -0.29, 1.09, 3100);
    }
    if (sign < 0 && before > 0.502 && p <= 0.502 && !motion.matches) {
      audible()?.play('fold', 'leafC', 0.103 + 0.064 * v, -0.18, 0.93 + 0.13 * v, 8650);
    }
    if (sign < 0 && p <= 0.061 && before > 0.061) {
      audible()?.play('cover', ['coverA', 'coverB'], 0.263 + 0.084 * v, 0.02, 0.97 + 0.033 * v, 7200);
    }
    hinge.rotation.y = -Math.PI * opening;
    dialog.style.setProperty('--dimmer', String(0.86 * smooth(0, 0.69, p)));
    dialog.style.setProperty('--controls', String(smooth(0.33, 0.83, p)));
    dialog.dataset.open = p === 1 ? 'true' : 'false';
    // Lids behind the reading copy stay in the same place, softly in shade.
    shade.visible = true;
    shade.material.opacity = 0.97 * smooth(0.015, 0.76, p);
    renderer.render(scene, camera);
    project(camera, body, hinge, page, w, h, scale);
    if (reader.finish && p === 0) {
      const done = reader.finish;
      returnBook();
      done();
    } else if (p !== 1 || reader.finish) invalidate();
  }
  function draw(now: number) {
    frame = 0;
    const delta = Math.min(56, now - last);
    last = now;
    const t = motion.matches ? 1 : 1 - Math.exp(-0.012 * delta);
    if (!reader) {
      x += (tx - x) * t;
      y += (ty - y) * t;
    }
    const fit = slide ? Math.sin(Math.PI * slide.progress) : 0;
    camera.position.set(0.12 + x * 1.18, -1.93 + y * 1.06, distance * (1 + 0.19 * fit));
    camera.lookAt(0, -0.052, 0.07);
    camera.updateMatrixWorld();
    if (slide) file(delta);
    if (reader && !slide) {
      readPose(delta);
      return;
    }
    const top = stack[0].body;
    if (!slide) {
      const dragSpeed = Math.hypot(dragX - top.position.x, dragY - top.position.y) * t * 640 / Math.max(1, delta);
      friction(dragSpeed, 0.61, dragX * 1.4);
      top.position.x += (dragX - top.position.x) * t;
      top.position.y += (dragY - top.position.y) * t;
      top.position.z = heightAt(0) + Math.hypot(top.position.x, top.position.y) * 0.54;
      top.rotation.z = angleAt(0) + x * 0.054 - 0.23 * top.position.x;
    }
    renderer.render(scene, camera);
    if (
      slide ||
      Math.abs(tx - x) +
        Math.abs(ty - y) +
        Math.abs(top.position.x - dragX) +
        Math.abs(top.position.y - dragY) >
        0.0008
    )
      invalidate();
  }
  function returnBook() {
    if (!reader) return;
    shade.visible = false;
    stack[0].hinge.rotation.y = 0;
    stack[0].hinge.remove(insideFace);
    stack.forEach((book, i) => {
      book.body.visible = true;
      rest(i);
    });
    observer.unobserve(reader.layer);
    reader = undefined;
    el.append(canvas);
    resize();
    renderer.render(scene, camera);
    dequeue();
  }
  function open(dialog: HTMLDialogElement, layer: HTMLElement, page: HTMLElement) {
    if (contextLost || disposed) return undefined;
    reader = { dialog, layer, page, progress: 0 };
    const session = reader;
    const record = queued?.record ?? slide?.record ?? current;
    if (!slide) stack[0].hinge.add(insideFace);
    const stamp = (photo: HTMLImageElement | null) => {
      frontispiece(inside.ctx, record, font, mono, photo);
      inside.texture.needsUpdate = true;
      invalidate();
    };
    stamp(null);
    if (record.rover && /^[a-z]+$/i.test(record.rover)) {
      void loadPhoto('/models/rovers/posters/' + record.rover.toLowerCase() + '.webp').then((photo) => {
        if (!disposed && reader === session) stamp(photo);
      });
    }
    layer.append(canvas);
    observer.observe(layer);
    resize();
    // Reparent the same WebGL surface and fill its new buffer in the same
    // paint as showModal(), even if the browser delivers a late resize.
    cancelAnimationFrame(frame);
    last = performance.now();
    draw(last);
    return {
      close(done: () => void) {
        if (reader !== session || contextLost || disposed) {
          done();
          return;
        }
        reader.finish = done;
        invalidate();
      },
      dispose() {
        if (reader === session && !disposed) returnBook();
      },
    };
  }
  function move(e: PointerEvent) {
    if (motion.matches || e.pointerType === 'touch' || e.buttons || reader) return;
    const r = el.getBoundingClientRect();
    tx = T.MathUtils.clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    ty = T.MathUtils.clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    invalidate();
  }
  function leave() {
    tx = ty = 0;
    invalidate();
  }
  function lost() {
    contextLost = true;
    ready(false);
    if (reader) {
      const { dialog, finish } = reader;
      dialog.dataset.static = 'true';
      returnBook();
      finish?.();
    }
  }
  function restore() {
    contextLost = false;
    invalidate();
    ready(true);
  }
  const observer = new ResizeObserver(resize);
  const watcher = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    invalidate();
  });
  observer.observe(el);
  watcher.observe(el);
  resize();
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerleave', leave);
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restore);
  document.addEventListener('visibilitychange', invalidate);
  printCover(initial, 0, front);
  ready(true);
  return {
    select,
    open,
    drag(dx: number, dy: number) {
      if (motion.matches || reader) return;
      dragX = T.MathUtils.clamp((dx * 2.8) / sw, -0.55, 0.55);
      dragY = T.MathUtils.clamp((-dy * 3.5) / sh, -0.66, 0.66);
      invalidate();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      watcher.disconnect();
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restore);
      document.removeEventListener('visibilitychange', invalidate);
      for (const book of stack) {
        book.loops.dispose();
        book.holes.dispose();
      }
      for (const resource of [
        ...geometries.values(),
        ...materials.values(),
        ...textures,
        ring,
        hole,
        face,
        key.shadow,
        shadow.geometry,
        shadow.material,
        shade.material,
        shade.geometry,
        renderer,
      ])
        resource.dispose();
      canvas.remove();
    },
  };
}
