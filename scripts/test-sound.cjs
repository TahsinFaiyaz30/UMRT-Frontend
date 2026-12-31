const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const THREE = require('three');

function load(file, imports = {}, env = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: name => imports[name] ?? require(name), ...env });
  return exports;
}

const sim = load('lib/expedition.ts', { './landerLayout': load('lib/landerLayout.ts') });

function drive() {
  const calls = [];
  const bus = {};
  for (const key of ['roll', 'play', 'stop']) bus[key] = (...args) => calls.push(args);
  const { roverSound } = load('components/expedition/roverSound.ts', {
    '@/lib/expedition': sim, '@/lib/sound': { audible: () => bus },
  });
  const run = new sim.Traverse();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 2, 3);
  const group = new THREE.Group();
  const rig = {
    spec: { radius: 0.15 },
    wheels: Array.from({ length: 6 }, (_, i) => ({
      steer: new THREE.Group(), spin: new THREE.Group(), center: { z: i % 2 ? 1 : -1 }, onDeck: true, rock: 0,
    })),
    motors: { upper: new THREE.Group(), fore: new THREE.Group(), hand: new THREE.Group(), lid: new THREE.Group(), jawTravel: 0 },
  };
  const tick = roverSound(run);
  function frame(radians = 0, holding = false, dt = 1 / 60) {
    calls.length = 0;
    for (const wheel of rig.wheels) wheel.spin.rotation.z += radians;
    tick(dt, rig, group, camera, 0, holding);
    return Object.fromEntries(calls.map(([name, ...args]) => [name, args]));
  }
  frame();
  return { run, rig, frame };
}

test('motor pitch follows measured wheel RPM and surface contact mixes deck, sand and rocks', () => {
  const { frame, rig } = drive();
  assert.deepEqual(frame(), {});
  const slow = frame(0.038);
  const fast = frame(0.17);
  assert.equal(fast.shaft[0], 'mesh');
  assert.equal(fast.wheel[0], 'sand');
  assert.ok(slow.shaft[1] < fast.shaft[1]);
  assert.equal(fast.wheel[2], 0);
  for (let i = 0; i < 3; i++) rig.wheels[i].onDeck = false;
  const ramp = frame(0.17);
  rig.wheels.forEach(w => { w.onDeck = false; w.rock = 0.05; });
  const soil = frame(0.17);
  assert.ok(soil.wheel[2] > ramp.wheel[2] && ramp.wheel[2] > 0);
  assert.equal(ramp.edge[0], 'deck');
  // The first 280 ms belong to the ramp transition. Even a rock underneath
  // the departing axle should not create a second impulse on that frame.
  const afterLip = Array.from({ length: 36 }, () => frame(0.17));
  assert.ok(afterLip.slice(0, 15).every(v => !v.rock && !v.bump));
  assert.ok(afterLip.slice(15).some(v => v.rock));
  assert.equal(frame(0.17).bump, undefined);
  rig.wheels[0].steer.position.y = 0.025;
  assert.ok(frame(0.17).bump);
  rig.wheels[0].steer.position.y = 0;
  assert.equal(frame(0.17).bump, undefined);
  rig.wheels[3].steer.position.y = 0.031;
  assert.equal(frame(0.17).bump, undefined);
});

test('the same angular velocity produces the same drive pitch and volume on slow and fast devices', () => {
  const low = drive(), high = drive();
  assert.deepEqual(low.frame(0.25, false, 1 / 24).shaft, high.frame(0.1, false, 1 / 60).shaft);
});

test('sample sounds track actual joint motion, grip success, release and fall into the canister', () => {
  const { rig, run, frame } = drive();
  rig.motors.upper.rotation.z += 0.031;
  assert.ok(frame().servo);
  assert.equal(frame().servo, undefined);
  rig.motors.jawTravel = 0.012;
  run.sequence = 2.031;
  const attempt = frame();
  assert.ok(attempt.jaw);
  assert.equal(attempt.servo, undefined);
  assert.equal(attempt.grasp, undefined);
  assert.ok(frame(0, true).grasp);
  assert.equal(frame(0, true).grasp, undefined);
  run.sequence = 3.7;
  assert.ok(frame(0, true).release);
  run.sequence = 4.02;
  assert.equal(frame(0, true).canister, undefined);
  run.sequence = 4.1;
  assert.ok(frame(0, true).canister);
  assert.equal(frame(0, true).canister, undefined);
  run.found.add(1);
  assert.ok(frame().secured);
  run.paused = true;
  assert.deepEqual(frame(0.34), {});
  run.paused = false;
  assert.deepEqual(frame(), {});
});

