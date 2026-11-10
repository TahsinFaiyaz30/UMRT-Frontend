/**
 * Mega-menu configuration for <PremiumNavbar />.
 *
 * Designed in the style of unity.com's multi-pillar mega-menu: each top-level
 * trigger opens its own dedicated multi-column dropdown panel with grouped
 * navigation items, subsystem/mission badges, a contextual spotlight card,
 * and a bottom quick-link bar. Every route and section anchor maps to real
 * pages and interactive chapters in the UMRT experience.
 */

import type { NavIconName } from './NavbarIcons';

export type MegaMenuLink = {
  /** Display label. */
  label: string;
  /** Short description rendered under the label. */
  description?: string;
  /** Anchor or route to navigate to. */
  href: string;
  /** Icon rendered beside the link item. */
  icon?: NavIconName;
  /** Optional small badge (e.g. "6 DOF", "URC / 03"). */
  badge?: string;
};

export type MegaMenuGroup = {
  /** Column heading. */
  heading: string;
  /** Links rendered in this column. */
  links: MegaMenuLink[];
};

export type MegaMenuSpotlight = {
  /** Tiny eyebrow label. */
  eyebrow: string;
  /** Big headline. */
  title: string;
  /** Supporting paragraph. */
  body: string;
  /** Compact spec pills shown in the spotlight card. */
  specs?: string[];
  /** CTA link rendered at the bottom of the spotlight. */
  ctaLabel: string;
  ctaHref: string;
};

export type MegaMenuFooterItem = {
  label: string;
  href: string;
};

export type MegaMenuConfig = {
  /** Key used by React for the open menu state. */
  id: string;
  /** Text shown on the trigger link. */
  triggerLabel: string;
  /** Primary destination if the trigger itself is activated. */
  href: string;
  /** Header eyebrow inside the mega-menu panel. */
  panelEyebrow: string;
  /** Optional icon name from <IconByName /> in the navbar component. */
  triggerIcon?: NavIconName;
  /** Groups of links rendered left-to-right. */
  groups: MegaMenuGroup[];
  /** Right-hand spotlight card. */
  spotlight: MegaMenuSpotlight;
  /** Bottom quick-bar telemetry and links (Unity.com style footer strip). */
  footerStatus: string;
  footerLinks: MegaMenuFooterItem[];
};

export type DirectNavLink = {
  id: string;
  label: string;
  href: string;
  icon?: NavIconName;
};

