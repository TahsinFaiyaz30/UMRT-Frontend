'use client';
import { audible } from '@/lib/sound';
import { useRef, useState } from 'react';
import { resolveMediaRef, useContentRecords, type SponsorTierRecord } from '@/lib/content';
import { MediaImage } from '@/components/media/MediaImage';
import { Icon } from '@/components/learning/Icon';
import { EmptyCollection } from '@/components/layout/ExplorationFrame';
import { Stage, type StageStatus } from '@/components/vehicle/Stage';
import styles from './Sponsors.module.css';

function contact(tier: SponsorTierRecord) {
  const subject = encodeURIComponent('Partnership enquiry — ' + tier.name);
  const text = encodeURIComponent(
    'Hello UIU Mars Rover Team,\n\nWe’re interested in the ' +
      tier.name +
      ' option. Could we discuss the team’s current needs, the contribution and how you recognise partners?\n\nThank you,\n',
  );
  return 'mailto:marsrover@uiu.ac.bd?subject=' + subject + '&body=' + text;
}

function Partners() {
  const { records } = useContentRecords('partners');
  if (!records.length) return null;
  return (
    <section className={styles.partners}>
      <h2>Institutions &amp; team</h2>
      <div>
        {records.map((p) => {
          const mark = resolveMediaRef(p.mark);
          const identity = (
            <>
              {mark && <MediaImage asset={mark} sizes="68px" alt="" />}
              <span>
                <small>{p.role}</small>
                {p.name}
              </span>
            </>
          );
          return p.href ? (
            <a key={p.id} href={p.href}>
              {identity}
              <Icon name="open" size={18} />
            </a>
          ) : (
            <div key={p.id}>{identity}</div>
          );
        })}
      </div>
      <p className={styles.credits}>
        The{' '}
        <a href="https://uiumarsrover.org/" target="_blank" rel="noreferrer">
          team’s partner list
        </a>{' '}
        also recognises SOLIDWORKS, Dassault Systèmes, DFRobot and ProtoSpace.
      </p>
    </section>
  );
}