test('scanner returns when its expanding radius reaches a nearby target exactly once', () => {
  const { run, frame } = drive();
  run.ping();
  assert.ok(frame().emit);
  let returns = 0;
  for (let i = 0; i < 90; i++) {
    run.tick(1 / 30, 1, 0);
    const { echo } = frame();
    if (echo) {
      assert.equal(echo[0], 'receiver');
      assert.equal(echo[3], 1);
      returns++;
    }
  }
  assert.equal(returns, 1);
});

test('the two TELOS vehicles are separate project entries with distinct GLBs and fallback posters', () => {
  const projects = require('../data/content/projects.json').records.filter(r => r.category === 'Rover Platform');
  assert.deepEqual(projects.map(r => r.generation), ['AURION', 'AXIOS', 'YGGDRASIL', 'TELOS', 'TELOS 2', 'MAVEN']);
  assert.equal(new Set(projects.map(r => r.id)).size, 6);
  assert.equal(new Set(projects.map(r => r.heroMedia)).size, 6);
  for (const suffix of ['', '-lite']) {
    const model = name => fs.readFileSync('public/models/rovers/' + name + suffix + '.glb');
    assert.ok(!model('telos').equals(model('telos2')));
  }
});

test('the mixer defaults on, resumes after browser activation and bounds voices through visibility and mute changes', async () => {
  const jobs = new Set(), sources = [];
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, cancelScheduledValues() {},
    linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect: target => target, disconnect() {}, start() { sources.push(this); },
    stop() { this.stopped = true; }, gain: param(), frequency: param(), playbackRate: param(), Q: param(), pan: param(),
    threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
  let count = 0, context;
  class AudioContext {
    constructor() {
      count++;
      context = this;
      this.currentTime = 0;
      this.state = 'suspended';
      this.destination = node();
      for (const type of ['DynamicsCompressor', 'Gain', 'BiquadFilter', 'StereoPanner', 'Oscillator', 'BufferSource']) {
        this['create' + type] = node;
      }
    }
    async decodeAudioData() { return {}; }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    async close() { this.state = 'closed'; }
  }
  const window = { AudioContext, setTimeout(task) { jobs.add(task); return task; } };
  const requested = [];
  const sound = load('lib/sound.ts', { './foley': load('lib/foley.ts') }, { window, AudioContext, AbortController,
    document: { hidden: false }, location: { pathname: '/projects' },
    clearTimeout: id => jobs.delete(id), fetch: async url => {
      requested.push(url);
      return {ok:true, arrayBuffer:async () => new ArrayBuffer(1)};
    } });
  const end = sound.initializeSound();
  assert.equal(sound.soundEnabled(), true);
  assert.equal(sound.soundBlocked(), true);
  assert.equal(sound.audible(), undefined);
  assert.equal(count, 1);
  sound.unlockSound();
  sound.unlockSound();
  assert.equal(sound.soundBlocked(), false);
  assert.deepEqual(requested, ['/sound/panel.mp3']);
  sound.enterSoundScene('/');
  sound.enterSoundScene('/');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requested, ['/sound/panel.mp3', '/sound/flight.mp3', '/sound/surface.mp3']);
  const bus = sound.audible();
  for (let i = 0; i < 100; i++) {
    bus.roll('wheel', 'sand', 0.86, 0.22, 3300);
    bus.play('press', 'pressA', 0.13);
  }
  assert.equal(sources.length, 2);
  assert.equal(sources[0].loop, true);
  assert.ok(sources[0].loopEnd > sources[0].loopStart);
  for (let i = 0; i < 100; i++) bus.play('extra' + i, 'pressB', 0.13);
  assert.ok(sources.length <= 20);
  context.currentTime += 0.6;
  for (const job of [...jobs]) job();
  assert.ok(sources[0].stopped);
  sound.setAudibility(false, false);
  assert.equal(sound.audible(), undefined);
  assert.ok(sources.every(s => s.stopped));
  sound.setAudibility(true, true);
  assert.equal(sound.audible(), undefined);
  sound.setAudibility(true, false);
  assert.equal(sound.audible(), bus);
  sound.toggleSound();
  assert.equal(sound.audible(), undefined);
  sound.toggleSound();
  assert.equal(count, 1);
  end();
  assert.equal(context.state, 'closed');
});


