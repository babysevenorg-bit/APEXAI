import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ApexDisco } from './ApexDisco';
import { ApexIdeaPopover } from './ApexIdeaPopover';
import styles from './ApexIdeaStage.module.scss';
import { ApexTemplatePopover } from './ApexTemplatePopover';
import { openApexSettings } from '~/lib/apex-navigation';

const HEADLINE_PHRASES = [
  { lead: 'Hello! How can Apex', accent: 'help today?' },
  { lead: 'Turn an idea', accent: 'into code' },
  { lead: 'From an MVP', accent: 'to full stack' },
  { lead: 'Bring your next', accent: 'idea to life' },
];

const SUBCOPY_PHRASES = [
  'Bring ideas to life in seconds or get help on existing projects. Apex is ready with free NVIDIA NIM models — ask an idea, open a shortcut, or press Tab.',
  'Start from a prompt, clone a repo, or open a local starter. Every change stays review-first until you approve it.',
  'Research the web, gather visual references, and build from an MVP to a full-stack app without leaving Apex.',
];

export const FLOATING_IDEAS = [
  'Build a personal portfolio',
  'Make a recipe finder',
  'Build a markdown blog',
  'Create a Kanban board in react',
  'Make a Pomodoro timer',
  'Make a simple landing page',
  'Make a slide deck about dogs',
  'Start a blank app with your favorite stack',
];

interface ApexIdeaStageProps {
  ideasOpen: boolean;
  onIdeasOpenChange: (open: boolean) => void;
  onSelectIdea: (event: React.UIEvent, prompt: string) => void;
}

/** Larger, animated welcome surface with templates, ideas, and a spinnable disco. */
export function ApexIdeaStage({ ideasOpen, onIdeasOpenChange, onSelectIdea }: ApexIdeaStageProps) {
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [spunIdea, setSpunIdea] = useState<string | null>(null);
  const [spinning, setSpinning] = useState(false);
  const spinTimer = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) {
      return () => undefined;
    }

    const timer = window.setInterval(() => {
      setPhraseIndex((current) => (current + 1) % HEADLINE_PHRASES.length);
    }, 5200);

    return () => window.clearInterval(timer);
  }, [reduceMotion]);

  useEffect(
    () => () => {
      if (spinTimer.current) {
        window.clearTimeout(spinTimer.current);
      }
    },
    [],
  );

  const spinIdea = useCallback(() => {
    if (spinTimer.current) {
      window.clearTimeout(spinTimer.current);
    }

    setSpinning(true);

    spinTimer.current = window.setTimeout(
      () => {
        const pool = FLOATING_IDEAS.filter((idea) => idea !== spunIdea);
        setSpunIdea(pool[Math.floor(Math.random() * pool.length)] ?? FLOATING_IDEAS[0]);
        setSpinning(false);
        spinTimer.current = null;
      },
      reduceMotion ? 0 : 700,
    );
  }, [reduceMotion, spunIdea]);

  const headline = HEADLINE_PHRASES[phraseIndex % HEADLINE_PHRASES.length];
  const subcopy = SUBCOPY_PHRASES[phraseIndex % SUBCOPY_PHRASES.length];
  const transition = reduceMotion ? { duration: 0 } : { duration: 0.45, ease: [0.4, 0, 0.2, 1] as const };

  return (
    <section id="intro" className={styles.stage} aria-label="Apex welcome and ideas">
      <div className={styles.discoLayer}>
        <ApexDisco onSpin={spinIdea} spinning={spinning} />
      </div>

      <div className={styles.copy}>
        <div className={styles.eyebrow}>Where ideas begin</div>
        <div className={styles.headlineWrap}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.h1
              key={headline.accent}
              className={styles.headline}
              initial={{ opacity: 0, y: reduceMotion ? 0 : 14, filter: reduceMotion ? 'none' : 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: reduceMotion ? 0 : -12, filter: reduceMotion ? 'none' : 'blur(4px)' }}
              transition={transition}
            >
              {headline.lead} <span className={styles.accent}>{headline.accent}</span>
            </motion.h1>
          </AnimatePresence>
        </div>
        <div className={styles.subcopyWrap}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={subcopy}
              className={styles.subcopy}
              initial={{ opacity: 0, y: reduceMotion ? 0 : 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduceMotion ? 0 : -8 }}
              transition={transition}
            >
              {subcopy}
            </motion.p>
          </AnimatePresence>
        </div>

        <div className={styles.actions}>
          <ApexTemplatePopover />
          <button
            type="button"
            className={styles.marketplaceButton}
            onClick={() => openApexSettings('templates')}
            title="Open the Apex template marketplace"
          >
            <span className="i-ph:sparkles text-sm" aria-hidden="true" />
            Template Market
          </button>
          <ApexIdeaPopover
            open={ideasOpen}
            onOpenChange={onIdeasOpenChange}
            onSelect={(prompt, event) => onSelectIdea(event, prompt)}
          />
          <span className={styles.tabHint}>
            or press <kbd className="kdb">Tab</kbd> for more ideas
          </span>
          <button type="button" className={styles.spinLink} onClick={spinIdea} disabled={spinning}>
            <span className="i-ph:sparkles text-sm" aria-hidden="true" />
            {spinning ? 'Spinning...' : 'Spin for an idea'}
          </button>
        </div>

        <AnimatePresence initial={false}>
          {spunIdea ? (
            <motion.div
              key={spunIdea}
              className={styles.spunIdea}
              initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduceMotion ? 0 : -8 }}
              transition={transition}
            >
              <span className={styles.spunLabel}>Apex spun this for you</span>
              <strong className={styles.spunPrompt}>{spunIdea}</strong>
              <div className={styles.spunButtons}>
                <button
                  type="button"
                  className={styles.spunButtonPrimary}
                  onClick={(event) => onSelectIdea(event, spunIdea)}
                >
                  Build this idea
                </button>
                <button type="button" className={styles.spunButtonSecondary} onClick={spinIdea} disabled={spinning}>
                  Spin again
                </button>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <div id="examples" className={styles.chips} aria-label="Quick ideas">
          {FLOATING_IDEAS.map((idea, index) => (
            <button
              key={idea}
              type="button"
              onClick={(event) => onSelectIdea(event, idea)}
              style={{ '--chip-delay': `${index * -0.55}s` } as React.CSSProperties}
              className={styles.chip}
            >
              <span className="i-ph:lightbulb text-xs" aria-hidden="true" />
              <span>{idea}</span>
            </button>
          ))}
        </div>
        <p className={styles.blankHint}>
          Templates and ideas are right here, with a curated Expo Go marketplace one click away. Connected coding agents
          appear in the engine menu on the main prompt — no API key needed.
        </p>
      </div>
    </section>
  );
}
