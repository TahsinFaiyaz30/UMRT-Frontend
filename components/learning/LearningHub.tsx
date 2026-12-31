'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useContentRecords, resolveMediaRef, type LearningRecord } from '@/lib/content';
import { MediaImage } from '@/components/media/MediaImage';
import { headline, isLibrary, lessons, locations, type View } from './lessons';
import type { SceneState } from './missionScene';
import { Icon } from './Icon';
import { Reader } from './Reader';
import styles from './LearningHub.module.css';

const stops = [
  { id: 'overview', label: 'Overview', icon: 'orbit' },
  { id: 'Communications', label: 'Radio link', icon: 'radio' },
  { id: 'Power', label: 'Power', icon: 'power' },
  { id: 'Imaging', label: 'Imaging', icon: 'camera' },
  { id: 'films', label: 'Library', icon: 'library' },
] as const;

function RadioDelay() {
  const [distance, setDistance] = useState(225);
  const seconds = Math.round((distance * 1_000_000) / 299792.458);
  return (
    <div className={styles.delay}>
      <label htmlFor="distance">
        Earth–Mars distance <b>{distance} million km</b>
      </label>
      <input
        id="distance"
        type="range"
        min="55"
        max="400"
        step="5"
        value={distance}
        aria-valuetext={distance + ' million kilometres'}
        onChange={(e) => setDistance(e.currentTarget.valueAsNumber)}
      />
      <output htmlFor="distance">
        One-way delay{' '}
        <b>
          {Math.floor(seconds / 60)} min {seconds % 60} s
        </b>
      </output>
    </div>
  );
}

function mediaKey(record: LearningRecord) {
  return resolveMediaRef(record.videoAsset)?.id ?? record.id;
}

