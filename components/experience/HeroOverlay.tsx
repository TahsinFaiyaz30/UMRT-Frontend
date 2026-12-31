'use client';

import { useExpedition } from '../expedition/Expedition';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import './mission.css';
import { phaseAt, phases } from '@/lib/scrollTimeline';

export type SectionId =
  | 'hero_intro'
  | 'zoom_in'
  | 'full_model_reveal'
  | 'part_focus_1'
  | 'part_focus_2_left'
  | 'part_focus_3_right'
  | 'final_recenter'
  | 'free_explore_unlock';

type Chapter = {
  id: SectionId;
  eyebrow: string;
  title: string[];
  body: string;
  stat: string;
  statLabel: string;
};

export const sectionMeta: Chapter[] = [
  {
    id: 'hero_intro',
    eyebrow: 'UIU Mars Rover Team / Dhaka',
    title: ['BUILT FOR', 'WORLDS', 'WITHOUT ROADS'],
    body: 'We’re a student team at United International University. Explore the rovers we build and drive one on Mars.',
    stat: '23.8103° N',
    statLabel: 'EARTH ORIGIN',
  },
  {
    id: 'zoom_in',
    eyebrow: 'Mobility / field engineering',
    title: ['A LAB', 'ON WHEELS.'],
    body: 'Follow the load from the electronics bay to the contact patches. Every wheel needs enough grip to keep the rover moving.',
    stat: '01',
    statLabel: 'INTEGRATED SYSTEM',
  },
  {
    id: 'full_model_reveal',
    eyebrow: 'UMRT / engineering model',
    title: ['ONE ROVER.', 'MANY SYSTEMS.'],
    body: 'A wheel changes the angle of a camera. A camera guides an arm. Look at how the systems depend on one another.',
    stat: '360°',
    statLabel: 'SYSTEM VIEW',
  },
  {
    id: 'part_focus_1',
    eyebrow: 'Payload / structure',
    title: ['CARRY THE', 'SCIENCE.'],
    body: 'Keeping the heavy systems between the wheels helps the rover stay upright. Look for the frame that supports them.',
    stat: 'CG',
    statLabel: 'CENTRE OF GRAVITY',
  },
  {
    id: 'part_focus_2_left',
    eyebrow: 'Manipulator / science payload',
    title: ['TOUCH THE', 'UNKNOWN.'],
    body: 'The shoulder lifts the load. The elbow adjusts reach. The wrist turns the tool into the right position for sampling.',
    stat: 'ARM',
    statLabel: 'MANIPULATION',
  },
  {
    id: 'part_focus_3_right',
    eyebrow: 'Suspension / mobility',
    title: ['MOVE WHERE', 'MAPS END.'],
    body: 'Linked suspension arms let the wheels follow the surface as the rover crosses rocks and uneven ground.',
    stat: '6×6',
    statLabel: 'ALL-TERRAIN DRIVE',
  },
  {
    id: 'final_recenter',
    eyebrow: 'UMRT / exploded view',
    title: ['INSIDE', 'THE MACHINE.'],
    body: 'Scroll to separate the model into its major assemblies. Follow each hub out from the chassis to see how the wheels connect.',
    stat: '3D',
    statLabel: 'ASSEMBLIES',
  },
  {
    id: 'free_explore_unlock',
    eyebrow: '3D lab / manual control',
    title: ['THE ROVER', 'IS YOURS.'],
    body: 'Orbit the rover, move its assemblies apart and inspect the machine from any angle.',
    stat: 'LIVE',
    statLabel: 'INTERACTIVE MODEL',
  },
];

function visibility(id: SectionId, progress: number): CSSProperties {
  const { start, end } = phases.find(phase => phase.name === id)!;
  const enter = start ? (progress - start) / 0.019 : 1;
  const leave = (end - progress) / 0.02;
  const opacity = Math.max(0, Math.min(enter, leave, 1));
  return { opacity, '--entrance': 1 - opacity } as CSSProperties;
}

