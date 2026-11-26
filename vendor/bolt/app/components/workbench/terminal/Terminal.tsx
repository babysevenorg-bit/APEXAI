import * as ContextMenu from '@radix-ui/react-context-menu';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal as XTerm } from '@xterm/xterm';
import { forwardRef, memo, useEffect, useImperativeHandle, useRef, type ReactNode } from 'react';
import { getTerminalTheme } from './theme';
import type { Theme } from '~/lib/stores/theme';
import {
  clearTerminal,
  copyTerminalSelection,
  pasteToTerminal,
  selectAllTerminal,
} from '~/lib/terminal/clipboardActions';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('Terminal');

export interface TerminalRef {
  reloadStyles: () => void;
  getTerminal: () => XTerm | undefined;
}

export interface TerminalProps {
  className?: string;
  theme: Theme;
  readonly?: boolean;
  id: string;
  onTerminalReady?: (terminal: XTerm) => void;
  onTerminalResize?: (cols: number, rows: number) => void;
}

function TerminalMenuItem({
  children,
  onSelect,
  disabled,
}: {
  children: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <ContextMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className="flex cursor-pointer select-none items-center gap-2 rounded px-2 py-1.5 text-sm text-bolt-elements-textPrimary outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-bolt-elements-item-backgroundActive"
    >
      {children}
    </ContextMenu.Item>
  );
}

export const Terminal = memo(
  forwardRef<TerminalRef, TerminalProps>(
    ({ className, theme, readonly, id, onTerminalReady, onTerminalResize }, ref) => {
      const terminalElementRef = useRef<HTMLDivElement>(null);
      const terminalRef = useRef<XTerm>(undefined);
      const fitAddonRef = useRef<FitAddon>(undefined);
      const resizeObserverRef = useRef<ResizeObserver>(undefined);

      useEffect(() => {
        const element = terminalElementRef.current!;

        const fitAddon = new FitAddon();
        const webLinksAddon = new WebLinksAddon();
        fitAddonRef.current = fitAddon;

        const terminal = new XTerm({
          cursorBlink: true,
          convertEol: true,
          disableStdin: readonly,
          theme: getTerminalTheme(readonly ? { cursor: '#00000000' } : {}),
          fontSize: 12,
          fontFamily: 'Menlo, courier-new, courier, monospace',
          allowProposedApi: true,
          scrollback: 1000,

          // Apex owns right-click through the context menu below.
          rightClickSelectsWord: false,
        });

        terminalRef.current = terminal;

        // Error handling for addon loading
        try {
          terminal.loadAddon(fitAddon);
          terminal.loadAddon(webLinksAddon);
          terminal.open(element);
        } catch (error) {
          logger.error(`Failed to initialize terminal [${id}]:`, error);

          // Attempt recovery
          setTimeout(() => {
            try {
              terminal.open(element);
              fitAddon.fit();
            } catch (retryError) {
              logger.error(`Terminal recovery failed [${id}]:`, retryError);
            }
          }, 100);
        }

        const resizeObserver = new ResizeObserver((entries) => {
          // Debounce resize events
          if (entries.length > 0) {
            try {
              fitAddon.fit();
              onTerminalResize?.(terminal.cols, terminal.rows);
            } catch (error) {
              logger.error(`Resize error [${id}]:`, error);
            }
          }
        });

        resizeObserverRef.current = resizeObserver;
        resizeObserver.observe(element);

        logger.debug(`Attach [${id}]`);

        onTerminalReady?.(terminal);

        return () => {
          try {
            resizeObserver.disconnect();
            terminal.dispose();
          } catch (error) {
            logger.error(`Cleanup error [${id}]:`, error);
          }
        };
      }, []);

      useEffect(() => {
        const terminal = terminalRef.current!;

        // we render a transparent cursor in case the terminal is readonly
        terminal.options.theme = getTerminalTheme(readonly ? { cursor: '#00000000' } : {});

        terminal.options.disableStdin = readonly;
      }, [theme, readonly]);

      useImperativeHandle(ref, () => {
        return {
          reloadStyles: () => {
            const terminal = terminalRef.current;

            if (terminal) {
              terminal.options.theme = getTerminalTheme(readonly ? { cursor: '#00000000' } : {});
            }
          },
          getTerminal: () => {
            return terminalRef.current;
          },
        };
      }, [readonly]);

      const runAction = (action: (terminal: XTerm) => void) => {
        const terminal = terminalRef.current;

        if (terminal) {
          action(terminal);
        }
      };

      return (
        <ContextMenu.Root>
          <ContextMenu.Trigger asChild>
            <div className={className} ref={terminalElementRef} />
          </ContextMenu.Trigger>
          <ContextMenu.Portal>
            <ContextMenu.Content
              className="z-context-menu w-52 rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 p-1 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-98 dark:bg-bolt-elements-background-depth-2"
              style={{ zIndex: 998 }}
            >
              <TerminalMenuItem onSelect={() => runAction((terminal) => void copyTerminalSelection(terminal))}>
                <span className="i-ph:copy" aria-hidden="true" />
                Copy selection
              </TerminalMenuItem>
              <TerminalMenuItem
                disabled={readonly}
                onSelect={() => runAction((terminal) => void pasteToTerminal(terminal))}
              >
                <span className="i-ph:clipboard" aria-hidden="true" />
                Paste from clipboard
              </TerminalMenuItem>
              <ContextMenu.Separator className="my-1 h-px bg-bolt-elements-borderColor" />
              <TerminalMenuItem onSelect={() => runAction(selectAllTerminal)}>
                <span className="i-ph:cursor-text" aria-hidden="true" />
                Select all
              </TerminalMenuItem>
              <TerminalMenuItem disabled={readonly} onSelect={() => runAction(clearTerminal)}>
                <span className="i-ph:broom" aria-hidden="true" />
                Clear terminal
              </TerminalMenuItem>
            </ContextMenu.Content>
          </ContextMenu.Portal>
        </ContextMenu.Root>
      );
    },
  ),
);
