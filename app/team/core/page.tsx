'use client';

import dynamic from 'next/dynamic';

const CoreTeamFilter = dynamic(
  () => import('@/components/team/CoreTeamFilter').then((mod) => mod.CoreTeamFilter),
  {
    ssr: false,
    loading: () => null,
  }
);

export default function CoreTeamPage() {
  return <CoreTeamFilter />;
}
