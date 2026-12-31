'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { audible } from '@/lib/sound';
import { useContentRecords } from '@/lib/content';
import { JoinModelViewer } from './JoinModelViewer';
import styles from './JoinPage.module.css';

interface ApplicationDraft {
  text: string;
  fullName: string;
  studentId: string;
  email: string;
  department: string;
  trimester: string;
  primaryDivisionName: string;
  primarySysCode: string;
}

export function JoinExperience() {
  const pageRef = useRef<HTMLDivElement>(null);
  const consoleRef = useRef<HTMLDivElement>(null);
  const pointerFrame = useRef(0);
  const pointerPos = useRef({ x: 0, y: 0 });

  const { records: rawDivisions } = useContentRecords('divisions');
  const divisions = useMemo(
    () => [...rawDivisions].sort((a, b) => a.sysCode.localeCompare(b.sysCode)),
    [rawDivisions]
  );

  const [selectedDivisionId, setSelectedDivisionId] = useState<string>('mechanical');
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('CSE — Computer Science & Engineering');
  const [trimester, setTrimester] = useState('Year 1 (Trimester 1–3)');
  const [skills, setSkills] = useState('');
  const [missionStatement, setMissionStatement] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ApplicationDraft | null>(null);
  const [copyState, setCopyState] = useState<'idle'|'copied'|'manual'>('idle');

  const activeDivision = useMemo(
    () => divisions.find((d) => d.id === selectedDivisionId) ?? divisions[0],
    [divisions, selectedDivisionId]
  );

  useEffect(() => () => {
    if (pointerFrame.current) window.cancelAnimationFrame(pointerFrame.current);
  }, []);

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    pointerPos.current.x = event.clientX;
    pointerPos.current.y = event.clientY;
    if (pointerFrame.current) return;

    pointerFrame.current = window.requestAnimationFrame(() => {
      pointerFrame.current = 0;
      const page = pageRef.current;
      if (!page) return;
      const x = pointerPos.current.x / Math.max(window.innerWidth, 1) - 0.5;
      const y = pointerPos.current.y / Math.max(window.innerHeight, 1) - 0.5;
      page.style.setProperty('--pointer-x', x.toFixed(3));
      page.style.setProperty('--pointer-y', y.toFixed(3));
    });
  };

  const handlePointerLeave = () => {
    if (pointerFrame.current) window.cancelAnimationFrame(pointerFrame.current);
    pointerFrame.current = 0;
    pageRef.current?.style.setProperty('--pointer-x', '0');
    pageRef.current?.style.setProperty('--pointer-y', '0');
  };

  const scrollToConsole = () => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    consoleRef.current?.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (!fullName.trim() || !studentId.trim() || !email.trim() || !missionStatement.trim()) {
      setFormError('Please complete your name, UIU Student ID, email, and brief mission statement.');
      return;
    }

    if (!activeDivision) {
      setFormError('Please wait for the team list to load.');
      return;
    }
    const text = [
      fullName.trim(), studentId.trim(), email.trim(), department, trimester,
      activeDivision.name, skills.trim(), missionStatement.trim(),
    ].filter(Boolean).join('\n');
    setCopyState('idle');
    audible()?.play('press', 'switch', 0.13, 0.12, 1, 5400, 0.16);
    setReceipt({
      text,
      fullName: fullName.trim(),
      studentId: studentId.trim(),
      email: email.trim(),
      department,
      trimester,
      primaryDivisionName: activeDivision.name,
      primarySysCode: activeDivision.sysCode,
    });
  };

  const copyDraft = async () => {
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText(receipt.text);
      audible()?.play('press', 'release', 0.1, 0, 0.97, 7100, 0.16);
      setCopyState('copied');
    } catch {
      setCopyState('manual');
    }
  };

  return (
    <div
      ref={pageRef}
      className={styles.page}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <section className={styles.hero} aria-labelledby="join-hero-title">
        <div className={styles.atmosphere} aria-hidden="true">
          <span className={styles.grid} />
          <span className={styles.glow} />
          <span className={styles.orbitOne}><i /></span>
          <span className={styles.orbitTwo}><i /></span>
        </div>

        <div className={styles.inner}>
          {/* Top Hero: Clean Editorial Copy + Uncluttered 3D Rover Stage */}
          <header className={styles.introGrid}>
            <div>
              <p className={styles.kicker}>
                <i aria-hidden="true" />
                UMRT / Student recruitment
              </p>
              <h1 id="join-hero-title" className={styles.heroTitle}>
                Build beyond
                <span>Earth.</span>
              </h1>
              <p className={styles.heroLead}>
                Join the undergraduate engineers, programmers, scientists, and storytellers building
                UIU&apos;s next planetary rover for the University Rover Challenge (USA) and Anatolian
                Rover Challenge (Türkiye).
              </p>
              <div className={styles.heroActions}>
                <button type="button" className={styles.primaryCta} onClick={scrollToConsole}>
                  <span>Explore teams</span>
                  <span aria-hidden="true">↓</span>
                </button>
                <span className={styles.protocolTag}>
                  <i aria-hidden="true" />
                  <a href="https://uiumarsrover.org/team/join/" target="_blank" rel="noreferrer">Recruitment portal ↗</a>
                </span>
              </div>
            </div>

            <div className={styles.roverStage} aria-label="Interactive 3D Rover Chassis">
              <JoinModelViewer />
              <div className={styles.stageCaption} aria-hidden="true">
                <span>AURION // GENERATION V</span>
                <span>DRAG TO ORBIT</span>
              </div>
            </div>
          </header>

          {/* Unified Two-Column Console (01 Select Subsystem + 02 Candidate Application) */}
          <div ref={consoleRef} id="enlist-terminal" className={styles.console}>
            {/* Left Column: Compact Interactive Subsystem Selector */}
            <aside className={styles.trackPanel} aria-label="Select Rover Subsystem">
              <div className={styles.panelHeader}>
                <span>01 / Select Rover Subsystem</span>
                <span>{`${divisions.length} Tracks`}</span>
              </div>

              <div className={styles.trackList} role="listbox" aria-label="UMRT Subsystems">
                {divisions.map((div) => {
                  const active = div.id === activeDivision?.id;
                  return (
                    <div
                      key={div.id}
                      className={`${styles.trackItem} ${active ? styles.trackItemActive : ''}`}
                    >
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={styles.trackButton}
                        onClick={() => setSelectedDivisionId(div.id)}
                      >
                        <div className={styles.trackButtonLeft}>
                          <span className={styles.sysCodeBadge}>{div.sysCode}</span>
                          <span className={styles.trackName}>{div.name}</span>
                        </div>
                        <span className={styles.trackIndicator} aria-hidden="true">
                          {active ? '● Selected' : 'Select →'}
                        </span>
                      </button>

                      {active && (
                        <div className={styles.trackDetails}>
                          <p className={styles.trackDesc}>{div.description}</p>
                          {div.highlights && div.highlights.length > 0 && (
                            <ul className={styles.trackChips}>
                              {div.highlights.map((chip) => (
                                <li key={chip} className={styles.trackChip}>
                                  {chip}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className={styles.protocolSummary} aria-label="How to apply">
                <div className={styles.protocolStep}><b>01 / Explore</b>Choose a team</div>
                <div className={styles.protocolStep}><b>02 / Prepare</b>Draft your introduction</div>
                <div className={styles.protocolStep}><b>03 / Review</b>Copy your answers</div>
                <div className={styles.protocolStep}><b>04 / Apply</b>Submit on the recruitment portal</div>
              </div>
            </aside>

            {/* Right Column: Local application draft and review */}
            <section className={styles.formPanel} aria-label="Candidate Application">
              <div className={styles.panelHeader}>
                <span>02 / Application draft</span>
                <span>{receipt ? 'Ready to review' : 'Local preview'}</span>
              </div>

              {receipt ? (
                <div className={styles.receiptState} role="status" aria-live="polite">
                  <div className={styles.receiptBanner}>
                    <div className={styles.receiptSeal} aria-hidden="true">✓</div>
                    <div>
                      <span>LOCAL DRAFT / UNSENT</span>
                      <h3>Review your application</h3>
                    </div>
                  </div>

                  <dl className={styles.receiptGrid}>
                    <div>
                      <dt>Candidate</dt>
                      <dd>{receipt.fullName}</dd>
                    </div>
                    <div>
                      <dt>Student ID</dt>
                      <dd>{receipt.studentId}</dd>
                    </div>
                    <div>
                      <dt>Selected Track</dt>
                      <dd>{`${receipt.primarySysCode} · ${receipt.primaryDivisionName}`}</dd>
                    </div>
                    <div>
                      <dt>Academic Stage</dt>
                      <dd>{receipt.trimester}</dd>
                    </div>
                    <div className={styles.receiptFull}>
                      <dt>Contact and department</dt>
                      <dd>{receipt.email} · {receipt.department}</dd>
                    </div>
                    <div className={styles.receiptFull}>
                      <dt>Skills and motivation</dt>
                      <dd>{[skills, missionStatement].filter(Boolean).join(' · ')}</dd>
                    </div>
                    <div className={styles.receiptFull}>
                      <dt>Next Step</dt>
                      <dd>
                        Your draft stays in this tab. Copy your answers and complete the form on the team’s recruitment portal to apply.
                      </dd>
                    </div>
                  </dl>

                  {copyState === 'manual' && <textarea className={styles.textarea} aria-label="Select and copy your draft" readOnly onFocus={e=>e.target.select()} value={receipt.text} />}
                  <div className={styles.receiptActions}>
                    <a className={styles.receiptBtn} href="https://uiumarsrover.org/team/join/" target="_blank" rel="noreferrer">Open portal ↗</a>
                    <button
                      type="button"
                      className={styles.receiptBtn}
                      onClick={copyDraft}
                    >
                      {copyState === 'copied' ? '✓ Draft copied' : 'Copy draft'}
                    </button>
                    <button
                      type="button"
                      className={styles.receiptBtn}
                      onClick={() => setReceipt(null)}
                    >
                      Edit draft
                    </button>
                  </div>
                </div>
              ) : (
                <form className={styles.formBody} onSubmit={handleSubmit}>
                  <div className={styles.selectedBanner}>
                    <span>Target Subsystem</span>
                    <strong>
                      {activeDivision
                        ? `${activeDivision.sysCode} · ${activeDivision.name}`
                        : 'SYS-01 · Mechanical'}
                    </strong>
                  </div>

                  <div className={styles.fieldRow}>
                    <div className={styles.fieldGroup}>
                      <label htmlFor="join-full-name" className={styles.fieldLabel}>
                        Full Name *
                      </label>
                      <input
                        id="join-full-name"
                        className={styles.input}
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Tahsin Rahman"
                        required
                      />
                    </div>

                    <div className={styles.fieldGroup}>
                      <label htmlFor="join-student-id" className={styles.fieldLabel}>
                        UIU Student ID *
                      </label>
                      <input
                        id="join-student-id"
                        className={styles.input}
                        type="text"
                        value={studentId}
                        onChange={(e) => setStudentId(e.target.value)}
                        placeholder="011231000"
                        required
                      />
                    </div>
                  </div>

                  <div className={styles.fieldRow}>
                    <div className={styles.fieldGroup}>
                      <label htmlFor="join-email" className={styles.fieldLabel}>
                        University / Contact Email *
                      </label>
                      <input
                        id="join-email"
                        className={styles.input}
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="student@bscse.uiu.ac.bd"
                        required
                      />
                    </div>

                    <div className={styles.fieldGroup}>
                      <label htmlFor="join-trimester" className={styles.fieldLabel}>
                        Academic Stage
                      </label>
                      <select
                        id="join-trimester"
                        className={styles.select}
                        value={trimester}
                        onChange={(e) => setTrimester(e.target.value)}
                      >
                        <option value="Year 1 (Trimester 1–3)">Year 1 (Trimester 1–3)</option>
                        <option value="Year 2 (Trimester 4–6)">Year 2 (Trimester 4–6)</option>
                        <option value="Year 3 (Trimester 7–9)">Year 3 (Trimester 7–9)</option>
                        <option value="Year 4 / Final Year">Year 4 / Final Year</option>
                      </select>
                    </div>
                  </div>

                  <div className={styles.fieldRow}>
                    <div className={styles.fieldGroup}>
                      <label htmlFor="join-department" className={styles.fieldLabel}>
                        Department
                      </label>
                      <select
                        id="join-department"
                        className={styles.select}
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                      >
                        <option value="CSE — Computer Science & Engineering">CSE — Computer Science &amp; Engineering</option>
                        <option value="EEE — Electrical & Electronic Engineering">EEE — Electrical &amp; Electronic Engineering</option>
                        <option value="Data Science / AI">Data Science / AI</option>
                        <option value="CE / Mechanical / Robotics">CE / Mechanical / Robotics</option>
                        <option value="BBA / Economics / Media">BBA / Economics / Media</option>
                        <option value="Biotechnology / Life Sciences">Biotechnology / Life Sciences</option>
                      </select>
                    </div>

                    <div className={styles.fieldGroup}>
                      <label htmlFor="join-skills" className={styles.fieldLabel}>
                        Skills or GitHub / Portfolio URL
                      </label>
                      <input
                        id="join-skills"
                        className={styles.input}
                        type="text"
                        value={skills}
                        onChange={(e) => setSkills(e.target.value)}
                        placeholder="SolidWorks, ROS 2, PCB, or github.com/..."
                      />
                    </div>
                  </div>

                  <div className={styles.fieldGroup}>
                    <label htmlFor="join-statement" className={styles.fieldLabel}>
                      What do you want to build or solve on the rover? *
                    </label>
                    <textarea
                      id="join-statement"
                      className={styles.textarea}
                      value={missionStatement}
                      onChange={(e) => setMissionStatement(e.target.value)}
                      placeholder="Share a project you've worked on or why you want to join this subsystem..."
                      required
                    />
                  </div>

                  {formError && (
                    <p className={styles.formError} role="alert">
                      {formError}
                    </p>
                  )}

                  <p className={styles.trackDesc}>Review your answers here, then submit them on the team’s recruitment portal. This draft stays in your browser.</p>
                  <button type="submit" className={styles.submitBtn}>
                    <span>Review draft</span>
                    <span aria-hidden="true">→</span>
                  </button>
                </form>
              )}
            </section>
          </div>

          <div className={styles.baseRail} aria-hidden="true">
            <span>23.8103° N / 90.4125° E</span>
            <span><i /> Student recruitment</span>
            <span>UIU / DHAKA / BANGLADESH</span>
          </div>
        </div>
      </section>
    </div>
  );
}

export default JoinExperience;
