// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { APEX_IDEAS, ApexIdeaPopover } from '~/components/chat/ApexIdeaPopover';

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );

  Element.prototype.hasPointerCapture ??= vi.fn(() => false);

  Element.prototype.setPointerCapture ??= vi.fn();

  Element.prototype.releasePointerCapture ??= vi.fn();

  Element.prototype.scrollIntoView ??= vi.fn();
});

afterEach(cleanup);

describe('ApexIdeaPopover', () => {
  it('groups curated ideas and returns the selected prompt', () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();

    render(<ApexIdeaPopover open onOpenChange={onOpenChange} onSelect={onSelect} />);

    expect(screen.getByText('Ideas for what Apex can build')).toBeTruthy();
    expect(screen.getByText('Production builds')).toBeTruthy();
    expect(screen.getByText('Cloud & connectors')).toBeTruthy();

    const first = APEX_IDEAS[0];
    fireEvent.click(screen.getByRole('button', { name: new RegExp(first.prompt.slice(0, 24), 'i') }));

    expect(onSelect).toHaveBeenCalledWith(first.prompt, expect.anything());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
