'use client';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import Image from 'next/image';
import { base, catalogue, clamp, distance, outcrops, range, sites, type Traverse } from '@/lib/expedition';
import { bay, dock, dockHeading, entrance, wings } from '@/lib/landerLayout';
import { names, roverSlug, type Rover } from '../vehicle/rover';
import { useExpedition, captureView, freeView } from './Expedition';
import { audible } from '@/lib/sound';
import { SoundSwitch } from '../sound/Soundscape';
import s from './Expedition.module.css';

const facts = [
  'Four wheels and a low chassis. The team’s first University Rover Challenge podium.',
  'A light carbon-fibre frame carries six wheels and a long-reach manipulator.',
  'Six wheels beneath a tall instrument deck. Built for a wide view of the field.',
  'An articulated arm above open-tread wheels. Designed for soil and rock collection.',
  'A raised mast and a wide sliding gripper on a centre-mounted arm.',
  'The team’s first URC rover. The arm and enclosure are reconstructed from field photos.',
];
const generation = ['V', 'IV', 'III', 'II', 'II', 'I'];
function Poster({ name }: { name: Rover }) {
  return (
    <Image
      src={'/models/rovers/posters/' + roverSlug(name) + '.webp'}
      width={540}
      height={338}
      unoptimized
      alt=""
    />
  );
}
function Icon({
  kind,
}: {
  kind: 'drive' | 'arrow' | 'scan' | 'back' | 'book' | 'close' | 'arm' | 'home' | 'camera' | 'help' | 'touchHelp';
}) {
  const paths = {
    touchHelp: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.83c-.7.27-1 1-1 2.17M12 17h.01',
    help: 'M3 5h18v14H3zM6 9h1m3 0h1m3 0h1m3 0h.1M6 12h1m3 0h1m3 0h1m3 0h.1M8 15h8',
    drive: 'M4 15h16l-2-7H6l-2 7zm0 0v4h3v-4m10 0v4h3v-4M9 8V5h6v3M8 12h1m6 0h1',
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    back: 'M20 12H4m6-6-6 6 6 6',
    scan: 'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    book: 'M4 4h6l2 2 2-2h6v15h-6l-2 1-2-1H4zM12 6v14',
    close: 'M5 5l14 14M19 5 5 19',
    arm: 'M3 20h13M6 19v-3h6v3M9 16 5 7l3-3 8 6m-4 5-2-5 4 2m6-4-4 2-1 5 4 2',
    home: 'M3 15L12 4l9 11M6 12v8h12v-8M10 20v-5h4v5',
    camera: 'M3 7h5l1-2h6l1 2h5v12H3zM8 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  };
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[kind]} />
    </svg>
  );
}

function Selector() {
  const { game, vehicle, first, choose, confirm, cancel, name, loaded } = useExpedition();
  const index = names.indexOf(name);
  const picker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    picker.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]:not([data-sound])')?.focus({ preventScroll: true });
  }, []);
  return (
    <div
      className={s.selector}
      role="dialog"
      aria-modal="true"
      aria-label="Choose your rover"
      ref={picker}
      data-instrument
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancel();
        if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
          e.preventDefault();
          const next = (index + (e.key === 'ArrowRight' ? 1 : names.length - 1)) % names.length;
          choose(names[next]);
          picker.current
            ?.querySelectorAll<HTMLButtonElement>('[aria-pressed]:not([data-sound])')
            [next]?.focus({ preventScroll: true });
        }
      }}
    >
      <header>
        <div>
          <span className={s.dot} />
          UMRT <i /> {game ? 'LANDER BAY' : 'SURFACE ARRIVAL'}
          <SoundSwitch />
        </div>
        {!first ? (
          <button onClick={cancel}>
            <Icon kind="close" />
            Cancel
          </button>
        ) : (
          <small>18.44° N &nbsp; 77.45° E</small>
        )}
      </header>
      <section className={s.intro} key={name}>
        <div className={s.eyebrow}>
          GEN {generation[index]} &nbsp; / &nbsp; {[2026, 2025, 2024, 2023, 2023, 2022][index]} <i />{' '}
          {index ? '6' : '4'} WHEELS
        </div>
        <h1>{name}</h1>
        <p>{facts[index]}</p>
      </section>
      <div className={s.preview} data-rover-frame="picker">
        {loaded !== name && (
          <div className={s.poster}>
            <Poster name={name} />
            <small>Preparing 3D view</small>
          </div>
        )}
      </div>
      <footer>
        <div className={s.legend}>
          <h2>Choose your rover</h2>
          <i />
          <span>
            0{index + 1} / 0{names.length}
          </span>
        </div>
        <div className={s.selection}>
          <div className={s.rail}>
            {names.map((n) => (
              <button aria-pressed={n === name} key={n} onClick={() => choose(n)}>
                <Poster name={n} />
                <b>{n}</b>
              </button>
            ))}
          </div>
          <div className={s.actions}>
            <button className={s.primary} onClick={confirm}>
              {game ? (name === vehicle ? 'Resume drive' : 'Switch rover') : 'Continue'} <Icon kind="arrow" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
