import type { NavIconName } from './NavbarIcons';

type Entry = [label: string, href: string, icon: NavIconName, description: string];
type Category = {
  label: string;
  feature: [title: string, href: string, image: string];
  columns: [string, Entry[]][];
};

export const menus: Category[] = [
  {
    label: 'Rovers',
    feature: ['Meet the fleet', '/projects', 'urc26-rover-field'],
    columns: [
      [
        'Engineering',
        [
          ['Projects', '/projects', 'rover', 'Six rover models and their payloads'],
          ['Chassis and payload', '/#part_focus_1', 'eye', 'Where the rover carries its instruments'],
          ['Robotic arm', '/#part_focus_2_left', 'arm', 'Reach, lift and sampling'],
          ['Mobility', '/#part_focus_3_right', 'wheel', 'Suspension and wheel contact'],
        ],
      ],
      [
        'Explore in 3D',
        [
          ['Mars landing', '/#hero_intro', 'globe', 'Choose a rover for the surface'],
          ['Exploded view', '/#final_recenter', 'explode', 'Separate the main assemblies'],
          ['Orbit lab', '/#free_explore_unlock', 'cube', 'Rotate and inspect the machine'],
        ],
      ],
    ],
  },
  {
    label: 'Missions',
    feature: ['Competition archive', '/achievements', 'urc26-butte-celebration'],
    columns: [
      [
        'Competition',
        [
          ['Achievements', '/achievements', 'trophy', 'Results from the international field'],
          ['Submissions', '/submissions', 'layers', 'Watch the engineering reviews'],
          ['Milestones', '/achievements#helix-gallery', 'globe', 'Travel the mission timeline'],
        ],
      ],
      [
        'On Earth',
        [
          ['Field record', '/#surface-record', 'compass', 'Follow the team into the desert'],
          ['Outreach', '/#outreach-log', 'users', 'Demonstrations, workshops and events'],
          ['Impact', '/achievements#achievement-evidence', 'chart', 'The season in numbers'],
        ],
      ],
    ],
  },
  {
    label: 'Team',
    feature: ['Join the team', '/join', 'urc26-team-rovers'],
    columns: [
      [
        'People',
        [
          ['Divisions', '/team/architecture', 'layers', 'How our engineering teams work together'],
          ['Leadership', '/team/leadership', 'users', 'Advisors and team leads'],
          ['Core team', '/team/core', 'globe', 'Meet the people behind the rover'],
        ],
      ],
      [
        'Get involved',
        [
          ['Recruitment', '/join', 'bolt', 'Find your place in the next season'],
          ['Certificates', '/certificates', 'verified', 'Check a certificate issued by UMRT'],
          ['Contact', '/#mission-footer', 'compass', 'Get in touch with the team'],
        ],
      ],
    ],
  },
];
export const links = [
  ['Learning Hub', '/learning'],
  ['Sponsors', '/sponsors'],
];
