import { SoundSwitch } from '../sound/Soundscape';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { resolveMediaRef, type LearningRecord } from '@/lib/content';
import { Icon } from './Icon';
import { headline } from './lessons';
import styles from './Reader.module.css';

function Inline({ text }: { text: string }) {
  return <>{text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}</>;
}

function Code({
  code,
}: {
  code: NonNullable<NonNullable<LearningRecord['articleSections']>[number]['codeBlock']>;
}) {
  const [message, setMessage] = useState('Copy');
  async function copy() {
    try {
      await navigator.clipboard.writeText(code.snippet);
      setMessage('Copied');
    } catch {
      setMessage('Select code to copy');
    }
  }
  return (
    <figure>
      <figcaption>
        {code.caption}
        <button onClick={copy}>
          <Icon name={message === 'Copied' ? 'check' : 'copy'} size={15} />
          {message}
        </button>
      </figcaption>
      <pre tabIndex={0}>
        <code>{code.snippet}</code>
      </pre>
    </figure>
  );
}

function Film({ entry, records }: { entry: LearningRecord; records: LearningRecord[] }) {
  const video = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const [error, setError] = useState(false);
  const [note, setNote] = useState(entry);
  const media = resolveMediaRef(entry.videoAsset);
  const notes = records.filter(
    (item) => item.kind === 'video' && media && resolveMediaRef(item.videoAsset)?.id === media.id,
  );
  const chapters = note.videoChapters ?? [];
  const seek = (value: number) => {
    const player = video.current;
    if (!player) return;
    player.currentTime = value;
    void player.play().catch(() => {});
  };
  return (
    <>
      <h1 id="reader-title">{headline(entry)}</h1>
      {media?.sources?.length && !error ? (
        <video
          ref={video}
          controls
          autoPlay
          playsInline
          poster={resolveMediaRef(entry.coverMedia)?.src}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onError={() => setError(true)}
        >
          {media.sources.map((source) => (
            <source
              key={source.url}
              src={source.url}
              type={source.type}
              media={
                source.height > 720 && media.sources!.some((s) => s.height <= 720)
                  ? '(min-width: 800px)'
                  : undefined
              }
            />
          ))}
        </video>
      ) : (
        <p role="alert">The film is unavailable. You can still read the notes below.</p>
      )}
      {notes.length > 1 && (
        <div className={styles.tabs}>
          {notes.map((item, i) => (
            <button key={item.id} aria-pressed={item === note} onClick={() => setNote(item)}>
              {i === 0 ? 'Film chapters' : 'Study guide · ' + item.domain.split(' & ')[0]}
            </button>
          ))}
        </div>
      )}
      {entry !== note && (
        <>
          <h2>{headline(note)}</h2>
          <p>{note.summary}</p>
        </>
      )}
      <p className={styles.meta}>
        {note.author.name} · {note.author.role}
      </p>
      {chapters.map((chapter, i) => (
        <button
          key={chapter.time}
          className={styles.chapter}
          disabled={error || !media?.sources?.length}
          aria-current={
            time >= chapter.seconds && time < (chapters[i + 1]?.seconds ?? Infinity) ? 'true' : undefined
          }
          onClick={() => seek(chapter.seconds)}
        >
          <b>{chapter.time}</b>
          <span>
            <strong>{chapter.label.split('//').pop()}</strong>
            {chapter.summary}
          </span>
        </button>
      ))}
    </>
  );
}

function Credits() {
  return (
    <>
      <h1 id="reader-title">From orbit to Earth</h1>
      <p>
        How do you send a signal past an obstacle, protect the power supply, or see where it’s safe to go? The
        spacecraft and our rovers face those questions at very different scales.
      </p>
      <h2>Mars orbit</h2>
      <p>
        Explore NASA’s{' '}
        <a
          href="https://science.nasa.gov/3d-resources/mars-reconnaissance-orbiter-mro-a/"
          target="_blank"
          rel="noreferrer"
        >
          Mars Reconnaissance Orbiter
        </a>
        . This illustrated pass over Valles Marineris combines a NOAA Mars map with elevation measurements
        from NASA’s Mars Global Surveyor. The camera, lighting and eclipse are simulated.
      </p>
      <p>
        The radio calculator divides your chosen distance by the speed of light. It measures one-way travel
        time in space and excludes processing time and the wait for an orbiter to pass overhead.
      </p>
      <p>
        The canyon readout averages 8 by 8 elevation samples from{' '}
        <a
          href="https://pds-geosciences.wustl.edu/mgs/urn-nasa-pds-mgs_mola_topography_derived/meg128/megt00n270hb.xml"
          target="_blank"
          rel="noreferrer"
        >
          NASA’s MOLA survey
        </a>
        . Each value represents roughly four kilometres of ground. Zero marks the Martian reference surface,
        called the areoid.
      </p>
      <p>
        <a href="https://science.nasa.gov/mars/mars-relay-network/" target="_blank" rel="noreferrer">
          How the Mars Relay Network works ↗
        </a>
      </p>
      <h2>Earth</h2>
      <p>
        The library connects our engineering work in Dhaka, Bangladesh, with competition fieldwork near
        Hanksville, Utah. The films show UMRT’s own work on Earth.
      </p>
      <p>
        Earth imagery from NASA Blue Marble and NASA Earth Observatory, with night lights from NASA and NOAA.
      </p>
    </>
  );
}

export function Reader({
  entry,
  records,
  close,
}: {
  entry: LearningRecord | 'credits';
  records: LearningRecord[];
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  let body: ReactNode;
  if (entry === 'credits') body = <Credits />;
  else if (entry.kind === 'video') body = <Film entry={entry} records={records} />;
  else
    body = (
      <>
        <h1 id="reader-title">{headline(entry)}</h1>
        <p className={styles.meta}>
          {entry.author.name} · {entry.durationOrReadTime.toLowerCase()}
          {entry.publishedOn && ' · ' + entry.publishedOn}
        </p>
        <p>{entry.summary}</p>
        {entry.articleSections?.map((section) => (
          <section key={section.heading}>
            <h2>
              <Inline text={section.heading.split('//').pop() ?? section.heading} />
            </h2>
            {section.body.split('\n\n').map((para, i) => (
              <p key={i}>
                <Inline text={para} />
              </p>
            ))}
            {section.callout && <aside>{section.callout}</aside>}
            {section.codeBlock && <Code code={section.codeBlock} />}
          </section>
        ))}
        {entry.sourceUrl && (
          <p>
            <a href={entry.sourceUrl} target="_blank" rel="noreferrer">
              Explore the team’s AURION specifications ↗
            </a>
          </p>
        )}
        {!!entry.keyTakeaways.length && (
          <>
            <h2>Key takeaways</h2>
            <ul>
              {entry.keyTakeaways.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </>
        )}
      </>
    );
  return (
    <dialog
      ref={ref}
      className={styles.reader}
      aria-labelledby="reader-title"
      onCancel={close}
      onClick={(event) => {
        if (event.target === ref.current) close();
      }}
    >
      <header>
        {entry === 'credits' ? 'About this scene' : entry.domain}
        <SoundSwitch />
        <button aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
      </header>
      <div className={styles.body}>{body}</div>
    </dialog>
  );
}
