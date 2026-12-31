import type { LearningRecord } from '@/lib/content';

// Coordinates are in the supplied NASA MRO (A) model's local frame.
// Positive Y points toward the dish, and the wings extend along Z.
export const lessons = [
  {
    topic: 'Communications',
    part: 'High-gain antenna',
    title: 'Radio link',
    point: [-13, 13, -3],
    orbit:
      'The orbiter’s three-metre dish sends rover data back to Earth. Even at light speed, the signal takes minutes.',
    field:
      'A ridge in Utah can block our video feed. How do we keep sending commands when the picture drops out?',
    article: 'doc-rf-mimo-comms',
  },
  {
    topic: 'Power',
    part: 'Solar array',
    title: 'Power',
    point: [-4, -18, 30],
    orbit: 'Two solar arrays run the orbiter and charge its batteries while the Sun is visible.',
    field: 'How does a battery rating translate into time on the course?',
    article: 'doc-power-canfd-avionics',
  },
  {
    topic: 'Imaging',
    part: 'Imaging system',
    title: 'Imaging',
    point: [-3, -20, -5.6],
    orbit: 'The orbiter’s cameras map slopes and boulders to help scientists assess landing sites.',
    field:
      'Our rover sees the ground up close. How does it turn two camera views into a route around obstacles?',
    article: 'doc-autonomy-architecture',
  },
] as const;

export type View = 'overview' | (typeof lessons)[number]['topic'] | 'films' | 'articles';

export const locations = {
  films: { name: 'Hanksville, Utah', type: 'URC finals', lat: 38.37, lon: -110.71 },
  articles: { name: 'Dhaka, Bangladesh', type: 'UIU Mars Rover Team', lat: 23.8, lon: 90.43 },
};

export function isLibrary(view: View): view is keyof typeof locations {
  return view === 'films' || view === 'articles';
}

export function headline(record: LearningRecord) {
  return record.title;
}