test('flight audio follows pressure and canopy load and the jet cuts out on touchdown', () => {
  const calls = [];
  const bus = {};
  for (const key of ['play','roll','stop']) bus[key] = (...args) => calls.push([key, ...args]);
  const sound = load('lib/motionSound.ts', { './sound': { audible: () => bus } });
  const { sampleEntryFilm } = load('components/navigation/flight/entryTrajectory.ts');
  const frame = (t, prev) => {
    calls.length = 0;
    sound.entrySound(sampleEntryFilm(t), prev);
    return Object.fromEntries(calls.map(([op, name, ...args]) => [name, [op, ...args]]));
  };
  assert.deepEqual(frame(0, 'coast'), {});
  const early = frame(2.01, 'coast'), hot = frame(6.4, 'entry');
  assert.equal(hot.hull[1], 'hull');
  assert.ok(hot.hull[3] > early.hull[3]);
  assert.equal(hot.hull[2], early.hull[2]);
  const opened = frame(11, 'entry');
  assert.equal(opened.tension[1], 'inflate');
  assert.equal(frame(12, 'parachute').tension, undefined);
  assert.equal(frame(12, 'parachute').canopy[1], 'nylon');
  assert.equal(frame(14, 'parachute').separation[1], 'shell');
  const powered = frame(18.3, 'shield');
  assert.equal(powered.canopy[0], 'stop');
  assert.equal(powered.exhaust[1], 'jet');
  calls.length = 0;
  sound.thruster(1, 0.1);
  assert.ok(calls.find(action => action[1] === 'plume')[4] > 0.3);
  calls.length = 0;
  sound.touchdown();
  assert.deepEqual(calls.slice(0, 2).map(a => a.slice(0, 2)), [['stop','exhaust'],['stop','plume']]);
  assert.ok(calls.some(a => a[2] === 'strut'));
});

test('book drag and soil respond independently to speed, material, pressure and bearing', () => {
  const calls = [];
  const sound = load('lib/motionSound.ts', { './sound': { audible: () => ({roll(...args){ calls.push(args); }}) } });
  sound.friction(0, 0.8, 1);
  sound.friction(1, 0, -1);
  assert.equal(calls.length, 0);
  sound.friction(0.15, 0.2, -1);
  sound.friction(0.83, 0.8, 1);
  sound.soilSound(0.8, 0.83, -0.2);
  const [light, heavy, soil] = calls;
  assert.equal(light[1], 'cloth');
  assert.equal(soil[1], 'sift');
  assert.ok(light[2] < heavy[2] && light[3] < heavy[3] && light[4] < heavy[4]);
  assert.ok(light[5] < 0 && heavy[5] > 0);
});

test('every audio region fits its decoded bank, is non-silent and has guard space', () => {
  const ffmpeg = require('ffmpeg-static');
  const { execFileSync } = require('node:child_process');
  const { sounds } = load('lib/foley.ts');
  const buffers = new Map(), ends = new Map();
  for (const [name, [bank, offset, duration]] of Object.entries(sounds)) {
    if (!buffers.has(bank)) {
      const data = execFileSync(ffmpeg, ['-v', 'error', '-i', 'public/sound/' + bank + '.mp3',
        '-ar', '48000', '-ac', '1', '-f', 's16le', '-'], { maxBuffer: 3000000, windowsHide: true });
      buffers.set(bank, new Int16Array(data.buffer, data.byteOffset, data.length / 2));
    }
    const pcm = buffers.get(bank);
    const start = Math.round(offset * 48000), end = start + Math.round(duration * 48000);
    assert.ok(start >= (ends.get(bank) || 0) + 2048, name);
    assert.ok(end < pcm.length && end > start, name);
    assert.ok(pcm.subarray(start, end).some(x => Math.abs(x) > 1000), name);
    ends.set(bank, end);
  }
});
