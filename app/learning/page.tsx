import type { Metadata } from 'next';
import { ExplorationFrame } from '@/components/layout/ExplorationFrame';
import { LearningHub } from '@/components/learning/LearningHub';
import styles from '@/components/learning/LearningHub.module.css';

export const metadata: Metadata = {
  title: 'Learning Hub | UIU Mars Rover Team',
  description:
    'Explore the Mars Reconnaissance Orbiter in 3D, then watch field films and read the engineering notes behind UMRT’s rovers.',
};

export default function LearningPage() {
  return (
    <ExplorationFrame footer={false}>
      <div className={styles.page}>
        <LearningHub />
      </div>
    </ExplorationFrame>
  );
}
