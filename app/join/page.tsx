import type { Metadata } from 'next';
import { PremiumNavbar } from '@/components/navbar';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { JoinExperience } from '@/components/join/JoinExperience';

export const metadata: Metadata = {
  title: 'Join Us - UMRT // Built Beyond Earth',
  description:
    'Enlist in the UIU Mars Rover Team across 07 active engineering, science, and operations subsystems.',
};

export default function JoinPage() {
  return (
    <>
      <PremiumNavbar />
      <main>
        <JoinExperience />
      </main>
      <SiteFooter />
    </>
  );
}