function Radar({ run }: { run: Traverse }) {
  function mark(p: { x: number; z: number }) {
    const dx = p.x - run.x,
      dz = p.z - run.z,
      angle = Math.atan2(dz, dx) - run.heading,
      d = Math.min(43, Math.hypot(dx, dz) * 4.6);
    return { left: 50 + Math.sin(angle) * d + '%', top: 50 - Math.cos(angle) * d + '%' };
  }
  return (
    <div className={s.radar} aria-hidden>
      <i />
      <svg className={s.scope} viewBox="-50 -50 100 100" fill="none">
        <g
          transform={
            'rotate(' +
            (-90 - (run.heading * 180) / Math.PI) +
            ') translate(' +
            -run.x * 4.6 +
            ' ' +
            -run.z * 4.6 +
            ')'
          }
        >
          <circle cx="0" cy="0" r={range * 4.6} stroke="#ffa76e" strokeWidth=".85" strokeDasharray="2 2" />
          {wings.map((w, i) => (
            <circle key={'array' + i} cx={w.x * 4.6} cy={w.z * 4.6} r={w.r * 4.6}
              fill="#9fb3d325" stroke="#e7e0ce96" strokeWidth=".55" />
          ))}
          <g transform={`translate(${base.x * 4.6} ${base.z * 4.6}) rotate(${dockHeading * 180 / Math.PI}) scale(4.6)`}>
            <circle r="2.12" fill="#cbbaa840" stroke="#fff9" strokeWidth=".12" />
            <path d={`M${bay.toe} ${-bay.halfWidth} H${bay.back} V${bay.halfWidth} H${bay.toe}`}
              stroke="#deff80" fill="#deff8020" strokeWidth=".16" />
          </g>
          {outcrops.map((o, i) => (
            <circle
              key={i}
              cx={o.x * 4.6}
              cy={o.z * 4.6}
              r={o.r * 4.6}
              fill="#f2d5b835"
              stroke="#f2d5b88f"
              strokeWidth=".54"
            />
          ))}
        </g>
        <path d="M-44 0h5M39 0h5M0 -44v5M0 39v5" stroke="#fffb" strokeWidth=".8" />
        <path
          transform={'rotate(' + (run.bearing * 180) / Math.PI + ')'}
          d="M-3 -43L0 -47L3 -43"
          fill="#dfff75"
        />
      </svg>
      <b style={mark(run.home ? base : run.linedUp ? dock : entrance)}>
        <Icon kind="home" />
      </b>
      {sites.map((site, i) =>
        run.discovered.has(i) && !run.found.has(i) ? <span key={i} style={mark(site)} /> : null,
      )}
      {run.scan > 0 && <em />}
      <strong>
        <svg width="14" height="16" viewBox="0 0 14 16">
          <path fill="currentColor" d="M7 1 13 15 7 12 1 15Z" />
        </svg>
      </strong>
    </div>
  );
}
const shortcuts = [
  ['WASD', 'Drive', 'Drag the stick'],
  ['M', 'Toggle sound', 'Tap the speaker'],
  ['Space', 'Brake', 'Release the stick to slow'],
  ['E', 'Scan or collect', 'Tap Scan or Collect'],
  ['R / F', 'Raise or lower arm', 'Hold the arm arrows'],
  ['C', 'Change camera', 'Tap the camera'],
  ['B', 'Lander or switch rover', 'Tap the lander button'],
  ['J', 'Field journal', 'Tap the sample count'],
  ['X', 'Exit drive', 'Tap ×'],
];

