import type { Metadata } from 'next';
import { ExplorationFrame } from '@/components/layout/ExplorationFrame';
import { Sponsors } from '@/components/sponsors/Sponsors';

export const metadata: Metadata = {
  title: 'Sponsors | UIU Mars Rover Team',
  description:
    'Explore partnership options with the UIU Mars Rover Team and preview your logo on a 3D rover.',
};

export default function SponsorsPage() {
  return (
    <ExplorationFrame>
      <Sponsors />
    </ExplorationFrame>
  );
}
