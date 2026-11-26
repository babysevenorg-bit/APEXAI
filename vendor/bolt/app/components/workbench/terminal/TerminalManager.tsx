import type { Terminal as XTerm } from '@xterm/xterm';
import { memo, useEffect } from 'react';
import {
  clearTerminal,
  copyTerminalSelection,
  pasteToTerminal,
  selectAllTerminal,
} from '~/lib/terminal/clipboardActions';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('TerminalManager');

interface TerminalManagerProps {
  terminal: XTerm | null;
  isActive: boolean;
  readonly?: boolean;
  onReconnect?: () => void;
}

export const TerminalManager = memo(({ terminal, isActive, readonly }: TerminalManagerProps) => {
  // Simplified terminal manager - removed aggressive health checking that was causing issues

  // Apex shortcuts stay terminal-scoped so they never fight chat shortcuts.
  useEffect(() => {
    if (!terminal) {
      return undefined;
    }

    const handleKey = (event: KeyboardEvent) => {
      if (!isActive) {
        return true;
      }

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if ((mod && event.shiftKey && key === 'c') || (mod && key === 'insert')) {
        event.preventDefault();

        if (terminal.hasSelection()) {
          void copyTerminalSelection(terminal).then((copied) => {
            if (!copied) {
              logger.warn('Nothing selected to copy from terminal');
            }
          });
        }

        return false;
      }

      if (!readonly && ((mod && key === 'v') || (!mod && event.shiftKey && key === 'insert'))) {
        event.preventDefault();
        void pasteToTerminal(terminal).then((pasted) => {
          if (!pasted) {
            logger.warn('Could not paste into terminal');
          }
        });

        return false;
      }

      if (mod && key === 'a') {
        event.preventDefault();
        selectAllTerminal(terminal);

        return false;
      }

      if (!readonly && mod && key === 'l') {
        event.preventDefault();
        clearTerminal(terminal);

        return false;
      }

      return true;
    };

    terminal.attachCustomKeyEventHandler(handleKey);

    return () => {
      terminal.attachCustomKeyEventHandler(() => true);
    };
  }, [terminal, isActive, readonly]);

  // Auto-focus terminal when it becomes active
  useEffect(() => {
    if (isActive && terminal) {
      // Small delay to ensure DOM is ready
      setTimeout(() => {
        terminal.focus();
      }, 100);
    }
  }, [isActive, terminal]);

  return null; // This is a utility component, no UI
});

TerminalManager.displayName = 'TerminalManager';
