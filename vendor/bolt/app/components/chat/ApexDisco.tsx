import React from 'react';
import styles from './ApexDisco.module.scss';

/**
 * Lightweight CSS-only disco ball. It uses transforms and opacity only so the
 * welcome screen stays cheap enough for the 4 GB desktop target.
 */
export function ApexDisco() {
  return (
    <div className={styles.disco} aria-hidden="true">
      <div className={styles.glow} />
      <div className={styles.beams}>
        {Array.from({ length: 8 }, (_, index) => (
          <span key={index} className={styles.beam} style={{ '--beam-index': index } as React.CSSProperties} />
        ))}
      </div>
      <div className={styles.ball}>
        <span className={styles.facets} />
        <span className={styles.shine} />
      </div>
      <div className={styles.sparkles}>
        {Array.from({ length: 6 }, (_, index) => (
          <span key={index} className={styles.sparkle} style={{ '--sparkle-index': index } as React.CSSProperties} />
        ))}
      </div>
    </div>
  );
}
