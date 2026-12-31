'use client';

import styles from './JoinPage.module.css';

export function ApplyButton() {
  const handleScroll = () => {
    const target = document.getElementById('enlist-terminal');
    if (!target) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <button type="button" className={styles.primaryCta} onClick={handleScroll}>
      <span>Transmit Application</span>
      <span aria-hidden="true">↓</span>
    </button>
  );
}
