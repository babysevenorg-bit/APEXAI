// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApexActivityMonitor } from '~/components/chat/ApexActivityMonitor';
import { ApexEffortControl } from '~/components/chat/ApexEffortControl';
import type { AgentActivity } from '~/components/chat/toolActivity';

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

describe('ApexEffortControl', () => {
  it('changes the effort percentage through the battery popover', () => {
    const onChange = vi.fn();
    render(<ApexEffortControl value={40} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: /Agent effort 40%, Balanced/i }));
    fireEvent.change(screen.getByLabelText('Agent effort percent'), { target: { value: '92' } });

    expect(onChange).toHaveBeenCalledWith(92);
    expect(
      screen.getByText(
        'Behavior only: your selected model and approval rules stay unchanged. Applies to the next message.',
      ),
    ).toBeTruthy();
  });
});

describe('ApexActivityMonitor', () => {
  const activities: AgentActivity[] = [
    {
      id: 'run-1',
      toolName: 'project_run_command',
      source: 'tool',
      label: 'Started npm run dev',
      state: 'process-running',
      stillRunning: true,
    },
    {
      id: 'read-1',
      toolName: 'project_read_file',
      source: 'tool',
      label: 'Read src/app.tsx',
      state: 'done',
      stillRunning: false,
    },
  ];

  it('shows active and recent work with a still-running badge', () => {
    render(<ApexActivityMonitor activities={activities} isStreaming />);

    expect(screen.getByRole('button', { name: /Apex activity: 1 running/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Apex activity: 1 running/i }));

    expect(screen.getByText('Started npm run dev')).toBeTruthy();
    expect(screen.getByText('Read src/app.tsx')).toBeTruthy();
    expect(screen.getAllByText('Still running').length).toBeGreaterThan(0);
  });
});
