import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { DatabaseViewerModal } from './DatabaseViewerModal';
import { closeDatabaseViewer, openDatabaseViewer } from '~/lib/stores/databaseViewer';

describe('DatabaseViewerModal', () => {
  beforeEach(() => {
    closeDatabaseViewer();
  });

  it('renders an iframe for Supabase Studio', () => {
    openDatabaseViewer([]);

    render(<DatabaseViewerModal />);

    expect(screen.getByTitle('Apex database viewer')).toHaveAttribute('src', 'http://localhost:54323/');
  });

  it('does not render an iframe before the viewer is opened', () => {
    const { container } = render(<DatabaseViewerModal />);

    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.queryByText('Apex database viewer')).toBeNull();
  });
});
