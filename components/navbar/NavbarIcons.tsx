/**
 * Inline SVG icons used by the Unity-style navbar + mega-menu.
 *
 * Keeping them inline (no icon library) keeps the navbar JS bundle
 * small and crisp at any DPI.
 */

import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

export type NavIconName =
  | 'compass'
  | 'cube'
  | 'terminal'
  | 'spark'
  | 'rover'
  | 'eye'
  | 'arm'
  | 'wheel'
  | 'layers'
  | 'explode'
  | 'camera'
  | 'play'
  | 'globe'
  | 'shield'
  | 'trophy'
  | 'verified'
  | 'users'
  | 'bolt'
  | 'flask'
  | 'chart';

const baseProps = {
  xmlns: 'http://www.w3.org/2000/svg',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.65,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export function CompassIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2.7 5.3-5.3 2.7 2.7-5.3 5.3-2.7Z" />
    </svg>
  );
}

export function CubeIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3 3 7.5v9L12 21l9-4.5v-9L12 3Z" />
      <path d="M3 7.5 12 12l9-4.5" />
      <path d="M12 12v9" />
    </svg>
  );
}

export function TerminalIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m7 9 3 3-3 3" />
      <path d="M13 15h4" />
    </svg>
  );
}

export function SparkIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3v4" />
      <path d="M12 17v4" />
      <path d="M3 12h4" />
      <path d="M17 12h4" />
      <path d="m5.6 5.6 2.8 2.8" />
      <path d="m15.6 15.6 2.8 2.8" />
      <path d="m5.6 18.4 2.8-2.8" />
      <path d="m15.6 8.4 2.8-2.8" />
    </svg>
  );
}

export function RoverIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <rect x="5" y="9" width="14" height="5" rx="1.5" />
      <path d="M9 9V5h4l2 2" />
      <circle cx="6.5" cy="17.5" r="2" />
      <circle cx="12" cy="17.5" r="2" />
      <circle cx="17.5" cy="17.5" r="2" />
      <path d="M6.5 14v1.5M12 14v1.5M17.5 14v1.5" />
    </svg>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function ArmIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M5 19h6" />
      <path d="M8 19v-5l5-5 4 3" />
      <circle cx="8" cy="14" r="1.5" />
      <circle cx="13" cy="9" r="1.5" />
      <path d="m17 12 3-2M17 12l2 3" />
    </svg>
  );
}

export function WheelIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M12 4v5.5M12 14.5V20M4 12h5.5M14.5 12H20" />
    </svg>
  );
}

export function LayersIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z" />
      <path d="m3 12 9 4.5 9-4.5" />
      <path d="m3 16.5 9 4.5 9-4.5" />
    </svg>
  );
}

export function ExplodeIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <rect x="9" y="9" width="6" height="6" rx="1" />
      <path d="M4 4h4M4 4v4M20 4h-4M20 4v4M4 20h4M4 20v-4M20 20h-4M20 20v-4" />
      <path d="m4 4 3.5 3.5M20 4l-3.5 3.5M4 20l3.5-3.5M20 20l-3.5-3.5" />
    </svg>
  );
}

export function CameraIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M4 8h3l2-2h6l2 2h3a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 8Z" />
      <circle cx="12" cy="13" r="3.2" />
    </svg>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="m10 8.5 6 3.5-6 3.5v-7Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function GlobeIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8" />
      <path d="M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18" />
    </svg>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3 4.5 6v5.5c0 5 3.2 8.6 7.5 9.5 4.3-.9 7.5-4.5 7.5-9.5V6L12 3Z" />
      <path d="M12 8v5" />
      <circle cx="12" cy="16" r="0.8" fill="currentColor" />
    </svg>
  );
}

export function TrophyIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 21h16" />
      <path d="M10 14.5V17c0 .6-.5 1-1 1.2C7.8 18.8 7 20 7 21" />
      <path d="M14 14.5V17c0 .6.5 1 1 1.2 1.2.6 2 1.8 2 2.8" />
      <path d="M18 3H6v6a6 6 0 0 0 12 0V3Z" />
    </svg>
  );
}

export function VerifiedIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3 4.5 6v5.5c0 5 3.2 8.6 7.5 9.5 4.3-.9 7.5-4.5 7.5-9.5V6L12 3Z" />
      <path d="m9 12.2 2 2 4-4.2" />
    </svg>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19c1.2-3 3.2-4.5 5.5-4.5s4.3 1.5 5.5 4.5" />
      <circle cx="16.5" cy="9" r="2.2" />
      <path d="M15.5 14.8c2 .3 3.6 1.6 4.5 4.2" />
    </svg>
  );
}

export function BoltIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M13 2 4.5 13.5H11L10 22l9.5-11.5H13L13 2Z" />
    </svg>
  );
}

export function FlaskIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M9 3h6" />
      <path d="M10 3v5.5L5 17.2A2 2 0 0 0 6.7 20h10.6a2 2 0 0 0 1.7-2.8L14 8.5V3" />
      <path d="M7.5 14h9" />
    </svg>
  );
}

export function ChartIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M4 19.5h16" />
      <path d="M7 16v-5" />
      <path d="M12 16V7" />
      <path d="M17 16v-8" />
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function ProfileIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </svg>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function BrandMark(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="8" cy="8" r="3" />
      <circle cx="16" cy="8" r="3" />
      <circle cx="12" cy="16" r="3" />
      <path d="M8 11v2" />
      <path d="M16 11v2" />
      <path d="M12 13v0" />
    </svg>
  );
}

export function IconByName({
  name,
  className,
}: {
  name: NavIconName;
  className?: string;
}) {
  switch (name) {
    case 'compass':
      return <CompassIcon className={className} />;
    case 'cube':
      return <CubeIcon className={className} />;
    case 'terminal':
      return <TerminalIcon className={className} />;
    case 'rover':
      return <RoverIcon className={className} />;
    case 'eye':
      return <EyeIcon className={className} />;
    case 'arm':
      return <ArmIcon className={className} />;
    case 'wheel':
      return <WheelIcon className={className} />;
    case 'layers':
      return <LayersIcon className={className} />;
    case 'explode':
      return <ExplodeIcon className={className} />;
    case 'camera':
      return <CameraIcon className={className} />;
    case 'play':
      return <PlayIcon className={className} />;
    case 'globe':
      return <GlobeIcon className={className} />;
    case 'shield':
      return <ShieldIcon className={className} />;
    case 'trophy':
      return <TrophyIcon className={className} />;
    case 'verified':
      return <VerifiedIcon className={className} />;
    case 'users':
      return <UsersIcon className={className} />;
    case 'bolt':
      return <BoltIcon className={className} />;
    case 'flask':
      return <FlaskIcon className={className} />;
    case 'chart':
      return <ChartIcon className={className} />;
    case 'spark':
    default:
      return <SparkIcon className={className} />;
  }
}