function ControlGuide({ touch, close }: { touch: boolean; close: () => void }) {
  return (
    <div className={s.shade} data-instrument data-lenis-prevent>
      <section className={s.journal} role="dialog" aria-label="Driving controls" aria-modal="true">
        <button onClick={close} autoFocus><Icon kind="back" />Resume</button>
        <small>ROVER / FIELD GUIDE</small>
        <h2>Controls</h2>
        <p>{touch
          ? 'Swipe the landscape to look around. Drive with your other thumb.'
          : 'Move the mouse to look around. Right-click to show or hide the cursor. Scroll to zoom. If mouse capture is unavailable, drag to look.'}</p>
        <dl className={s.bindings}>
          {shortcuts.map(([key, action, gesture]) => (
            <div key={key}><dt>{action}</dt><dd>{touch ? gesture : <kbd>{key}</kbd>}</dd></div>
          ))}
        </dl>
        <p>Scan within 7 m. Approach within 2.6 m to collect. Park on the lander platform to switch rovers.</p>
      </section>
    </div>
  );
}

function Journal({ run, close }: { run: Traverse; close: () => void }) {
  return (
    <div className={s.shade} data-instrument data-lenis-prevent>
      <section className={s.journal} role="dialog" aria-label="Field journal" aria-modal="true">
        <button onClick={close} autoFocus>
          <Icon kind="back" />
          Resume
        </button>
        <small>JEZERO / TRAINING SIMULATION</small>
        <h2>
          {run.complete ? 'Survey complete' : 'Field journal'}{' '}
          <em>
            {run.found.size} / {sites.length}
          </em>
        </h2>
        <p>
          Follow the bearing, scan for rock signals and get within 2.6 m. Choose Collect to line up the rover
          and operate the sampler. Drive up the lander ramp and park on the platform to switch rovers.
        </p>
        <p>
          Drive with WASD or the stick. Swipe or move the mouse to look around. Scroll to zoom. Right-click to
          show the cursor and use the buttons. Right-click again to return to mouse look. Alt also releases
          the cursor. Drag to look if mouse capture is unavailable. Space brakes. E scans or collects. R and F
          move the arm. C cycles views. B locates the lander or switches rovers. J opens this journal and X
          exits the drive.
        </p>
        <div className={s.entries}>
          {sites.map((site, i) => (
            <article key={i}>
              <small>
                0{i + 1} &nbsp; {site.tier}
              </small>
              <h3>{run.found.has(i) || run.discovered.has(i) ? site.name : 'Unidentified signal'}</h3>
              {run.found.has(i) ? (
                <>
                  <p>
                    {site.site} · Sol {site.sol} · {site.rock}
                  </p>
                  <p>{site.note}</p>
                </>
              ) : (
                <p>{run.discovered.has(i) ? 'Signal located' : 'Scan within 7 m'}</p>
              )}
            </article>
          ))}
        </div>
        <p>
          Based on{' '}
          <a href={catalogue} target="_blank" rel="noreferrer">
            NASA’s Perseverance sample catalog ↗
          </a>
          . This is a compressed practice map. Positions, rarity, and sampling tools are part of the game.
        </p>
        <p>
          Some wheel and suspension sounds use filtered excerpts from{' '}
          <a href="https://science.nasa.gov/resource/sounds-of-perseverance-mars-rover-driving-sol-16-16-minutes/" target="_blank" rel="noreferrer">
            Perseverance’s Sol 16 drive ↗
          </a>{' '}
          courtesy of NASA/JPL-Caltech.
        </p>
      </section>
    </div>
  );
}

