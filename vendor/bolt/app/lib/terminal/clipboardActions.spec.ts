import { describe, expect, it, vi } from 'vitest';
import {
  clearTerminal,
  copyTerminalSelection,
  pasteToTerminal,
  selectAllTerminal,
  type ClipboardTerminal,
} from './clipboardActions';

function createTerminal(selection = 'selected output') {
  return {
    getSelection: vi.fn(() => selection),
    paste: vi.fn(),
    selectAll: vi.fn(),
    clear: vi.fn(),
    focus: vi.fn(),
  };
}

describe('terminal clipboard actions', () => {
  it('copies the current selection to the clipboard', async () => {
    const terminal = createTerminal();
    const writeText = vi.fn().mockResolvedValue(undefined);

    await expect(copyTerminalSelection(terminal as unknown as ClipboardTerminal, { writeText })).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('selected output');
  });

  it('does not write an empty selection', async () => {
    const terminal = createTerminal('');
    const writeText = vi.fn().mockResolvedValue(undefined);

    await expect(copyTerminalSelection(terminal as unknown as ClipboardTerminal, { writeText })).resolves.toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('pastes clipboard text into the terminal and focuses it', async () => {
    const terminal = createTerminal();
    const readText = vi.fn().mockResolvedValue('npm run dev');

    await expect(pasteToTerminal(terminal as unknown as ClipboardTerminal, { readText })).resolves.toBe(true);
    expect(readText).toHaveBeenCalledOnce();
    expect(terminal.paste).toHaveBeenCalledWith('npm run dev');
    expect(terminal.focus).toHaveBeenCalledOnce();
  });

  it('returns false when clipboard access is unavailable', async () => {
    const terminal = createTerminal();

    await expect(copyTerminalSelection(terminal as unknown as ClipboardTerminal, undefined)).resolves.toBe(false);
    await expect(pasteToTerminal(terminal as unknown as ClipboardTerminal, undefined)).resolves.toBe(false);
  });

  it('supports select all and clear', () => {
    const terminal = createTerminal();

    selectAllTerminal(terminal as unknown as ClipboardTerminal);
    clearTerminal(terminal as unknown as ClipboardTerminal);

    expect(terminal.selectAll).toHaveBeenCalledOnce();
    expect(terminal.clear).toHaveBeenCalledOnce();
    expect(terminal.focus).toHaveBeenCalledTimes(2);
  });
});
