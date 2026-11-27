// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApexQuestionDialog } from '~/components/chat/ApexQuestionDialog';
import type { ApexQuestion } from '~/lib/common/apexQuestion';
import type { PendingApexQuestion } from '~/lib/stores/apexQuestion';

function question(header: string, recommended = 'Apex default'): ApexQuestion {
  return {
    header,
    question: `Choose ${header}`,
    multiple: false,
    options: [
      { label: recommended, description: '', recommended: true },
      { label: 'Other', description: '', recommended: false },
    ],
  };
}

function request(questions: ApexQuestion[]): PendingApexQuestion {
  return { toolCallId: 'streamed-call', generation: 1, questions };
}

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

describe('ApexQuestionDialog', () => {
  it('adds answers when streamed questions grow without losing user edits', () => {
    const onSubmit = vi.fn();
    const onDismiss = vi.fn();
    const initial = request([question('Stack'), question('Style')]);

    const { rerender } = render(<ApexQuestionDialog request={initial} onSubmit={onSubmit} onDismiss={onDismiss} />);

    fireEvent.change(screen.getByLabelText('Stack custom answer'), { target: { value: 'Use Remix' } });

    rerender(
      <ApexQuestionDialog
        request={request([question('Stack'), question('Style'), question('Database')])}
        onSubmit={onSubmit}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByText('3. Database')).toBeTruthy();
    expect(screen.getAllByRole('radio', { checked: true })).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: 'Use these answers' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);

    const answers = onSubmit.mock.calls[0][0];
    expect(answers).toHaveLength(3);
    expect(answers[0].freeform).toBe('Use Remix');
    expect(answers[2].selected).toEqual(['Apex default']);
  });
});