export const megaMenus: MegaMenuConfig[] = [
  {
    id: 'rover',
    triggerLabel: 'Rover',
    href: '/#zoom_in',
    panelEyebrow: 'SURFACE PLATFORM // CURIOSITY-CLASS ARCHITECTURE',
    triggerIcon: 'rover',
    groups: [
      {
        heading: 'Hardware Subsystems',
        links: [
          {
            label: 'Field Laboratory',
            description: 'Integrated surface platform and chassis architecture.',
            href: '/#zoom_in',
            icon: 'rover',
            badge: 'SYS 01',
          },
          {
            label: 'Vision Mast',
            description: 'Stereo perception, depth mapping, and terrain intelligence.',
            href: '/#part_focus_1',
            icon: 'eye',
            badge: '2× Stereo',
          },
          {
            label: 'Science Manipulator',
            description: 'Robotic arm for soil sampling, coring, and field manipulation.',
            href: '/#part_focus_2_left',
            icon: 'arm',
            badge: '6 DOF',
          },
          {
            label: 'Rocker-Bogie Mobility',
            description: 'Independent all-terrain drive built for worlds without roads.',
            href: '/#part_focus_3_right',
            icon: 'wheel',
            badge: '6×6 Drive',
          },
        ],
      },
      {
        heading: '3D Inspection & Simulation',
        links: [
          {
            label: 'Six-Discipline Platform',
            description: 'Mechanical, electrical, autonomy, science, and comms lock.',
            href: '/#full_model_reveal',
            icon: 'layers',
            badge: '360°',
          },
          {
            label: 'Semantic Teardown',
            description: 'Separate the rover by subsystem to inspect internal stacks.',
            href: '/#final_recenter',
            icon: 'explode',
            badge: '14+ Parts',
          },
          {
            label: 'Free 3D Orbit Lab',
            description: 'Manual orbit, pan, zoom, and live explosion scrubbing.',
            href: '/#free_explore_unlock',
            icon: 'cube',
            badge: 'Interactive',
          },
          {
            label: 'Surface Landing & HUD',
            description: 'Return to initial touchdown coordinates and solar calibration.',
            href: '/#hero_intro',
            icon: 'compass',
          },
        ],
      },
    ],
    spotlight: {
      eyebrow: 'INTERACTIVE 3D LAB',
      title: 'ROVER SYSTEM 04',
      body: 'Take direct manual control of the 3D rover model. Orbit from any angle, scrub the 14-subsystem teardown, and calibrate Martian solar lighting.',
      specs: ['14+ SUBSYSTEMS', 'LIVE WEBGL'],
      ctaLabel: 'Enter 3D Lab',
      ctaHref: '/#free_explore_unlock',
    },
    footerStatus: 'ASSET // CURIOSITY V4 SEMANTIC GLB · REAL-TIME TELEMETRY',
    footerLinks: [
      { label: 'Trigger Teardown', href: '/#final_recenter' },
      { label: 'Division Breakdown', href: '/team/architecture' },
    ],
  },
  {
    id: 'mission',
    triggerLabel: 'Mission',
    href: '/#surface-record',
    panelEyebrow: 'FIELD OPERATIONS // DHAKA TO HANKSVILLE',
    triggerIcon: 'compass',
    groups: [
      {
        heading: 'Field Evidence & Media',
        links: [
          {
            label: 'Surface Record',
            description: 'Field photography from 4 AM workshop builds to desert trials.',
            href: '/#surface-record',
            icon: 'camera',
            badge: 'Filmstrip',
          },
          {
            label: 'Transmission Film',
            description: 'Promotional documentary cut from night tests and field runs.',
            href: '/#transmission-film',
            icon: 'play',
            badge: '1080p',
          },
          {
            label: 'Public Deployments',
            description: 'URC, BEAR Summit, IUT Rover Summit, and IEEE showcases.',
            href: '/#outreach-log',
            icon: 'globe',
            badge: '2026 Log',
          },
          {
            label: 'Support Network',
            description: 'United International University and institutional backing.',
            href: '/#partner-marks',
            icon: 'shield',
          },
        ],
      },
      {
        heading: 'Records & Participation',
        links: [
          {
            label: 'Achievement Archive',
            description: 'Chronological record of qualifications, awards, and podiums.',
            href: '/achievements',
            icon: 'trophy',
            badge: '3D Helix',
          },
          {
            label: 'Certificate Registry',
            description: 'Verify an official UMRT credential by ID or recipient name.',
            href: '/certificates',
            icon: 'verified',
            badge: 'Official',
          },
          {
            label: 'Join the Mission',
            description: 'Apply to engineer, program, and operate the next rover.',
            href: '/join',
            icon: 'spark',
            badge: 'Recruiting',
          },
        ],
      },
    ],
    spotlight: {
      eyebrow: 'MOTION RECORD // 09',
      title: 'WATCH IT MOVE',
      body: 'Cut from workshop integration nights, excavated terrain trials outside Dhaka, and the international field season.',
      specs: ['1080P STREAM', 'FIELD LOGGED'],
      ctaLabel: 'Play Transmission',
      ctaHref: '/#transmission-film',
    },
    footerStatus: 'ORIGIN // 23.8103° N, 90.4125° E · DHAKA, BANGLADESH',
    footerLinks: [
      { label: 'Verify Certificate', href: '/certificates' },
      { label: 'Apply to Join', href: '/join' },
    ],
  },
  {
    id: 'team',
    triggerLabel: 'Team',
    href: '/team/architecture',
    panelEyebrow: 'COMMAND & PERSONNEL // 7 SPECIALIZED DIVISIONS',
    triggerIcon: 'users',
    groups: [
      {
        heading: 'Roster & Views',
        links: [
          {
            label: 'System Architecture',
            description: 'Engineering breakdown across all seven rover divisions.',
            href: '/team/architecture',
            icon: 'layers',
            badge: 'SYS 01–07',
          },
          {
            label: 'Leadership Deck',
            description: 'Faculty advisory board, team leads, and command nodes.',
            href: '/team/leadership',
            icon: 'shield',
            badge: 'Command',
          },
          {
            label: 'Core Team Tree',
            description: 'Interactive organizational tree and subsystem roster.',
            href: '/team/core',
            icon: 'users',
            badge: 'Org Tree',
          },
          {
            label: 'Join the Team',
            description: 'Open recruitment across engineering, science, and media.',
            href: '/join',
            icon: 'spark',
          },
        ],
      },
      {
        heading: 'Subsystems & Divisions',
        links: [
          {
            label: 'Mechanical & Mobility',
            description: 'Chassis fabrication, rocker-bogie suspension, and 6-DOF arm.',
            href: '/team/architecture#mechanical',
            icon: 'wheel',
            badge: 'SYS-01',
          },
          {
            label: 'Electrical & Power',
            description: 'Power distribution, battery protection, and avionics.',
            href: '/team/architecture#electrical',
            icon: 'bolt',
            badge: 'SYS-02',
          },
          {
            label: 'Autonomous & Software',
            description: 'Navigation, stereo perception, sensor fusion, and firmware.',
            href: '/team/architecture#autonomous',
            icon: 'terminal',
            badge: 'SYS-03',
          },
          {
            label: 'Science, Comms & Media',
            description: 'Astrobiology payload, RF links, branding, and logistics.',
            href: '/team/architecture#science',
            icon: 'flask',
            badge: 'SYS-04–07',
          },
        ],
      },
    ],
    spotlight: {
      eyebrow: 'RECRUITMENT // UIU',
      title: 'BUILD BEYOND EARTH',
      body: 'Collaborate with student engineers, programmers, scientists, and designers pushing planetary robotics forward.',
      specs: ['7 DIVISIONS', 'STUDENT LED'],
      ctaLabel: 'Apply to Join',
      ctaHref: '/join',
    },
    footerStatus: 'CREW // MULTIDISCIPLINARY STUDENT TEAM · UIU',
    footerLinks: [
      { label: 'Leadership Deck', href: '/team/leadership' },
      { label: 'Core Org Tree', href: '/team/core' },
    ],
  },
  {
    id: 'achievements',
    triggerLabel: 'Achievements',
    href: '/achievements',
    panelEyebrow: 'ARCHIVE NODE A-01 // 2020 — PRESENT',
    triggerIcon: 'trophy',
    groups: [
      {
        heading: 'Archive Sections',
        links: [
          {
            label: 'Achievement Overview',
            description: 'Living record of qualifications, breakthroughs, and awards.',
            href: '/achievements',
            icon: 'trophy',
            badge: 'A-01',
          },
          {
            label: 'Impact by the Numbers',
            description: 'Verified telemetry counters for awards, crew, and deployments.',
            href: '/achievements#achievement-evidence',
            icon: 'chart',
            badge: 'Live Stats',
          },
          {
            label: '3D Milestone Helix',
            description: 'Scroll-driven orbital camera around the Mission Archive Core.',
            href: '/achievements#helix-gallery',
            icon: 'cube',
            badge: 'WebGL',
          },
        ],
      },
      {
        heading: 'Headline Milestones',
        links: [
          {
            label: '3rd Worldwide — URC 2026',
            description: 'First Asian team on the University Rover Challenge podium.',
            href: '/achievements#helix-gallery',
            icon: 'trophy',
            badge: 'URC / 03',
          },
          {
            label: 'Best Autonomous System',
            description: 'Operator-free desert navigation and marker acquisition.',
            href: '/achievements#helix-gallery',
            icon: 'terminal',
            badge: 'AUTO / 01',
          },
          {
            label: 'National Summits & Showcases',
            description: 'IUT Rover Summit, BEAR Summit, IEEE BD, and UIU return.',
            href: '/#outreach-log',
            icon: 'globe',
            badge: 'SUMMIT / 26',
          },
        ],
      },
    ],
    spotlight: {
      eyebrow: 'URC 2026 // HANKSVILLE, UTAH',
      title: '3RD WORLDWIDE',
      body: 'First Asian team on the podium in the twenty-year history of the University Rover Challenge, plus Best Autonomous System.',
      specs: ['URC / 03', 'AUTO / 01'],
      ctaLabel: 'Open 3D Archive',
      ctaHref: '/achievements#helix-gallery',
    },
    footerStatus: 'EVIDENCE LOG // CHRONOLOGICAL MISSION ARCHIVE',
    footerLinks: [
      { label: 'Mission Evidence', href: '/achievements#achievement-evidence' },
      { label: 'Public Deployments', href: '/#outreach-log' },
    ],
  },
];

export const directNavLinks: DirectNavLink[] = [
  {
    id: 'certificates',
    label: 'Certificates',
    href: '/certificates',
    icon: 'verified',
  },
];
