import type { Terminal as XTerm } from '@xterm/xterm';

export type ClipboardTerminal = Pick<XTerm, 'getSelection' | 'paste' | 'selectAll' | 'clear' | 'focus'>;

export interface ClipboardLike {
  readText?: () => Promise<string>;
  writeText?: (text: string) => Promise<void>;
}

function getClipboard(): ClipboardLike | undefined {
  if (typeof navigator === 'undefined') {
    return undefined;
  }

  return navigator.clipboard as ClipboardLike | undefined;
}

export async function copyTerminalSelection(
  terminal: ClipboardTerminal,
  clipboard: ClipboardLike | undefined = getClipboard(),
): Promise<boolean> {
  const selection = terminal.getSelection();

  if (!selection || !clipboard?.writeText) {
    return false;
  }

  try {
    await clipboard.writeText(selection);
    return true;
  } catch {
    return false;
  }
}

export async function pasteToTerminal(
  terminal: ClipboardTerminal,
  clipboard: ClipboardLike | undefined = getClipboard(),
): Promise<boolean> {
  if (!clipboard?.readText) {
    return false;
  }

  try {
    const text = await clipboard.readText();

    if (!text) {
      return false;
    }

    terminal.paste(text);
    terminal.focus();

    return true;
  } catch {
    return false;
  }
}

export function selectAllTerminal(terminal: ClipboardTerminal) {
  terminal.selectAll();
  terminal.focus();
}

export function clearTerminal(terminal: ClipboardTerminal) {
  terminal.clear();
  terminal.focus();
}
