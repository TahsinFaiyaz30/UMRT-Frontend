import type { Metadata } from 'next';
import { PremiumNavbar } from '@/components/navbar';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { JoinExperience } from '@/components/join/JoinExperience';

export const metadata: Metadata = {
  title: 'Join Us - UMRT // Built Beyond Earth',
  description:
    'Explore the UIU Mars Rover Team, prepare an application and visit the recruitment portal.',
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
