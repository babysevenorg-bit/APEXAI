import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { DatabaseConsoleTab } from './DatabaseConsoleTab';
import { workbenchStore } from '~/lib/stores/workbench';

describe('DatabaseConsoleTab', () => {
  beforeEach(() => {
    workbenchStore.previews.set([]);
  });

  it('renders the real preview inside the Apex tab', () => {
    workbenchStore.previews.set([
      { port: 5544, ready: true, baseUrl: 'https://abc123.local-credentialless.webcontainer-api.io/' },
    ]);

    render(<DatabaseConsoleTab />);

    expect(screen.getByTitle('Apex database console tab')).toHaveAttribute(
      'src',
      'https://abc123.local-credentialless.webcontainer-api.io/_apex/db',
    );
  });

  it('never invents a viewer URL before the sidecar is ready', () => {
    workbenchStore.previews.set([{ port: 5544, ready: false, baseUrl: 'https://abc123.example/' }]);

    const { container } = render(<DatabaseConsoleTab />);

    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.getByText('No database preview is ready yet.')).toBeInTheDocument();
  });
});
