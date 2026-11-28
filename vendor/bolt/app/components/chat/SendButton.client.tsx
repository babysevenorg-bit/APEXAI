import { AnimatePresence, cubicBezier, motion } from 'framer-motion';

interface SendButtonProps {
  show: boolean;
  isStreaming?: boolean;
  disabled?: boolean;
  onClick?: (event: React.MouseEvent<HTMLButtonElement, MouseEvent>) => void;
  onImagesSelected?: (images: File[]) => void;
}

const customEasingFn = cubicBezier(0.4, 0, 0.2, 1);

export const SendButton = ({ show, isStreaming, disabled, onClick }: SendButtonProps) => {
  return (
    <AnimatePresence>
      {show ? (
        <motion.button
          type="button"
          aria-label={isStreaming ? 'Stop generating' : 'Send message'}
          title={isStreaming ? 'Stop generating (Enter)' : 'Send message (Enter)'}
          className="absolute top-[14px] right-[18px] flex h-[38px] items-center justify-center gap-2 rounded-xl bg-[linear-gradient(100deg,#7c3aed_0%,#4f46e5_55%,#0ea5e9_100%)] px-3.5 text-xs font-semibold tracking-wide text-white shadow-[0_8px_24px_rgba(99,102,241,0.35)] ring-1 ring-white/15 transition-all duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-not-allowed disabled:opacity-50"
          transition={{ ease: customEasingFn, duration: 0.17 }}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 10 }}
          disabled={disabled}
          onClick={(event) => {
            event.preventDefault();

            if (!disabled) {
              onClick?.(event);
            }
          }}
        >
          <span>{isStreaming ? 'Stop' : 'Send'}</span>
          <span className={isStreaming ? 'i-ph:stop-circle-bold text-base' : 'i-ph:arrow-up-right text-base'} />
        </motion.button>
      ) : null}
    </AnimatePresence>
  );
};
