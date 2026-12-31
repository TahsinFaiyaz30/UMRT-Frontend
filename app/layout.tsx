import type { Metadata } from 'next';
import { IBM_Plex_Mono, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { Soundscape } from '@/components/sound/Soundscape';
import { RouteFlight } from '@/components/navigation/RouteFlight';

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  variable: '--font-body',
  display: 'swap',
  weight: ['400', '500', '600'],
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
  weight: ['500', '700'],
});

export const metadata: Metadata = {
  title: 'UMRT // Built Beyond Earth',
  description:
    'Explore the UIU Mars Rover Team’s rovers, competition films and engineering work in Dhaka, Bangladesh.',
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://uiumarsrover.org'),
  openGraph: {
    title: 'UMRT // Built Beyond Earth',
    description: 'Explore six student-built rover models from United International University in Dhaka.',
    type: 'website',
    images: [
      {
        url: '/og.png',
        width: 1732,
        height: 909,
        alt: 'Built for worlds without roads — UIU Mars Rover Team',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'UMRT // Built Beyond Earth',
    description: 'Explore six student-built rover models from United International University in Dhaka.',
    images: ['/og.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plexMono.variable} ${spaceGrotesk.variable} bg-mars-900`}
    >
      <body className="min-h-screen bg-mars-900 font-body text-mars-50 antialiased selection:bg-[#d8ff4f] selection:text-black">
        <Soundscape />
        <RouteFlight>{children}</RouteFlight>
      </body>
    </html>
  );
}
