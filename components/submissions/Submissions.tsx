'use client';
import Link from 'next/link';
import { SoundSwitch } from '../sound/Soundscape';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { resolveMediaRef, useContentRecords, type SubmissionRecord } from '@/lib/content';
import { Icon } from '@/components/learning/Icon';
import { MediaImage } from '@/components/media/MediaImage';
import { EmptyCollection } from '@/components/layout/ExplorationFrame';
import type { mountDesk, Slide as Direction } from './desk';
import styles from './Submissions.module.css';

type Desk = ReturnType<typeof mountDesk>;

function FileStack({
  record,
  desk,
  direction,
  open,
  change,
}: {
  record: SubmissionRecord;
  desk: React.MutableRefObject<Desk | undefined>;
  direction: React.MutableRefObject<Direction>;
  open: () => void;
  change: (direction: Direction) => void;
}) {
  const mount = useRef<HTMLSpanElement>(null);
  const [live, ready] = useState(false);
  const current = useRef(record);
  const gesture = useRef<{ id: number; x: number; y: number; time: number } | null>(null);
  const suppressClick = useRef(false);
  const photo = resolveMediaRef(record.coverMedia);
  useEffect(() => {
    current.current = record;
    desk.current?.select(record, direction.current);
  }, [record, desk, direction]);
  useEffect(() => {
    let closed = false;
    void import('./desk')
      .then(({ mountDesk }) => {
        if (mount.current && !closed) desk.current = mountDesk(mount.current, current.current, ready);
      })
      .catch(() => {
        if (!closed) ready(false);
      });
    return () => {
      closed = true;
      desk.current?.dispose();
      desk.current = undefined;
    };
  }, [desk]);
  function end(e: React.PointerEvent<HTMLButtonElement>) {
    const start = gesture.current;
    if (!start || start.id !== e.pointerId) return;
    gesture.current = null;
    desk.current?.drag(0, 0);
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    const fast = distance / Math.max(1, e.timeStamp - start.time) > 0.45;
    if (distance > 8) suppressClick.current = true;
    if (distance < (fast ? 18 : 38)) return;
    change({ x: dx / distance, y: -dy / distance });
  }
  return (
    <button
      className={styles.stack}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        suppressClick.current = false;
        gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const start = gesture.current;
        if (!start || start.id !== e.pointerId) return;
        const dx = e.clientX - start.x,
          dy = e.clientY - start.y;
        if (Math.hypot(dx, dy) > 8) suppressClick.current = true;
        desk.current?.drag(dx, dy);
      }}
      onPointerUp={end}
      onLostPointerCapture={(e) => {
        if (gesture.current?.id === e.pointerId) {
          gesture.current = null;
          suppressClick.current = true;
          desk.current?.drag(0, 0);
        }
      }}
      onClick={(e) => {
        if (!e.detail || !suppressClick.current) open();
      }}
      aria-label={'Open ' + record.competition + ' ' + record.year + ' review'}
      aria-describedby="archive-gestures"
      data-live={live}
    >
      <span ref={mount} className={styles.book} aria-hidden="true" />
      {!live && (
        <span className={styles.fallback} aria-hidden="true">
          <small>UIU Mars Rover Team</small>
          <b>
            {record.competition} {record.year}
          </b>
          {record.gateLabel}
          {photo && <MediaImage asset={photo} sizes="360px" />}
          <small>
            {record.rover} · {record.status}
          </small>
        </span>
      )}
      <span className={styles.cta}>
        Open review <Icon name="open" size={18} />
      </span>
    </button>
  );
}