function Library({
  view,
  change,
  records,
  open,
  status,
  reload,
}: {
  view: 'films' | 'articles';
  change: (view: View) => void;
  records: LearningRecord[];
  open: (item: LearningRecord) => void;
  status: string;
  reload: () => void;
}) {
  const videos = records.filter((item) => item.kind === 'video');
  const films = videos.filter(
    (item, i) => videos.findIndex((other) => mediaKey(other) === mediaKey(item)) === i,
  );
  const articles = records.filter((item) => item.kind === 'article');
  const items = view === 'films' ? films : articles;
  return (
    <section className={styles.library}>
      <button className={styles.back} onClick={() => change('overview')}>
        <Icon name="back" size={16} /> Learning Hub
      </button>
      <h1>
        Library<span>.</span>
      </h1>
      <div className={styles.switcher}>
        <button aria-pressed={view === 'films'} onClick={() => change('films')}>
          Field films <small>{films.length}</small>
        </button>
        <button aria-pressed={view === 'articles'} onClick={() => change('articles')}>
          Engineering notes <small>{articles.length}</small>
        </button>
      </div>
      {status === 'loading' && <p role="status">Loading the library…</p>}
      {status === 'error' && (
        <p role="alert">
          Couldn’t load the library. <button onClick={reload}>Try again</button>
        </p>
      )}
      {!items.length && status === 'ready' && <p>No entries available yet.</p>}
      <div className={styles.list} key={view}>
        {items.map((item) => {
          const image = resolveMediaRef(item.coverMedia);
          const film = view === 'films';
          const angles = videos.filter((note) => mediaKey(note) === mediaKey(item));
          return (
            <button key={item.id} onClick={() => open(item)} className={film ? styles.film : styles.article}>
              {film && image ? (
                <span className={styles.thumb}>
                  <MediaImage asset={image} alt="" ratio={1.65} sizes="160px" priority />
                  <span>
                    <Icon name="play" size={15} />
                  </span>
                </span>
              ) : (
                <Icon name="notes" size={22} />
              )}
              <span>
                <strong>{headline(item)}</strong>
                <small>
                  {item.durationOrReadTime} <i>/</i>{' '}
                  {film ? (angles.length > 1 ? 'Film + study guide' : 'Film') : item.author.name}
                </small>
              </span>
              <Icon name="open" size={18} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function LearningHub() {
  const { records, status, reload } = useContentRecords('learning');
  const [view, switchView] = useState<View>('overview');
  const [alternate, setAlternate] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reset, setReset] = useState(0);
  const [reader, setReader] = useState<LearningRecord | 'credits' | null>(null);
  const [loaded, setLoaded] = useState<'mars' | 'earth' | 'failed' | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const markers = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const survey = useRef<HTMLSpanElement>(null);
  const scene = useRef<ReturnType<typeof import('./missionScene').mountMission> | null>(null);
  const input = useRef<SceneState>({ view, paused, reset, reading: false, alternate });
  const library = isLibrary(view);
  const lesson = lessons.find((item) => item.topic === view);
  const article = records.find((item) => item.id === lesson?.article);
  const film = records.find((item) => item.kind === 'video');
  const planet = library ? 'earth' : 'mars';
  const offline = loaded === 'failed';
  const still = view.toLowerCase();
  const lookingDown = view === 'Imaging' && alternate;

  const setView = useCallback((next: View) => {
    // A tap on the navigation at the foot of a long phone lesson should
    // open the next lesson at its heading, even if its height differs.
    if (next !== view && window.scrollY > 0) window.scrollTo(0, 0);
    switchView(next);
    setAlternate(false);
  }, [view]);

  useEffect(() => {
    let active = true;
    import('./missionScene')
      .then(({ mountMission }) => {
        if (!active || !host.current || !markers.current || !pin.current || !survey.current) return;
        scene.current = mountMission(
          host.current,
          input.current,
          Array.from(markers.current.querySelectorAll('button')),
          pin.current,
          survey.current,
          setLoaded,
        );
      })
      .catch(() => {
        if (active) setLoaded('failed');
      });
    return () => {
      active = false;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    Object.assign(input.current, { view, paused, reset, reading: !!reader, alternate });
    scene.current?.invalidate();
  }, [view, paused, reset, reader, alternate]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (reader || (event.target instanceof Element && event.target.closest('header, dialog, input')))
        return;
      if (event.key === 'Escape') setView('overview');
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const index = stops.findIndex((stop) => stop.id === (library ? 'films' : view));
        const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + stops.length) % stops.length;
        setView(stops[next].id);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, library, reader, setView]);

  return (
    <main
      className={styles.hub}
      data-planet={planet}
      data-view={view}
      data-ready={loaded === planet}
      data-offline={offline}
      data-surface={lookingDown}
      style={
        loaded !== planet
          ? ({
              '--still': 'url(/learning/' + still + '.jpg)',
              '--narrow-still': 'url(/learning/mobile-' + still + '.jpg)',
            } as CSSProperties)
          : undefined
      }
    >
      <div className={styles.stage} ref={host} aria-hidden="true" />
      <div className={styles.shade} aria-hidden="true" />
      <div className={styles.reticle} hidden={!lookingDown || loaded !== 'mars'}>
        <Icon name="plus" size={32} />
        <span ref={survey} aria-label="Position and approximate elevation relative to the Martian datum" />
      </div>
      <div className={styles.targets} ref={markers} hidden={view !== 'overview' || loaded !== 'mars'}>
        {lessons.map((item) => (
          <button
            key={item.topic}
            className={styles.target}
            data-point={item.topic}
            aria-label={'Explore ' + item.part}
            onClick={() => setView(item.topic)}
          >
            <b>
              <Icon name="plus" size={16} />
            </b>
            <span>{item.part}</span>
          </button>
        ))}
      </div>
      <div className={styles.pin} ref={pin} hidden={!library || loaded !== 'earth'}>
        {isLibrary(view) && (
          <span>
            <small>{locations[view].type}</small>
            {locations[view].name}
          </span>
        )}
      </div>
      <div className={styles.layout}>
        {isLibrary(view) ? (
          <Library
            view={view}
            change={setView}
            records={records}
            status={status}
            reload={reload}
            open={setReader}
          />
        ) : lesson ? (
          <section className={styles.lesson} key={view} aria-live="polite">
            <button className={styles.back} onClick={() => setView('overview')}>
              <Icon name="back" size={16} /> Learning Hub
            </button>
            <h1>
              {lesson.title}
              <span>.</span>
            </h1>
            <h2>
              In orbit <i>/</i> {lesson.part}
            </h2>
            <p>
              {alternate
                ? lookingDown
                  ? 'Drag across Valles Marineris to compare the elevation of the canyon floor and rim against Mars’s zero level.'
                  : 'Mars now blocks the sunlight. The solar arrays produce no power, so batteries run the spacecraft.'
                : lesson.orbit}
            </p>
            {view === 'Communications' ? (
              <RadioDelay />
            ) : (
              !offline && (
                <div className={styles.experiment}>
                  <button aria-pressed={!alternate} onClick={() => setAlternate(false)}>
                    {view === 'Power' ? 'Sunlight' : 'Orbiter'}
                  </button>
                  <button aria-pressed={alternate} onClick={() => setAlternate(true)}>
                    {view === 'Power' ? 'Eclipse' : 'Look down'}
                  </button>
                </div>
              )
            )}
            <h2>
              On Earth <i>/</i> UMRT
            </h2>
            <p>{lesson.field}</p>
            <div className={styles.actions}>
              {article ? (
                <>
                  <button className={styles.primary} onClick={() => setReader(article)}>
                    Read field note <Icon name="open" size={18} />
                  </button>
                  <small>{article.durationOrReadTime}</small>
                </>
              ) : (
                <button className={styles.primary} onClick={() => setView('articles')}>
                  Open library <Icon name="next" />
                </button>
              )}
            </div>
          </section>
        ) : (
          <section className={styles.intro}>
            <div className={styles.kicker}>
              <svg viewBox="0 0 44 18" width="44" height="18" fill="none" aria-hidden="true">
                <circle cx="8" cy="9" r="6" fill="currentColor" />
                <path d="M16 9H30" stroke="currentColor" strokeDasharray="2 2" />
                <circle cx="36" cy="9" r="4" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              From orbit to Earth
            </div>
            <h1>
              Learning
              <br /> Hub<span>.</span>
            </h1>
            <p>
              Explore NASA’s Mars Reconnaissance Orbiter. See how our rovers tackle similar engineering
              challenges here on Earth.
            </p>
            <div className={styles.actions}>
              <button className={styles.primary} onClick={() => setView('Communications')}>
                Explore systems <Icon name="next" />
              </button>
              {film && (
                <button className={styles.watch} onClick={() => setReader(film)}>
                  <span>
                    <Icon name="play" size={14} />
                  </span>{' '}
                  Watch film <small>{film.durationOrReadTime}</small>
                </button>
              )}
            </div>
          </section>
        )}
        <div className={styles.tools}>
          {!offline && (
            <>
              <span className={styles.hint}>
                <Icon name="rotate" size={22} /> Drag to {lookingDown ? 'survey' : 'rotate'}
              </span>
              <button
                className={styles.round}
                title="Reset view"
                aria-label="Reset view"
                onClick={() => setReset((n) => n + 1)}
              >
                <Icon name="reset" size={16} />
              </button>
              {!library && !lookingDown && (
                <button
                  className={styles.round + ' ' + styles.motion}
                  title={paused ? 'Resume motion' : 'Pause motion'}
                  aria-label={paused ? 'Resume motion' : 'Pause motion'}
                  onClick={() => setPaused((v) => !v)}
                >
                  <Icon name={paused ? 'play' : 'pause'} size={14} />
                </button>
              )}
            </>
          )}
          {offline && <span className={styles.hint}>Still view</span>}
          <button
            className={styles.round}
            title="About this scene"
            aria-label="About this scene"
            onClick={() => setReader('credits')}
          >
            <Icon name="info" size={18} />
          </button>
        </div>
        <nav className={styles.track} aria-label="Learning Hub views">
          {stops.map(({ id, label, icon }) => (
            <button
              key={id}
              aria-current={view === id || (library && id === 'films') ? 'step' : undefined}
              onClick={() => setView(id)}
            >
              <Icon name={icon} size={21} />
              {label}
            </button>
          ))}
        </nav>
      </div>
      {reader && (
        <Reader
          key={reader === 'credits' ? reader : reader.id}
          entry={reader}
          records={records}
          close={() => setReader(null)}
        />
      )}
    </main>
  );
}
