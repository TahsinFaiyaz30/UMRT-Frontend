'use client';

import type { ComponentPropsWithoutRef, PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

export function SiteFooter(props: ComponentPropsWithoutRef<'footer'>) {
  const { className = '', ...rest } = props;
  const footerRef = useRef<HTMLElement>(null);
  const pointerFrameRef = useRef(0);
  const latestPointerRef = useRef({ x: 0, y: 0 });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const footer = footerRef.current;
    if (!footer) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.16 },
    );
    observer.observe(footer);
    return () => {
      observer.disconnect();
      if (pointerFrameRef.current) cancelAnimationFrame(pointerFrameRef.current);
    };
  }, []);

  const moveAtmosphere = (event: ReactPointerEvent<HTMLElement>) => {
    latestPointerRef.current.x = event.clientX;
    latestPointerRef.current.y = event.clientY;
    if (pointerFrameRef.current) return;
    pointerFrameRef.current = requestAnimationFrame(() => {
      pointerFrameRef.current = 0;
      const x = latestPointerRef.current.x / Math.max(1, window.innerWidth) - 0.5;
      const y = latestPointerRef.current.y / Math.max(1, window.innerHeight) - 0.5;
      footerRef.current?.style.setProperty('--footer-x', x.toFixed(3));
      footerRef.current?.style.setProperty('--footer-y', y.toFixed(3));
    });
  };

  return (
    <footer
      {...rest}
      ref={footerRef}
      id="mission-footer"
      className={`mission-footer ${className}`}
      data-visible={visible}
      onPointerMove={moveAtmosphere}
    >
      <div className="mission-footer-orb" aria-hidden="true" />
      <div className="mission-footer-orbits" aria-hidden="true"><i /><i /><i /><b /></div>
      <div className="mission-footer-stars" aria-hidden="true" />
      <div className="mission-footer-inner">
        <div>
          <p className="mission-footer-kicker">Transmission / Earthbound</p>
          <h2>WE GO FAR.<span>WE RETURN WITH DATA.</span></h2>
        </div>

        <div>
          <div className="mission-footer-lower">
            <p className="mission-footer-intro">
              We’re students at United International University in Dhaka, Bangladesh.
              We design, build and test rovers at UIU’s Center for Artificial Intelligence and Robotics.
            </p>

            <div className="mission-footer-column">
              <strong>EXPLORE UMRT</strong>
              <Link prefetch={false} href="/projects">Projects</Link>
              <Link prefetch={false} href="/learning">Learning Hub</Link>
              <Link prefetch={false} href="/submissions">Submissions</Link>
              <Link prefetch={false} href="/achievements">Achievements</Link>
              <Link prefetch={false} href="/team/architecture">Team &amp; Subsystems</Link>
              <Link prefetch={false} href="/certificates">Certificate Registry</Link>
              <Link prefetch={false} href="/sponsors">Sponsors</Link>
              <Link prefetch={false} href="/join">Join the Mission</Link>
            </div>

            <div className="mission-footer-column">
              <strong>OPEN CHANNEL</strong>
              <a href="mailto:marsrover@uiu.ac.bd">marsrover@uiu.ac.bd</a>
              <a href="https://www.facebook.com/UIUMRT" target="_blank" rel="noreferrer">Facebook ↗</a>
              <a href="https://www.linkedin.com/company/uiu-mars-rover-team-umrt/" target="_blank" rel="noreferrer">LinkedIn ↗</a>
              <a href="https://www.youtube.com/@uiumarsrover" target="_blank" rel="noreferrer">YouTube ↗</a>
            </div>
          </div>

          <div className="mission-footer-base">
            <span>© {new Date().getFullYear()} UIU MARS ROVER TEAM</span>
            <span>DHAKA / BANGLADESH / PLANET EARTH</span>
            <span>AD ASTRA PER ASPERA</span>
          </div>
        </div>
      </div>
      <div className="mission-footer-ticker" aria-hidden="true">
        <div>
          <span>BUILD / TEST / TRAVERSE / TRANSMIT</span>
          <span>UIU MARS ROVER TEAM / DHAKA</span>
          <span>WE RETURN WITH DATA</span>
          <span>BUILD / TEST / TRAVERSE / TRANSMIT</span>
          <span>UIU MARS ROVER TEAM / DHAKA</span>
          <span>WE RETURN WITH DATA</span>
        </div>
      </div>
    </footer>
  );
}
