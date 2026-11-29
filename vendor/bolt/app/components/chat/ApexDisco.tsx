import React from 'react';
import styles from './ApexDisco.module.scss';
import { classNames } from '~/utils/classNames';

interface ApexDiscoProps {
  onSpin?: () => void;
  spinning?: boolean;
}

/**
 * Lightweight CSS-only disco ball. It uses transforms and opacity only so the
 * welcome screen stays cheap enough for the 4 GB desktop target. Clicking it
 * spins the ball faster and drops a build idea into the welcome panel.
 */
export function ApexDisco({ onSpin, spinning = false }: ApexDiscoProps) {
  return (
    <button
      type="button"
      className={classNames(styles.disco, spinning && styles.spinning)}
      onClick={onSpin}
      aria-label="Spin Apex for a build idea"
      title="Spin for a build idea"
    >
      <span className={styles.glow} />
      <span className={styles.beams}>
        {Array.from({ length: 8 }, (_, index) => (
          <span key={index} className={styles.beam} style={{ '--beam-index': index } as React.CSSProperties} />
        ))}
      </span>
      <span className={styles.ball}>
        <span className={styles.facets} />
        <span className={styles.shine} />
      </span>
      <span className={styles.sparkles}>
        {Array.from({ length: 6 }, (_, index) => (
          <span key={index} className={styles.sparkle} style={{ '--sparkle-index': index } as React.CSSProperties} />
        ))}
      </span>
    </button>
  );
}
