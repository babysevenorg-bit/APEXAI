import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { DatabaseViewerModal } from './DatabaseViewerModal';
import { closeDatabaseViewer, openDatabaseViewer } from '~/lib/stores/databaseViewer';

describe('DatabaseViewerModal', () => {
  beforeEach(() => {
    closeDatabaseViewer();
  });

  it('renders an iframe for the app-owned database viewer page', () => {
    openDatabaseViewer([
      { port: 5544, ready: true, baseUrl: 'https://abc123.local-credentialless.webcontainer-api.io/' },
    ]);

    render(<DatabaseViewerModal />);

    expect(screen.getByTitle('Apex database viewer')).toHaveAttribute(
      'src',
      'https://abc123.local-credentialless.webcontainer-api.io/_apex/db',
    );
  });

  it('does not render an iframe before a database preview is opened', () => {
    const { container } = render(<DatabaseViewerModal />);

    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.queryByText('Apex database viewer')).toBeNull();
  });
});