function Report({
  item,
  desk,
  finish,
}: {
  item: SubmissionRecord;
  desk: React.MutableRefObject<Desk | undefined>;
  finish: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLElement>(null);
  const release = useRef<ReturnType<Desk['open']> | null>(null);
  const film = resolveMediaRef(item.videoAsset);
  const [failed, unavailable] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const controller = desk.current?.open(dialog, layer.current!, page.current!);
    release.current = controller ?? null;
    if (!controller) dialog.dataset.static = 'true';
    return () => {
      controller?.dispose();
      dialog.close();
    };
  }, [desk]);
  function close() {
    if (leaving) return;
    page.current?.querySelector('video')?.pause();
    if (!release.current) {
      finish();
      return;
    }
    setLeaving(true);
    release.current.close(finish);
  }
  return (
    <dialog
      ref={ref}
      className={styles.report}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      data-leaving={leaving}
      aria-labelledby="summary-title"
    >
      <div className={styles.layer} ref={layer} aria-hidden="true" />
      <div className={styles.reportBar}>
        <span>
          {item.competition} &nbsp; / &nbsp; {item.year} &nbsp; / &nbsp; {item.gate}
        </span>
        <SoundSwitch />
        <button onClick={() => window.print()} aria-label="Print summary">
          <Icon name="print" size={17} />
          <span>Print summary</span>
        </button>
        <button data-foley onClick={close} aria-label="Close review">
          <Icon name="close" />
        </button>
      </div>
      <article tabIndex={0} aria-label="Review pages" ref={page}>
        <p className={styles.code}>
          UMRT &nbsp; / &nbsp; {item.rover ?? item.competition} &nbsp; / &nbsp; {item.year}
        </p>
        <h1 id="summary-title">{item.gateLabel}</h1>
        <p className={styles.by}>{item.competitionFull}</p>
        <div className={styles.outcome}>
          <b>{item.scoreSummary}</b>
          <span>{item.status}</span>
        </div>
        <p>{item.abstract}</p>
        <nav className={styles.sources} aria-label="Season resources">
          {item.reviewUrl && (
            <a href={item.reviewUrl} target="_blank" rel="noreferrer">
              Watch {item.rover}’s review <Icon name="open" size={17} />
            </a>
          )}
          {item.source && (
            <a href={item.source.url} target="_blank" rel="noreferrer">
              {item.source.label} <Icon name="open" size={17} />
            </a>
          )}
          {item.projectRef && (
            <Link href={'/projects#' + item.projectRef}>
              Explore {item.rover} in 3D <Icon name="open" size={17} />
            </Link>
          )}
          {item.projectRef === 'telos-gen2' && (
            <Link href="/projects#telos-2">Explore TELOS 2 in 3D <Icon name="open" size={17} /></Link>
          )}
        </nav>
        {item.videoWarning && <p className={styles.notice}>{item.videoWarning}</p>}
        {item.rubricScores.length > 0 && (
          <>
            <h2>How the points add up</h2>
            <ol className={styles.scores}>
              {item.rubricScores.map((s) => (
                <li key={s.subsystem}>
                  <h3>
                    {s.subsystem}
                    <span>
                      {s.score} / {s.maxScore}
                    </span>
                  </h3>
                  <div aria-hidden="true">
                    <i
                      style={{ width: Math.max(0, Math.min(100, (s.score / (s.maxScore || 1)) * 100)) + '%' }}
                    />
                  </div>
                  <p>{s.note}</p>
                </li>
              ))}
            </ol>
          </>
        )}
        {item.complianceSpecs.length > 0 && (
          <>
            <h2>Requirements</h2>
            <table>
              <thead>
                <tr>
                  <th>Measure</th>
                  <th>Actual</th>
                  <th>Limit</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {item.complianceSpecs.map((s) => (
                  <tr key={s.label}>
                    <th scope="row">{s.label}</th>
                    <td>{s.actual}</td>
                    <td>{s.limit}</td>
                    <td>{s.pass ? 'Pass' : 'Review'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <h2>{item.gate === 'Finals' ? 'Season highlights' : 'Inside the design'}</h2>
        {item.dossierSections.map((s) => (
          <section key={s.code}>
            <h3>{s.title}</h3>
            <p>{s.summary}</p>
            <small>{s.metrics}</small>
          </section>
        ))}
        {item.deliverableHighlights.length > 0 && (
          <>
            <h2>Submitted materials</h2>
            <ul>
              {item.deliverableHighlights.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </>
        )}
        {!!film?.sources?.length && (
          <div className={styles.film}>
            <h2>Related team footage</h2>
            {failed ? (
              <p role="alert">The film is currently unavailable.</p>
            ) : (
              <video
                controls
                preload="none"
                playsInline
                poster={resolveMediaRef(item.coverMedia)?.src}
                onError={() => unavailable(true)}
              >
                {film.sources.map((s) => (
                  <source key={s.url} src={s.url} type={s.type} />
                ))}
              </video>
            )}
          </div>
        )}
        <button data-foley className={styles.back} onClick={close}>
          <Icon name="back" size={18} /> Return to archive
        </button>
      </article>
    </dialog>
  );
}

function matches(record: SubmissionRecord, competition: string) {
  return !competition || competition === record.competition;
}

export function Submissions() {
  const { records, status, reload } = useContentRecords('submissions');
  const [selected, choose] = useState('');
  const [filter, narrow] = useState('');
  const [reading, read] = useState(false);
  const desk = useRef<Desk | undefined>(undefined);
  const direction = useRef<Direction>('left');
  const viewer = useRef<HTMLDivElement>(null);
  const list = records.filter((r) => matches(r, filter));
  const active = list.find((r) => r.id === selected) ?? list[0];
  useEffect(() => {
    function hash() {
      narrow('');
      const id = location.hash.slice(1);
      choose(id === 'cdr-2026-arc' ? 'arc-2025' : id === 'pdr-cdr-2023-erc' ? 'sar-2023-urc' : id);
      read(false);
    }
    hash();
    window.addEventListener('hashchange', hash);
    return () => window.removeEventListener('hashchange', hash);
  }, []);
  const competitions = ['', ...new Set(records.map((r) => r.competition))];
  function select(record: SubmissionRecord, move: Direction = 'left') {
    direction.current = move;
    choose(record.id);
    window.history.replaceState(window.history.state, '', '#' + record.id);
    if (viewer.current && viewer.current.getBoundingClientRect().top < 64)
      viewer.current.scrollIntoView({ block: 'start' });
  }
  const index = list.indexOf(active);
  function change(move: Direction) {
    if (list.length < 2 || reading) return;
    const forward =
      typeof move === 'string'
        ? move === 'left'
        : Math.abs(move.x) > Math.abs(move.y)
          ? move.x < 0
          : move.y > 0;
    const step = forward ? 1 : -1;
    select(list[(index + step + list.length) % list.length], move);
  }
  function open() {
    const box = viewer.current?.getBoundingClientRect();
    if (box && (box.bottom <= 100 || box.top >= window.innerHeight - 40))
      viewer.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    read(true);
  }

  useEffect(() => {
    if (reading || !active) return;
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.repeat) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (
        e.target instanceof Element &&
        e.target.closest('nav, header, input, textarea, select, [contenteditable], dialog, [role="menu"]')
      )
        return;
      e.preventDefault();
      change(e.key === 'ArrowLeft' ? 'right' : 'left');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  if (!active) return <EmptyCollection status={status} reload={reload} />;
  return (
    <main className={styles.desk}>
      <div className={styles.mat}>
        <header className={styles.header}>
          <p className={styles.code}>
            <Icon name="library" size={17} /> Competition archive
          </p>
          <h1>Submissions</h1>
        </header>
        <div className={styles.viewer} data-foley ref={viewer}>
          <div className={styles.ruler} aria-hidden="true" />
          <FileStack record={active} desk={desk} direction={direction} open={open} change={change} />
          <span className={styles.assist} id="archive-gestures">
            Drag or swipe left or up for the next review, right or down for the previous one. You can also use
            the left and right arrow keys.
          </span>
          <span className={styles.assist} aria-live="polite" aria-atomic="true">
            {active.competition} {active.year}, {active.rover}, {index + 1} of {list.length}
          </span>
          {list.length > 1 && (
            <>
              <button
                className={styles.previous}
                aria-label="Previous submission"
                onClick={() => change('right')}
              >
                <Icon name="back" />
              </button>
              <button className={styles.next} aria-label="Next submission" onClick={() => change('left')}>
                <Icon name="next" />
              </button>
            </>
          )}
        </div>
        <div className={styles.index}>
          <div className={styles.filters} role="group" aria-label="Filter by competition">
            {competitions.map((tag) => (
              <button
                key={tag}
                aria-pressed={filter === tag}
                onClick={() => {
                  narrow(tag);
                  select(records.find((r) => matches(r, tag))!);
                }}
              >
                {tag || 'All'} <sup>{records.filter((r) => matches(r, tag)).length}</sup>
              </button>
            ))}
          </div>
          <div className={styles.list} data-foley>
            {list.map((item) => {
              return (
                <button
                  key={item.id}
                  aria-pressed={active.id === item.id}
                  onClick={() => {
                    if (item.id === active.id) open();
                    else select(item);
                  }}
                >
                  <b>{item.year}</b>
                  <span>
                    {item.gateLabel}
                    <small>
                      {item.competition} &nbsp; / &nbsp; {item.rover ?? item.gate}
                    </small>
                  </span>
                  <Icon name={active.id === item.id ? 'open' : 'next'} size={19} />
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {reading && <Report item={active} desk={desk} finish={() => read(false)} />}
    </main>
  );
}