function goToChapter(event: MouseEvent<HTMLAnchorElement>) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const { hash } = event.currentTarget;
  const request = new CustomEvent('umrt:navigate-hash', { cancelable: true, detail: { hash } });
  if (window.dispatchEvent(request)) return;
  event.preventDefault();
  if (location.hash !== hash) history.pushState(null, '', hash);
}

export function HeroOverlay({ progress, controls }: { progress: number; controls: ReactNode }) {
  const { name } = useExpedition();
  const chapterData = sectionMeta.map((c) =>
    c.id === 'part_focus_3_right'
      ? { ...c, stat: name === 'AURION' ? '4×4' : '6×6' }
      : name === 'MAVEN' && c.id === 'part_focus_2_left'
        ? {
            ...c,
            eyebrow: 'Maven / cargo frame',
            title: ['ROOM TO', 'EXPERIMENT.'],
            stat: '01',
            statLabel: 'CARGO FRAME',
            body: 'Maven carries its payload on an open frame. We reconstructed the arm and enclosure from field photographs around the original chassis.',
          }
        : c,
  );
  const phase = phaseAt(progress);
  const active = phases.indexOf(phase);
  const lab = phase.name === 'free_explore_unlock';

  return (
    <div className="mission-overlay">
      <div className="mission-stage" data-lab={lab || undefined}>
        <div className="mission-atmosphere" aria-hidden="true">
          <div className="mission-grain" />
        </div>
        {/* Real grid space shared with the 3D camera, including text reflow and safe areas. */}
        <div className="mission-window" data-rover-frame="tour" aria-hidden="true" />

        {chapterData.map((chapter, index) => {
          const intro = index === 0;
          const manual = chapter.id === 'free_explore_unlock';
          const Heading = intro ? 'h1' : 'h2';
          return (
            <section
              key={chapter.id}
              id={chapter.id}
              data-phase={chapter.id}
              hidden={index !== active}
              className={intro ? 'mission-hero' : 'mission-chapter'}
              style={visibility(chapter.id, progress)}
            >
              <div className="mission-head">
                <p className="mission-kicker"><span className="signal-dot" />{chapter.eyebrow}</p>
                <Heading className="mission-title" aria-label={chapter.title.join(' ')}>
                  {chapter.title.map(line => <span key={line}>{line}</span>)}
                </Heading>
              </div>

              <div className="mission-detail">
                {manual ? (
                  <>
                    <div className="mission-control-legend">
                      <span className="pointer-legend">Drag to orbit · Right-drag to pan · Scroll to zoom</span>
                      <span className="touch-legend">Two fingers to orbit · Pinch to zoom · Swipe to scroll</span>
                    </div>
                    <a onClick={goToChapter} className="mission-exit-lab" href="#mission-footer">Exit lab ↓</a>
                    {controls}
                  </>
                ) : (
                  <>
                    <p>{chapter.body}</p>
                    {intro ? (
                      <a onClick={goToChapter} href="#zoom_in" className="mission-scroll-cue">
                        Explore the rover
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                          <path d="M12 3v17m-7-7 7 7 7-7" />
                        </svg>
                      </a>
                    ) : (
                      <div className="mission-stat">
                        <strong>{chapter.stat}</strong>
                        <span>{chapter.statLabel}</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          );
        })}

        <nav className="mission-progress" aria-label="Rover tour">
          <div className="mission-progress-meta">
            <span>{name}</span>
            <span>{phase.label}</span>
            <span>0{active + 1} / 0{phases.length}</span>
          </div>
          <div className="mission-progress-track">
            {phases.map(({ name: id, label }, index) => (
              <a
                key={id}
                href={'#' + id}
                onClick={goToChapter}
                aria-label={label}
                aria-current={active === index ? 'step' : undefined}
                data-complete={index < active || undefined}
                title={label}
              />
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}