export function Sponsors() {
  const { records, status, reload } = useContentRecords('sponsors');
  const [id, pick] = useState('');
  const [name, change] = useState('');
  const [arm, setArm] = useState(false);
  const [focus, zoom] = useState(false);
  const [reset, recenter] = useState(0);
  const [state, report] = useState<StageStatus>('loading');
  const [image, setImage] = useState<HTMLImageElement>();
  const [dark, setDark] = useState(false);
  const [error, warn] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const sequence = useRef(0);
  const tier = records.find((t) => t.id === id) ?? records[0];
  if (!tier) return <EmptyCollection status={status} reload={reload} />;
  const placements = tier.placements ?? [];
  const zone = arm && placements.includes('arm') ? 1 : placements.includes('chassis') ? 0 : -1;
  const hasPanel = zone >= 0;
  const poster = resolveMediaRef('rover-terrain-climb');
  const on = state === 'live' && hasPanel;
  function inspect(value: boolean) {
    zoom(value);
    recenter((v) => v + 1);
    const frame = preview.current;
    if (frame && frame.getBoundingClientRect().top < 0) frame.scrollIntoView({ block: 'start' });
  }
  async function load(file: File) {
    const ticket = ++sequence.current;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      warn('Choose a PNG, JPG or WebP file up to 5 MB.');
      return;
    }
    const source = URL.createObjectURL(file);
    try {
      const logo = new Image();
      logo.src = source;
      await logo.decode();
      if (ticket === sequence.current) {
        audible()?.play('plate', 'clamp', 0.145, zone === 1 ? -0.31 : 0.21, 0.9, 4150);
        setImage(logo);
        warn('');
        inspect(true);
      }
    } catch {
      if (ticket === sequence.current) warn('This image couldn’t be opened. Try a different file.');
    } finally {
      URL.revokeObjectURL(source);
    }
  }
  return (
    <main className={styles.page}>
      <div className={styles.studio}>
        <div className={styles.viewer} ref={preview} data-state={state} data-focus={on && focus}>
          <div className={styles.meta}>
            <div>
              <span>Aurion</span>
              <small>Gen V &nbsp; / &nbsp; Preview</small>
            </div>
            <span className={styles.zone}>
              <b>{tier.tierCode}</b>{' '}
              {zone === 1 ? 'Manipulator arm' : hasPanel ? 'Chassis panel' : 'Partner credit'}
            </span>
          </div>
          {state === 'failed' && poster && (
            <MediaImage asset={poster} className={styles.poster} sizes="55vw" />
          )}
          <Stage
            input={{
              name: 'AURION',
              studio: true,
              focus: focus && hasPanel,
              zone,
              text: name,
              dark,
              logo: image,
              reset,
            }}
            className={styles.scene}
            onStatus={report}
          />
          <div className={styles.tools}>
            {!hasPanel ? (
              <div className={styles.creditSample}>
                <small>Website preview · Technical partner</small>
                <span>{name.trim() || 'Your organisation'}</span>
                <p>Silver partners receive credit online and in print.</p>
              </div>
            ) : on ? (
              <>
                <div className={styles.camera}>
                  {placements.length > 1 && (
                    <button
                      onClick={() => {
                        setArm(!arm);
                        inspect(true);
                      }}
                    >
                      {arm ? 'Chassis' : 'Arm'}
                    </button>
                  )}
                  <button onClick={() => inspect(!focus)}>
                    <Icon name={focus ? 'expand' : 'zoom'} size={17} />
                    {focus ? 'Full rover' : 'Inspect panel'}
                  </button>
                  <button aria-label="Reset camera" title="Reset camera" onClick={() => inspect(focus)}>
                    <Icon name="reset" size={17} />
                  </button>
                  <button
                    type="button"
                    className={styles.sample}
                    title="Dark panel"
                    aria-label="Dark panel"
                    aria-pressed={dark}
                    onClick={() => setDark((v) => !v)}
                  >
                    <span />
                  </button>
                </div>
                <div className={styles.decal}>
                  <label htmlFor={image ? undefined : 'brand'}>Preview your mark</label>
                  <div>
                    {image ? (
                      <button
                        className={styles.remove}
                        onClick={() => {
                          sequence.current++;
                          setImage(undefined);
                          warn('');
                        }}
                      >
                        Remove logo <Icon name="close" size={15} />
                      </button>
                    ) : (
                      <input
                        type="text"
                        id="brand"
                        placeholder="Company name"
                        value={name}
                        maxLength={26}
                        onChange={(e) => {
                          change(e.target.value);
                          if (!focus) inspect(true);
                        }}
                      />
                    )}
                    <input
                      hidden
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      ref={file}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void load(f);
                        e.target.value = '';
                      }}
                    />
                    <button onClick={() => file.current?.click()}>
                      <Icon name="upload" size={16} />
                      {image ? 'Replace' : 'Add logo'}
                    </button>
                  </div>
                  {error ? (
                    <small role="alert">{error}</small>
                  ) : (
                    <small>PNG, JPG or WebP · 5 MB max · Stays on this device</small>
                  )}
                </div>
              </>
            ) : (
              <p role="status">
                {state === 'loading'
                  ? 'Preparing studio…'
                  : '3D preview unavailable. See placement details below.'}
              </p>
            )}
          </div>
        </div>
        <div className={styles.paper}>
          <p className={styles.kicker}>UMRT &nbsp; / &nbsp; Sponsorships</p>
          <h1>
            Sponsor the rover<span>.</span>
          </h1>
          <p className={styles.intro}>
            Explore funding and hardware options. Preview a logo on the team’s AURION model.
          </p>
          <fieldset className={styles.choices}>
            <legend>Partnership options</legend>
            {records.map((t) => {
              return (
                <button
                  key={t.id}
                  aria-pressed={t === tier}
                  onClick={() => {
                    pick(t.id);
                    setArm(false);
                    inspect(!!t.placements?.length);
                  }}
                >
                  <b>{t.tierCode}</b>
                  <span>
                    {t.name}
                    <small>{t.tagline}</small>
                  </span>
                  <strong>{t.contributionBand}</strong>
                </button>
              );
            })}
          </fieldset>
          <div className={styles.details} aria-live="polite">
            <h2>{tier.name}</h2>
            <p>{tier.description}</p>
            <p className={styles.rate}>
              {tier.contributionBand}
              {tier.id === 'silver' ? ' or hardware' : ''}
            </p>
            <a href={contact(tier)}>
              Discuss this partnership <Icon name="open" size={22} />
            </a>
            <p className={styles.fine}>
              Confirm current rates, availability and placement with marsrover@uiu.ac.bd.{' '}
              {tier.sourceUrl && (
                <a href={tier.sourceUrl} target="_blank" rel="noreferrer">
                  Published terms ↗
                </a>
              )}
            </p>
            <h3>Partnership benefits</h3>
            <ul>
              {tier.benefits.map((benefit) => (
                <li key={benefit}>
                  <Icon name="check" size={17} />
                  {benefit}
                </li>
              ))}
            </ul>
            <details key={tier.id}>
              <summary>
                Placement &amp; deliverables <Icon name="plus" size={18} />
              </summary>
              {tier.slotAvailability && <p>{tier.slotAvailability}</p>}
              <dl>
                {tier.deliverables.map((d) => (
                  <div key={d.label}>
                    <dt>{d.label}</dt>
                    <dd>{d.value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </div>
        </div>
      </div>
      <Partners />
    </main>
  );
}
