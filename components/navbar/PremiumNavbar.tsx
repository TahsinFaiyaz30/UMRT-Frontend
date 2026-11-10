'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { directNavLinks, megaMenus } from './megaMenuConfig';
import { MegaMenuPanel, navigateWithHashSupport } from './MegaMenuPanel';
import { ChevronDownIcon, CubeIcon, IconByName } from './NavbarIcons';
import { useMegaMenu } from './useMegaMenu';

function isMenuRouteActive(menuId: string, pathname: string | null): boolean {
  if (!pathname) return false;
  if (menuId === 'rover') return pathname === '/';
  if (menuId === 'team') return pathname.startsWith('/team');
  if (menuId === 'achievements') return pathname.startsWith('/achievements');
  return false;
}

export function PremiumNavbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSection, setMobileSection] = useState<string | null>('rover');

  const {
    activeId,
    mounted,
    isOpen,
    onTriggerEnter,
    onTriggerLeave,
    onPanelEnter,
    onPanelLeave,
    onToggle,
    onCloseNow,
  } = useMegaMenu({ openDelayMs: 85, closeDelayMs: 220 });

  useEffect(() => {
    onCloseNow();
    setMobileOpen(false);
  }, [pathname, onCloseNow]);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 16);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        onCloseNow();
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', onKey);
    };
  }, [onCloseNow]);

  const closeAll = () => {
    onCloseNow();
    setMobileOpen(false);
  };

  return (
    <header
      className="umrt-nav"
      data-scrolled={scrolled}
      data-open={mobileOpen}
      data-mega-open={Boolean(activeId)}
    >
      <div className="umrt-nav-inner">
        <Link
          prefetch={false}
          href="/"
          className="umrt-brand"
          aria-label="UMRT home"
          onMouseEnter={onCloseNow}
          onClick={(e) => navigateWithHashSupport(e, '/#hero_intro', closeAll)}
        >
          <Image
            className="umrt-brand-logo"
            src="/umrt_logo.png"
            alt=""
            width={44}
            height={44}
            sizes="44px"
            priority
          />
          <span className="umrt-brand-copy">
            <strong>UMRT</strong>
            <small>UIU MARS ROVER TEAM</small>
          </span>
        </Link>

        {/* Unity.com-style center navigation bar with per-item mega-menu triggers */}
        <nav className="umrt-nav-links" aria-label="Primary navigation">
          {megaMenus.map((menu) => {
            const open = isOpen(menu.id);
            const routeActive = isMenuRouteActive(menu.id, pathname);
            return (
              <div
                key={menu.id}
                className="umrt-nav-trigger-wrap"
                onMouseEnter={() => onTriggerEnter(menu.id)}
                onMouseLeave={onTriggerLeave}
              >
                <button
                  type="button"
                  className="umrt-nav-trigger"
                  data-open={open ? 'true' : 'false'}
                  data-route-active={routeActive ? 'true' : 'false'}
                  aria-haspopup="true"
                  aria-expanded={open}
                  onFocus={() => onTriggerEnter(menu.id)}
                  onClick={(e) => {
                    if (open) {
                      closeAll();
                      const hashIndex = menu.href.indexOf('#');
                      const targetPath = hashIndex >= 0 ? (menu.href.slice(0, hashIndex) || '/') : menu.href;
                      if (hashIndex >= 0 && window.location.pathname === targetPath) {
                        navigateWithHashSupport(
                          e as unknown as React.MouseEvent<HTMLAnchorElement>,
                          menu.href,
                        );
                      } else {
                        router.push(menu.href);
                      }
                    } else {
                      onToggle(menu.id);
                    }
                  }}
                >
                  <span>{menu.triggerLabel}</span>
                  <ChevronDownIcon className="umrt-nav-chevron" aria-hidden="true" />
                </button>
              </div>
            );
          })}

          {directNavLinks.map((link) => {
            const routeActive = pathname?.startsWith(link.href) ?? false;
            return (
              <Link
                prefetch={false}
                key={link.id}
                href={link.href}
                className="umrt-nav-direct-link"
                data-route-active={routeActive ? 'true' : 'false'}
                onMouseEnter={onCloseNow}
                onFocus={onCloseNow}
                onClick={closeAll}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Right-hand utility & primary CTA zone */}
        <div className="umrt-nav-right" onMouseEnter={onCloseNow}>
          <Link
            prefetch={false}
            href="/#free_explore_unlock"
            className="umrt-nav-lab-link"
            onClick={(e) => navigateWithHashSupport(e, '/#free_explore_unlock', closeAll)}
          >
            <CubeIcon className="umrt-nav-lab-icon" aria-hidden="true" />
            <span>3D LAB</span>
          </Link>

          <Link
            prefetch={false}
            href="/join"
            className="umrt-nav-action"
            data-route-active={pathname?.startsWith('/join') ? 'true' : 'false'}
            onClick={closeAll}
          >
            JOIN US <span>↗</span>
          </Link>
        </div>

        <button
          type="button"
          className="umrt-menu-toggle"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
          aria-controls="umrt-mobile-navigation"
          onClick={() => {
            onCloseNow();
            setMobileOpen((value) => !value);
          }}
        >
          <span />
        </button>
      </div>

      {/* Per-tab Mega-Menu Viewport */}
      <div className="umrt-mega-viewport" data-active={Boolean(activeId)}>
        {megaMenus.map((menu) => (
          <MegaMenuPanel
            key={menu.id}
            menu={menu}
            mounted={mounted && activeId === menu.id}
            onPanelEnter={onPanelEnter}
            onPanelLeave={onPanelLeave}
            onNavigate={closeAll}
          />
        ))}
      </div>

      {/* Unity-style Accordion Mobile Navigation Drawer */}
      <nav
        id="umrt-mobile-navigation"
        className="umrt-mobile-panel"
        aria-label="Mobile navigation"
        aria-hidden={!mobileOpen}
        inert={!mobileOpen ? true : undefined}
        data-lenis-prevent
      >
        <div className="umrt-mobile-accordion">
          {megaMenus.map((menu) => {
            const expanded = mobileSection === menu.id;
            return (
              <div
                key={menu.id}
                className="umrt-mobile-group"
                data-expanded={expanded ? 'true' : 'false'}
              >
                <button
                  type="button"
                  className="umrt-mobile-group-trigger"
                  aria-expanded={expanded}
                  onClick={() => setMobileSection(expanded ? null : menu.id)}
                >
                  <span className="umrt-mobile-group-label">
                    {menu.triggerIcon ? (
                      <IconByName name={menu.triggerIcon} className="umrt-mobile-group-icon" />
                    ) : null}
                    <b>{menu.triggerLabel}</b>
                  </span>
                  <ChevronDownIcon className="umrt-mobile-group-chevron" aria-hidden="true" />
                </button>

                {expanded ? (
                  <div className="umrt-mobile-group-body">
                    {menu.groups.map((group) => (
                      <div key={group.heading} className="umrt-mobile-subgroup">
                        <span className="umrt-mobile-subheading">{group.heading}</span>
                        {group.links.map((link) => (
                          <Link
                            prefetch={false}
                            key={link.label}
                            href={link.href}
                            className="umrt-mobile-sublink"
                            onClick={(e) => navigateWithHashSupport(e, link.href, closeAll)}
                          >
                            <div>
                              <strong>{link.label}</strong>
                              {link.badge ? <em>{link.badge}</em> : null}
                            </div>
                            {link.description ? <small>{link.description}</small> : null}
                          </Link>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}

          {directNavLinks.map((link) => (
            <Link
              prefetch={false}
              key={link.id}
              href={link.href}
              className="umrt-mobile-direct-link"
              onClick={closeAll}
            >
              <span>{link.label}</span>
              <i aria-hidden="true">→</i>
            </Link>
          ))}
        </div>

        <div className="umrt-mobile-cta-row">
          <Link
            prefetch={false}
            href="/#free_explore_unlock"
            className="umrt-mobile-cta-secondary"
            onClick={(e) => navigateWithHashSupport(e, '/#free_explore_unlock', closeAll)}
          >
            3D Rover Lab
          </Link>
          <Link
            prefetch={false}
            href="/join"
            className="umrt-mobile-cta-primary"
            onClick={closeAll}
          >
            Join UMRT <span>↗</span>
          </Link>
        </div>
      </nav>
    </header>
  );
}

export default PremiumNavbar;
