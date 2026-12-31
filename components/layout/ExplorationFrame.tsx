import { PremiumNavbar } from '@/components/navbar';
import { SiteFooter } from './SiteFooter';
import styles from './ExplorationFrame.module.css';

export function ExplorationFrame({
  children,
  footer = true,
}: {
  children: React.ReactNode;
  footer?: boolean;
}) {
  return (
    <div className={styles.frame}>
      <PremiumNavbar />
      {children}
      {footer && <SiteFooter />}
    </div>
  );
}

export function EmptyCollection({ status, reload }: { status: string; reload: () => void }) {
  return (
    <main className={styles.empty}>
      <p role="status">
        {status === 'loading'
          ? 'Loading…'
          : status === 'error'
            ? 'Unable to load the collection.'
            : 'No entries available yet.'}
        {status === 'error' && <button onClick={reload}>Try again</button>}
      </p>
    </main>
  );
}
