import type { Metadata } from 'next';
import { ExplorationFrame } from '@/components/layout/ExplorationFrame';
import { Submissions } from '@/components/submissions/Submissions';

export const metadata: Metadata = {
  title: 'Submissions | UIU Mars Rover Team',
  description:
    'Watch UMRT’s rover reviews, compare official URC scores and explore the team’s results in Türkiye.',
};

export default function SubmissionsPage() {
  return (
    <ExplorationFrame footer={false}>
      <Submissions />
    </ExplorationFrame>
  );
}