function Stick({ run }: { run: Traverse }) {
  const knob = useRef<HTMLElement>(null);
  const active = useRef<number | null>(null);
  function move(e: PointerEvent<HTMLDivElement>) {
    if (active.current !== e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const rect = e.currentTarget.getBoundingClientRect(),
      r = rect.width * 0.33;
    const x = (e.clientX - rect.left - rect.width / 2) / r,
      y = (e.clientY - rect.top - rect.height / 2) / r;
    const len = Math.max(1, Math.hypot(x, y));
    run.turn = Math.abs(x / len) < 0.09 ? 0 : clamp(x / len);
    run.throttle = Math.abs(y / len) < 0.09 ? 0 : clamp(-y / len);
    if (knob.current)
      knob.current.style.transform = 'translate(' + run.turn * r + 'px,' + -run.throttle * r + 'px)';
  }
  return (
    <div
      data-instrument
      className={s.stick}
      aria-label="Drive joystick"
      onPointerDown={(e) => {
        if (e.button !== 0 || active.current !== null) return;
        active.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={move}
      onLostPointerCapture={(e) => {
        if (active.current !== e.pointerId) return;
        active.current = null;
        if (knob.current) knob.current.style.transform = '';
        run.throttle = run.turn = 0;
      }}
    >
      <i ref={knob} />
    </div>
  );
}

function LookSurface({ run }: { run: Traverse }) {
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  const [mode, setMode] = useState<'look' | 'cursor' | 'drag'>('cursor');
  useEffect(() => {
    const host = document.querySelector<HTMLElement>('.mission-experience');
    if (!host) return;
    const sync = () => {
      gesture.current = null;
      setMode(
        document.pointerLockElement === host
          ? 'look'
          : typeof host.requestPointerLock === 'function'
            ? 'cursor'
            : 'drag',
      );
    };
    const denied = () => setMode('drag');
    const mouse = (e: MouseEvent) => {
      if (document.pointerLockElement === host) run.look(e.movementX * 0.0042, e.movementY * 0.0038);
    };
    const release = () => {
      gesture.current = null;
      freeView();
    };
    // Locked clicks are retargeted to the experience root. Handle the press
    // there, and suppress the native menu separately on either press or release.
    const toggle = (event: MouseEvent) => {
      if (event.button !== 2) return;
      event.preventDefault();
      if (document.pointerLockElement === host) release();
      else captureView();
    };
    const suppressMenu = (event: MouseEvent) => {
      if (event.button === 2) event.preventDefault();
    };
    sync();
    host.addEventListener('mousedown', toggle, true);
    host.addEventListener('contextmenu', suppressMenu, true);
    document.addEventListener('pointerlockchange', sync);
    document.addEventListener('pointerlockerror', denied);
    document.addEventListener('mousemove', mouse);
    window.addEventListener('blur', release);
    return () => {
      host.removeEventListener('mousedown', toggle, true);
      host.removeEventListener('contextmenu', suppressMenu, true);
      document.removeEventListener('pointerlockchange', sync);
      document.removeEventListener('pointerlockerror', denied);
      document.removeEventListener('mousemove', mouse);
      window.removeEventListener('blur', release);
      release();
    };
  }, [run]);
  return (
    <>
      <div
        className={s.look}
        aria-hidden
        data-look
        data-lenis-prevent
        onPointerDown={(e) => {
          if (e.button !== 0 || gesture.current || e.altKey || document.pointerLockElement) return;
          gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const move = gesture.current;
          if (!move || move.id !== e.pointerId) return;
          const dx = e.clientX - move.x,
            dy = e.clientY - move.y;
          move.x = e.clientX;
          move.y = e.clientY;
          const sense =
            e.pointerType === 'mouse' ? 0.005 : 3.6 / Math.max(360, Math.min(innerWidth, innerHeight));
          run.look(dx * sense, dy * sense * 0.66);
        }}
        onPointerUp={(e) => {
          if (gesture.current?.id !== e.pointerId) return;
          gesture.current = null;
        }}
        onLostPointerCapture={(e) => {
          if (gesture.current?.id === e.pointerId) gesture.current = null;
        }}
      />
      <div className={s.mouseHint} role="status" data-instrument>
        <svg aria-hidden width="20" height="28" viewBox="0 0 20 28" fill="none">
          <rect x="1.5" y="1.5" width="17" height="25" rx="8.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10 2v10M2 12h16" stroke="currentColor" strokeWidth="1.5" />
          <path d="M11 3a7 7 0 0 1 6 7v1h-6z" fill="var(--lime)" />
        </svg>
        {mode === 'drag' ? (
          <span>Drag to look</span>
        ) : (
          <span>
            <b>Right-click</b> {mode === 'look' ? 'to show cursor' : 'to hide cursor'}
          </span>
        )}
      </div>
    </>
  );
}

function Instruments({ run }: { run: Traverse }) {
  const { exit, open, name, journal, setJournal, touchInput } = useExpedition();
  const [touch, setTouch] = useState(touchInput.current);
  const [guide, setGuide] = useState(false);
  const resumeLook = useRef(false);
  useEffect(() => {
    let current = touchInput.current;
    const apply = (next: boolean) => {
      if (next === current) return;
      current = touchInput.current = next;
      if (next) freeView();
      else run.turn = run.throttle = 0;
      setTouch(next);
    };
    const down = (e: globalThis.PointerEvent) => apply(e.pointerType !== 'mouse');
    const mouse = (e: globalThis.PointerEvent) => {
      if (current && e.pointerType === 'mouse' && (e.movementX || e.movementY)) apply(false);
    };
    const keyboard = () => apply(false);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', mouse, true);
    window.addEventListener('keydown', keyboard, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', mouse, true);
      window.removeEventListener('keydown', keyboard, true);
    };
  }, [run, touchInput]);
  const [, refresh] = useState(0);

  const [finished, setFinished] = useState(false);
  const pause = useCallback(
    (show: boolean, help = false) => {
      run.stop();
      audible()?.play('press', show ? 'switch' : 'release', 0.115, show ? 0.23 : -0.18, 0.96, 6300);
      if (show) {
        resumeLook.current = !!document.pointerLockElement;
        freeView();
      } else if (resumeLook.current) {
        captureView(touchInput.current);
      }
      run.paused = show;
      setGuide(show && help);
      setJournal(show);
    },
    [run, setJournal, touchInput],
  );
  const camera = useCallback(() => {
    run.cycleCamera();
    audible()?.play('shutter', 'switch', 0.18, 0.14 * Math.sin(run.camera), 1.04, 7100);
  }, [run]);
  useEffect(() => {
    let wasMoving = true,
      lastMessage = '',
      returning = run.returning;
    const id = window.setInterval(() => {
      if (!document.hidden && !run.paused) {
        if (
          run.moving ||
          wasMoving ||
          lastMessage !== (run.messageTime > 0 ? run.message : '') ||
          returning !== run.returning
        )
          refresh((n) => n + 1);
        if (returning !== run.returning) audible()?.play('beacon', run.returning ? 'switch' : 'release', 0.13, Math.sin(run.bearing) * 0.61);
        wasMoving = run.moving;
        lastMessage = run.messageTime > 0 ? run.message : '';
        returning = run.returning;
      }
      if (run.complete && !finished) {
        setFinished(true);
        pause(true);
      }
    }, 100);
    const zoom = (e: WheelEvent) => {
      if (run.paused || run.sequence > 0) return;
      if (!document.pointerLockElement && !(e.target instanceof Element && e.target.closest('[data-look]')))
        return;
      e.preventDefault();
      run.zoom = clamp(
        run.zoom * Math.exp(clamp(e.deltaY * (e.deltaMode ? 15 : 1), -180, 180) * 0.001),
        0.65,
        1.55,
      );
    };
    window.addEventListener('wheel', zoom, { passive: false });
    const key = (e: KeyboardEvent) => {
      if (e.type === 'keyup') run.keys.delete(e.code);
      if (e.key === 'Alt' || e.key === 'Tab') {
        freeView();
        return;
      }
      if (e.key === 'Escape' && document.pointerLockElement) {
        freeView();
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === 'KeyH' || e.key === '?') {
        if (e.type === 'keydown' && !e.repeat) pause(!run.paused, true);
        return;
      }
      if (e.key === 'Escape') {
        if (e.type === 'keydown' && !e.repeat) pause(!run.paused);
        return;
      }
      if (run.paused) return;
      if (e.type === 'keydown' && !e.repeat) {
        if (e.code === 'KeyB' && run.target < 0) {
          if (run.home) open();
          else run.returning = !run.returning;
          return;
        }
        if (e.code === 'KeyJ') {
          pause(true);
          return;
        }
        if (e.code === 'KeyX') {
          exit();
          return;
        }
      }
      if (
        ![
          'KeyW',
          'KeyA',
          'KeyS',
          'KeyD',
          'KeyE',
          'KeyC',
          'KeyF',
          'KeyR',
          'Space',
          'ArrowLeft',
          'ArrowUp',
          'ArrowDown',
          'ArrowRight',
          'PageUp',
          'PageDown',
        ].includes(e.code)
      )
        return;
      if (e.code === 'Space' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible'))
        return;
      e.preventDefault();
      if (e.type === 'keyup') {
        run.keys.delete(e.code);
        return;
      }
      run.keys.add(e.code);
      if (e.code === 'KeyE' && !e.repeat) run.collect();
      if (e.code === 'KeyC' && !e.repeat) camera();
    };
    const stop = () => run.stop();
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    return () => {
      clearInterval(id);
      window.removeEventListener('wheel', zoom);
      stop();
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [run, finished, pause, camera, open, exit]);
  const busy = run.target >= 0;
  const target = run.goal;
  const step = run.sequence;
  const near = run.inReach;
  const status = busy
    ? !step
      ? 'Aligning'
      : step < 1.55
        ? 'Lowering arm'
        : step < 2.08
          ? 'Closing jaws'
          : step < 3.36
            ? 'Lifting core'
            : 'Stowing sample'
    : near
      ? 'Collect'
      : 'Scan';
  const keycap = (key: string) => !touch && <kbd aria-hidden="true">{key}</kbd>;
  return (
    <div className={s.hud} data-input={touch ? 'touch' : 'desktop'}>
      {!journal && <LookSurface run={run} />}
      <div className={s.hudTop} inert={journal || undefined} data-instrument>
        <div className={s.commands}>
          <button onClick={exit} aria-label="Exit game" aria-keyshortcuts="X" title="Exit game (X)">
            {touch ? <Icon kind="close" /> : keycap('X')}
            <span>Exit</span>
          </button>
          <button onClick={() => pause(true, true)} aria-label="Controls" aria-keyshortcuts="H" title="Controls (H)">
            {touch ? <Icon kind="touchHelp" /> : keycap('H')}<span>Controls</span>
          </button>
        </div>
        <div className={s.target}>
          <b style={{ transform: 'rotate(' + (run.bearing - Math.PI / 2) + 'rad)' }}>
            <Icon kind="arrow" />
          </b>
          <div>
            <small>{target < 0 ? 'LANDER BEACON' : near ? 'IN REACH' : 'SAMPLE SIGNAL'}</small>
            <strong>
              {target === -1 || run.discovered.has(target) ? run.waypointName : 'Search the delta'}{' '}
              <em>{distance(run, run.waypoint).toFixed(1)} m</em>
            </strong>
          </div>
        </div>
        <div className={s.utilities}>
          <SoundSwitch game={!touch} />
          <button data-foley onClick={() => pause(true)} title="Field journal (J)" aria-keyshortcuts="J" aria-label={'Field journal, ' + run.found.size + ' of 6 samples'}>
            {touch ? <Icon kind="book" /> : keycap('J')}
            {run.found.size} / 6
          </button>
        </div>
      </div>
      <div className={s.leftHud} data-instrument inert={journal || undefined}>
        <Radar run={run} />
        <button
          data-instrument data-foley
          aria-keyshortcuts="B" title="Lander (B)"
          disabled={busy}
          onClick={() => {
            if (run.home) open();
            else run.returning = !run.returning;
          }}
        >
          {touch ? <Icon kind="home" /> : keycap('B')}
          {run.home ? 'Switch rover' : run.returning ? 'Find samples' : 'Lander'}
        </button>
      </div>
      <div className={s.notice} data-instrument role="status">
        {run.messageTime > 0
          ? run.message
          : busy
            ? status
            : run.complete
              ? 'All samples secured'
              : near
                ? 'Sample located · collect now'
                : run.returning
                  ? run.linedUp ? 'Drive up the ramp to switch rovers' : 'Approach the open end of the ramp'
                  : run.home && run.found.size === 0
                    ? 'Drive down the ramp to begin'
                    : 'Find six samples · scan within 7 m'}
      </div>
      <div className={s.controls} inert={journal || undefined}>
        <Stick run={run} />
        <div className={s.speed} data-instrument>
          <small>{name}</small>
          <div className={s.velocity} aria-hidden>
            <i style={{ transform: 'scaleX(' + Math.min(1, Math.abs(run.speed) / 2) + ')' }} />
          </div>
          <b>
            {Math.abs(run.speed).toFixed(1)} <em>m/s</em>
          </b>
        </div>
        <div className={s.tools} data-instrument data-foley>
          <button aria-label="Change camera" aria-keyshortcuts="C" title="Camera (C)" onClick={camera}>
            {keycap('C')}<Icon kind="camera" />
          </button>
          {[1, -1].map((v) => (
            <button
              key={v}
              aria-label={v === 1 ? 'Raise arm' : 'Lower arm'}
              aria-keyshortcuts={v === 1 ? 'R' : 'F'}
              title={v === 1 ? 'Raise arm (R)' : 'Lower arm (F)'}
              disabled={busy}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                run.lift = v;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onLostPointerCapture={() => (run.lift = 0)}
              onClick={(e) => {
                if (e.detail === 0) run.arm = clamp(run.arm + v * 0.12, -0.43, 0.78);
              }}
            >
              {keycap(v === 1 ? 'R' : 'F')}<Icon kind="arm" />
              {v === 1 ? '↑' : '↓'}
            </button>
          ))}
          <button className={s.primary} aria-keyshortcuts="E" title={status + ' (E)'} disabled={busy} onClick={() => run.collect()}>
            {keycap('E')}
            <Icon kind={near ? 'arm' : 'scan'} />
            {status}
          </button>
        </div>
      </div>
      {journal && (guide ? <ControlGuide touch={touch} close={() => pause(false)} /> : <Journal run={run} close={() => pause(false)} />)}
    </div>
  );
}

export function ExpeditionUI({ hidden }: { hidden: boolean }) {
  const { failed, reload, picker, game, loaded, name, flash, exit } = useExpedition();
  if (hidden) return null;
  return (
    <div className={s.instrument} data-immersive={!!game || picker}>
      {picker ? <Selector /> : game && loaded === name ? <Instruments run={game} /> : null}
      {!picker && loaded !== name && !failed && (
        <div className={s.pending}>
          <Poster name={name} />
          <span>Preparing {name}</span>
        </div>
      )}
      {failed && (
        <div className={s.failure}>
          Unable to load {name}
          <button onClick={reload}>Retry</button>
          {game && <button onClick={exit}>Exit drive</button>}
        </div>
      )}
      {flash > 0 && <div className={s.flash} key={flash} />}
    </div>
  );
}
