'use client';

import { OutreachLog } from './OutreachLog';
import { PartnerMarks } from './PartnerMarks';
import { SurfaceRecord } from './SurfaceRecord';
import { TransmissionFilm } from './TransmissionFilm';
import styles from './HomeSections.module.css';

/**
 * Everything that comes after the scroll-driven rover mission.
 *
 * Two things make this safe to append to a page whose canvas is
 * `position: fixed`:
 *
 *   1. The `data-mission-end` sentinel at the top. MarsExperience measures the
 *      mission's scroll range up to that marker, so adding sections here does
 *      not stretch the rover timeline across them.
 *   2. An opaque background above the fixed canvas. MarsExperience uses
 *      the same measured boundary to suspend drawing once fully covered.
 */
export function MissionAppendix() {
  return (
    <>
      <div data-mission-end aria-hidden="true" className={styles.missionEnd} />
      <div className={styles.appendix}>
        <SurfaceRecord />
        <TransmissionFilm />
        <OutreachLog />
        <PartnerMarks />
      </div>
    </>
  );
}
