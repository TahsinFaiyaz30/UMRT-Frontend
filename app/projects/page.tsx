import type { Metadata } from 'next';
import { ExplorationFrame } from '@/components/layout/ExplorationFrame';
import { Projects } from '@/components/projects/Projects';

export const metadata: Metadata = {
  title: 'Projects | UIU Mars Rover Team',
  description:
    'Explore UMRT rover generations, manipulators, science payloads and scout aircraft in 3D. Read field notes and inspect engineering specifications.',
};

export default function ProjectsPage() {
  return (
    <ExplorationFrame>
      <Projects />
    </ExplorationFrame>
  );
}
