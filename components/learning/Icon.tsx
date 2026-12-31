const paths = {
  upload: 'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5',
  zoom: 'M16 16l5 5M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM7 10h6m-3-3v6',
  expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  print: 'M6 9V3h12v6M6 17H2V9h20v8h-4M6 14h12v7H6z',
  next: 'M4 12h16m-7-7 7 7-7 7',
  open: 'M5 19 19 5M6 5h13v13',
  back: 'M20 12H4m7-7-7 7 7 7',
  close: 'm5 5 14 14M5 19 19 5',
  reset: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  pause: 'M8 5v14m8-14v14',
  play: 'M7 4.5 20 12 7 19.5Z',
  orbit: 'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM4 13C-4 26 28-1 19 8',
  radio:
    'M8.5 8.5a5 5 0 0 0 0 7m7-7a5 5 0 0 1 0 7m-10-10a9 9 0 0 0 0 13m13-13a9 9 0 0 1 0 13M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
  power: 'M14 2 4 14h7l-1 8 10-12h-7Z',
  camera:
    'M2 9a2 2 0 0 1 2-2h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  library: 'M4 4v16m5-16v16m4-16v16m3-15 4 14',
  rotate: 'M8 8C.5 9 .5 15 8 16m8-8c7.5 1 7.5 7 0 8l-4 .4m3-3.4-3 3.4 3 3M12 10V4',
  plus: 'M6 12h12M12 6v12',
  info: 'M12 11v6m0-10v.25M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  notes: 'M5 2.5h9l5 5v14H5zM14 3v5h5M9 12h6m-6 4h5',
  copy: 'M8 8h12v13H8zM4 16V4h11',
  check: 'm4 12 5 5L20 6',
};

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'play' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={name === 'pause' ? 3 : 1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
