'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SoundSwitch } from '../sound/Soundscape';
import { menus, links } from './megaMenuConfig';
import { IconByName, ChevronDownIcon, CubeIcon } from './NavbarIcons';
import s from './Navbar.module.css';

export function PremiumNavbar() {
  const path = usePathname();
  const [panel, show] = useState(-1);
  const [mobile, toggle] = useState(false);
  const [solid, shade] = useState(false);
  const header = useRef<HTMLElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const timer = useRef(0);
  const pin = useRef(-1);
  function clear() {
    window.clearTimeout(timer.current);
  }
  const close = useCallback(() => {
    clear();
    pin.current = -1;
    show(-1);
    toggle(false);
  }, []);
  function hover(i: number) {
    clear();
    if (mobile || !matchMedia('(hover:hover) and (pointer:fine)').matches) return;
    timer.current = window.setTimeout(
      () => {
        pin.current = -1;
        show(i);
      },
      panel === -1 ? 105 : 60,
    );
  }
  function leave() {
    clear();
    if (!mobile) timer.current = window.setTimeout(close, 175);
  }
  useEffect(() => {
    const scroll = () => shade(scrollY > 14);
    const outside = (e: PointerEvent | FocusEvent) => {
      if (!header.current?.contains(e.target as Node)) close();
    };
    const resize = () => close();
    const large = matchMedia('(min-width: 981px)');
    scroll();
    large.addEventListener('change', resize);
    window.addEventListener('scroll', scroll, { passive: true });
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    window.addEventListener('popstate', close);
    return () => {
      clear();
      large.removeEventListener('change', resize);
      window.removeEventListener('scroll', scroll);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('popstate', close);
    };
  }, [close]);
  useEffect(() => {
    if (!mobile) return;
    const old = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = old;
    };
  }, [mobile]);
  function navigate(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    close();
    const [page, hash] = href.split('#');
    if (page !== location.pathname || !hash) return;
    event.preventDefault();
    if (location.hash !== '#' + hash) history.pushState(null, '', href);
    requestAnimationFrame(() => {
      if (
        window.dispatchEvent(new CustomEvent('umrt:navigate-hash', { cancelable: true, detail: { hash } }))
      ) {
        const el = document.getElementById(hash);
        if (el) window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 80, behavior: 'smooth' });
      }
    });
  }
  const anchor = (href: string) => ({
    href,
    prefetch: false as const,
    onClick: (e: MouseEvent<HTMLAnchorElement>) => navigate(e, href),
    'aria-current': path === href ? ('page' as const) : undefined,
  });
  const expanded = mobile || panel >= 0;
  return (
    <>
      {expanded && <div className={s.scrim} aria-hidden onPointerDown={close} />}
      <header
        ref={header}
        className={'umrt-nav ' + s.nav}
        data-instrument
        data-solid={solid || expanded}
        data-open={mobile}
        onPointerLeave={leave}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            const el = mobile
              ? menu.current
              : header.current?.querySelectorAll<HTMLButtonElement>('[data-category]')[panel];
            close();
            el?.focus();
          }
        }}
      >
        <div className={s.row}>
          <Link
            href="/"
            prefetch={false}
            className={s.brand}
            aria-label="UMRT home"
            onClick={(e) => navigate(e, '/#hero_intro')}
            onPointerEnter={() => hover(-1)}
          >
            <Image src="/umrt_logo.png" alt="" width={46} height={46} priority />
            <strong>UMRT</strong>
          </Link>
          <nav aria-label="Main navigation" id="umrt-links" className={s.links} data-lenis-prevent>
            {menus.map(({ label, columns, feature: [title, url, image] }, i) => {
              const open = panel === i;
              const active =
                i === 0
                  ? path === '/' || path === '/projects'
                  : i === 1
                    ? ['/achievements', '/submissions'].includes(path)
                    : path.startsWith('/team') || path === '/certificates';
              return (
                <div className={s.category} key={label} onPointerEnter={() => hover(i)}>
                  <button
                    data-category
                    data-current={active}
                    aria-expanded={open}
                    aria-controls={'category-' + i}
                    onClick={() => {
                      clear();
                      const next = open && (mobile || pin.current === i) ? -1 : i;
                      pin.current = next;
                      show(next);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        clear();
                        show(i);
                        requestAnimationFrame(() =>
                          document.querySelector<HTMLAnchorElement>('#category-' + i + ' a')?.focus(),
                        );
                      }
                    }}
                  >
                    {label}
                    <ChevronDownIcon />
                  </button>
                  <div id={'category-' + i} className={s.panel} hidden={!open} onPointerEnter={clear}>
                    <div className={s.inside}>
                      {columns.map(([heading, items]) => (
                        <section key={heading}>
                          <h2>{heading}</h2>
                          {items.map(([text, href, icon, description]) => (
                            <Link key={text} {...anchor(href)}>
                              <IconByName name={icon} className={s.glyph} />
                              <div>
                                {text}
                                <small>{description}</small>
                              </div>
                            </Link>
                          ))}
                        </section>
                      ))}
                      {open && (
                        <Link className={s.feature} {...anchor(url)}>
                          <Image
                            src={'/media/urc/' + image + '-480.webp'}
                            alt=""
                            width={480}
                            height={294}
                            unoptimized
                          />
                          <div>
                            {title} <span>↗</span>
                          </div>
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {links.map(([label, href]) => (
              <Link {...anchor(href)} key={href} onPointerEnter={() => hover(-1)} onFocus={() => show(-1)}>
                {label}
              </Link>
            ))}
            <Link {...anchor('/#free_explore_unlock')} className={s.mobileLab}>
              3D Lab ↗
            </Link>
          </nav>
          <div className={s.right} onPointerEnter={() => hover(-1)}>
            <SoundSwitch />
            <Link {...anchor('/#free_explore_unlock')} className={s.lab}>
              <CubeIcon />
              3D Lab
            </Link>
            <Link {...anchor('/join')} className={s.join}>
              Join us <span>↗</span>
            </Link>
            <button
              ref={menu}
              aria-label={mobile ? 'Close navigation menu' : 'Open navigation menu'}
              className={s.menu}
              onClick={() => {
                close();
                toggle(!mobile);
              }}
              aria-controls="umrt-links"
              aria-expanded={mobile}
            >
              <i />
              <i />
            </button>
          </div>
        </div>
      </header>
    </>
  );
}
export default PremiumNavbar;
