'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { resolveMediaRef, resolveMediaRefs, useContentRecords, type ProjectRecord } from '@/lib/content';
import { MediaImage } from '@/components/media/MediaImage';
import { Icon } from '@/components/learning/Icon';
import { Stage, type StageStatus } from '@/components/vehicle/Stage';
import { EmptyCollection } from '@/components/layout/ExplorationFrame';
import styles from './Projects.module.css';

const two = (i: number) => String(i).padStart(2, '0');

const features = {
  chassis: [
    'Chassis',
    'The central frame carries the electronics and the arm. Trace the load from the base of the arm to the wheel supports.',
  ],
  mobility: [
    'Suspension',
    'A short beam links two wheels. As one rises over a rock, its partner can stay in contact with the ground.',
  ],
  manipulator: [
    'Gripper',
    'Follow the two jaws back to the wrist. The wrist sets the approach angle before the jaws close around an object.',
  ],
  science: [
    'Sample carousel',
    'The carousel keeps the tests separate. Each chamber can be moved into position for a reading.',
  ],
  avionics: [
    'Vision mast',
    'A pair of cameras sees the terrain from slightly different positions. The rover uses that difference to estimate depth.',
  ],
  aerial: [
    'Rotors',
    'Neighbouring propellers spin in opposite directions. Changing the thrust at each motor lets the aircraft tilt and turn.',
  ],
};

