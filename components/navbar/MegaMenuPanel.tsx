'use client';

import type { CSSProperties, MouseEvent } from 'react';
import Link from 'next/link';
import { megaMenus, type MegaMenuConfig } from './megaMenuConfig';
import { ArrowRightIcon, IconByName } from './NavbarIcons';

export function navigateWithHashSupport(
  event: MouseEvent<HTMLAnchorElement>,
  href: string,
  onNavigate?: () => void,
) {
  onNavigate?.();
  if (typeof window === 'undefined') return;

  const hashIndex = href.indexOf('#');
  if (hashIndex === -1) return;

  const targetPath = href.slice(0, hashIndex) || '/';
  const hash = href.slice(hashIndex + 1);
  if (!hash) return;

  if (window.location.pathname === targetPath) {
    event.preventDefault();
    const nextUrl = `${targetPath}#${hash}`;
    if (window.location.hash !== `#${hash}`) {
      window.history.pushState(null, '', nextUrl);
    }
    const dispatched = window.dispatchEvent(
      new CustomEvent('umrt:navigate-hash', {
        cancelable: true,
        detail: { hash },
      }),
    );
    // If a page-specific controller (like MarsExperience) handled the scroll,
    // it calls preventDefault() on the CustomEvent. Otherwise scroll to the DOM id.
    if (dispatched) {
      const element = document.getElementById(hash);
      if (element) {
        const y = Math.max(0, element.getBoundingClientRect().top + window.scrollY - 84);
        window.scrollTo({ top: y, behavior: 'smooth' });
      }
    }
  }
}

export function MegaMenuPanel({
  menu,
  mounted,
  onPanelEnter,
  onPanelLeave,
  onNavigate,
}: {
  menu: MegaMenuConfig;
  mounted: boolean;
  onPanelEnter: (id: string) => void;
  onPanelLeave: () => void;
  onNavigate?: () => void;
}) {
  return (
    <div
      onMouseEnter={() => onPanelEnter(menu.id)}
      onMouseLeave={onPanelLeave}
      className="umrt-mega-panel"
      data-mounted={mounted ? 'true' : 'false'}
      style={SAFE_TRIANGLE_STYLE}
      role="region"
      aria-label={`${menu.triggerLabel} navigation panel`}
      aria-hidden={!mounted}
    >
      <div className="umrt-mega-surface">
        {/* Top category header strip */}
        <div className="umrt-mega-topbar">
          <span className="umrt-mega-eyebrow">
            <i aria-hidden="true" />
            {menu.panelEyebrow}
          </span>
          <Link
            prefetch={false}
            href={menu.href}
            className="umrt-mega-overview-link"
            onClick={(e) => navigateWithHashSupport(e, menu.href, onNavigate)}
          >
            <span>Open {menu.triggerLabel} Overview</span>
            <ArrowRightIcon className="umrt-mega-overview-arrow" />
          </Link>
        </div>

        {/* Multi-column links + Spotlight card */}
        <div className="umrt-mega-grid">
          {menu.groups.map((group) => (
            <div key={group.heading} className="umrt-mega-column">
              <p className="umrt-mega-heading">{group.heading}</p>
              <ul className="umrt-mega-list">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      prefetch={false}
                      href={link.href}
                      className="umrt-mega-link"
                      onClick={(e) => navigateWithHashSupport(e, link.href, onNavigate)}
                    >
                      <span className="umrt-mega-link-icon" aria-hidden="true">
                        <IconByName name={link.icon ?? 'spark'} />
                      </span>
                      <span className="umrt-mega-link-copy">
                        <span className="umrt-mega-link-title-row">
                          <b>{link.label}</b>
                          {link.badge ? (
                            <span className="umrt-mega-badge">{link.badge}</span>
                          ) : null}
                        </span>
                        {link.description ? (
                          <small>{link.description}</small>
                        ) : null}
                      </span>
                      <ArrowRightIcon className="umrt-mega-link-arrow" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Right-hand contextual spotlight card */}
          <Link
            prefetch={false}
            href={menu.spotlight.ctaHref}
            className="umrt-mega-spotlight"
            onClick={(e) => navigateWithHashSupport(e, menu.spotlight.ctaHref, onNavigate)}
          >
            <span className="umrt-mega-spotlight-eyebrow">
              {menu.spotlight.eyebrow}
            </span>
            <strong className="umrt-mega-spotlight-title">
              {menu.spotlight.title}
            </strong>
            <p className="umrt-mega-spotlight-body">
              {menu.spotlight.body}
            </p>
            {menu.spotlight.specs && menu.spotlight.specs.length > 0 ? (
              <div className="umrt-mega-spotlight-specs" aria-hidden="true">
                {menu.spotlight.specs.map((spec) => (
                  <span key={spec}>{spec}</span>
                ))}
              </div>
            ) : null}
            <span className="umrt-mega-spotlight-cta">
              <span>{menu.spotlight.ctaLabel}</span>
              <i aria-hidden="true">→</i>
            </span>
          </Link>
        </div>

        {/* Bottom Unity-style quick-bar */}
        <div className="umrt-mega-footer">
          <span className="umrt-mega-footer-status">{menu.footerStatus}</span>
          <div className="umrt-mega-footer-links">
            {menu.footerLinks.map((item) => (
              <Link
                prefetch={false}
                key={item.label}
                href={item.href}
                onClick={(e) => navigateWithHashSupport(e, item.href, onNavigate)}
              >
                <span>{item.label}</span>
                <i aria-hidden="true">↗</i>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const SAFE_TRIANGLE_STYLE: CSSProperties = {
  ['--mega-bridge' as string]: '16px',
};

export function MegaMenuStyles() {
  return null;
}

export { megaMenus };