function FieldLog({ record }: { record: ProjectRecord }) {
  const [pic, select] = useState(0);
  const gallery = resolveMediaRefs(record.gallery);
  const photo = gallery[pic];
  return (
    <section id="engineering" className={styles.notes}>
      <div className={styles.info}>
        <div>
          <p className={styles.label}>
            {record.status} <i /> {record.year}
          </p>
          <h2>{record.name}</h2>
          <strong>{record.tagline}</strong>
          <p>{record.summary}</p>
        </div>
        <dl>
          {record.specs.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {photo && (
        <figure className={styles.photo}>
          <MediaImage key={photo.id} asset={photo} ratio={2.04} sizes="90vw" />
          <figcaption>
            <span>
              UMRT field archive <i /> {two(pic + 1)} of {two(gallery.length || 1)}
            </span>
            {gallery.length > 1 && (
              <div>
                <button
                  aria-label="Previous photograph"
                  onClick={() => select((pic + gallery.length - 1) % gallery.length)}
                >
                  <Icon name="back" />
                </button>
                <button aria-label="Next photograph" onClick={() => select((pic + 1) % gallery.length)}>
                  <Icon name="next" />
                </button>
              </div>
            )}
          </figcaption>
        </figure>
      )}
      <div className={styles.info}>
        <div>
          <h3>Inside the design</h3>
          <p>{record.architectureNotes}</p>
          <p className={styles.caption}>
            {record.category === 'Rover Platform' || record.generation === 'ARM'
              ? 'The 3D view uses the team’s model with illustrative colours and materials.'
              : 'This teaching model illustrates the mechanism. The competition hardware may differ.'}
          </p>
          <ul>
            {record.materials.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
        <ol>
          {record.innovations.map((item, i) => (
            <li key={i}>
              <span>{two(i + 1)}</span>
              {item}
            </li>
          ))}
        </ol>
      </div>
      <div className={styles.links}>
        {(record.generation === 'TELOS' || record.generation === 'TELOS 2') && (
          <a href={record.generation === 'TELOS' ? '#telos-2' : '#telos-gen2'}
            onClick={() => window.scrollTo(0, 0)}>
            Compare with {record.generation === 'TELOS' ? 'TELOS 2' : 'TELOS'} <Icon name="open" />
          </a>
        )}
        {record.submissionRef && (
          <Link href={'/submissions#' + record.submissionRef}>
            View competition review <Icon name="open" />
          </Link>
        )}
        {record.sourceUrl && !record.sourceUrl.includes('youtube.com') && (
          <a href={record.sourceUrl} target="_blank" rel="noreferrer">
            Team specifications <Icon name="open" />
          </a>
        )}
        <Link href="/learning">
          Learning Hub <Icon name="open" />
        </Link>
      </div>
    </section>
  );
}

const previousProjects: Record<string, string> = {
  'maven-telos-heritage': 'maven-gen1',
  'helios-mars-uav': 'maarc',
  'cyclops-6dof-arm': 'aurion-arm',
  'gaia-astrobio-lab': 'aurion-lab',
};

export function Projects() {
  const { records, status, reload } = useContentRecords('projects');
  const [selected, choose] = useState('');
  const [state, report] = useState<StageStatus>('loading');
  const [reset, setReset] = useState(0);
  const [inspecting, inspect] = useState(false);
  const rail = useRef<HTMLElement>(null);
  const idx = Math.max(
    0,
    records.findIndex((r) => r.id === selected),
  );
  const record = records[idx];

  useEffect(() => {
    const hash = () => {
      if (location.hash !== '#engineering') {
        const id = location.hash.slice(1);
        choose(previousProjects[id] ?? id);
        inspect(false);
      }
    };
    hash();
    window.addEventListener('hashchange', hash);
    return () => window.removeEventListener('hashchange', hash);
  }, []);
  useEffect(() => {
    const track = rail.current;
    const active = track?.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    if (track && active) track.scrollLeft = active.offsetLeft - (track.offsetWidth - active.offsetWidth) / 2;
  }, [idx, records.length]);

  if (!record) return <EmptyCollection status={status} reload={reload} />;
  const model = record.generation;
  const hero = resolveMediaRef(record.heroMedia);
  const [part, explanation] = features[record.cameraFocus];
  const focused = state === 'live' && inspecting;
  function move(index: number) {
    const r = records[(index + records.length) % records.length];
    inspect(false);
    choose(r.id);
    window.history.replaceState(window.history.state, '', '#' + r.id);
    setReset((v) => v + 1);
  }
  return (
    <main className={styles.page}>
      <section className={styles.hero} data-state={state} data-detail={focused} aria-label="Project viewer">
        {state === 'failed' && hero && (
          <MediaImage className={styles.placeholder} priority asset={hero} sizes="100vw" />
        )}
        <Stage
          input={{
            name: model,
            studio: false,
            zone: 0,
            text: '',
            focus: inspecting,
            detail: record.cameraFocus,
            reset,
          }}
          className={styles.stage}
          onStatus={report}
        />
        <div className={styles.tint} />
        <h1 className={styles.series}>
          <span>Projects</span>
          <i />
          {two(idx + 1)} &nbsp; / &nbsp; {two(records.length)}
        </h1>
        <div className={styles.name} aria-live="polite">
          <p>
            {focused ? record.generation : record.year}
            <i />
            {focused ? part : record.category}
          </p>
          <h2>{model}</h2>
          {focused && <div>{explanation}</div>}
        </div>
        {state === 'live' && (
          <button className={styles.inspect} aria-pressed={focused} onClick={() => inspect((v) => !v)}>
            <Icon name={focused ? 'expand' : 'zoom'} size={17} />
            {focused ? 'Full view' : 'Inspect ' + part.toLowerCase()}
          </button>
        )}
        <div className={styles.controls}>
          <button aria-label="Previous project" onClick={() => move(idx - 1)}>
            <Icon name="back" size={25} />
          </button>
          <button aria-label="Next project" onClick={() => move(idx + 1)}>
            <Icon name="next" size={25} />
          </button>
        </div>
        <div className={styles.bar}>
          <div>
            <p>
              {record.code.split('//').at(-1)?.trim()} <i /> {record.status}
            </p>
            <a
              href="#engineering"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('engineering')?.scrollIntoView();
              }}
            >
              Engineering details <Icon name="next" size={19} />
            </a>
          </div>
          {state === 'live' ? (
            <button
              className={styles.drag}
              aria-label="Reset view"
              title="Reset view"
              onClick={() => setReset((v) => v + 1)}
            >
              <Icon name="rotate" size={25} />
              <span>
                Drag to rotate
                <small>
                  {record.category === 'Rover Platform' || record.generation === 'ARM'
                    ? 'Team model'
                    : '3D illustration'}
                </small>
              </span>
              <Icon name="reset" size={16} />
            </button>
          ) : (
            <p role="status">{state === 'failed' ? 'Static preview' : 'Preparing 3D view…'}</p>
          )}
        </div>
        <nav ref={rail} className={styles.rail} aria-label="Choose a project">
          {records.map((r, i) => (
            <button key={r.id} aria-pressed={idx === i} onClick={() => move(i)}>
              <small>{two(i + 1)}</small>
              {r.generation}
            </button>
          ))}
        </nav>
      </section>
      <FieldLog key={record.id} record={record} />
      <button
        className={styles.next}
        onClick={() => {
          move(idx + 1);
          window.scrollTo(0, 0);
        }}
      >
        <span>Next project</span>
        {records[(idx + 1) % records.length].generation}
        <Icon name="next" size={42} />
      </button>
    </main>
  );
}
