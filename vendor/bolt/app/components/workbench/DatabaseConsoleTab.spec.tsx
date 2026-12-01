import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DatabaseConsoleTab } from './DatabaseConsoleTab';

describe('DatabaseConsoleTab', () => {
  it('renders the real Supabase Studio URL inside the Apex tab', () => {
    render(<DatabaseConsoleTab />);

    expect(screen.getByTitle('Apex database console tab')).toHaveAttribute('src', 'http://localhost:54323/');
  });

  it('always offers an explicit external Studio link', () => {
    render(<DatabaseConsoleTab />);

    expect(screen.getByText('Open Studio')).toHaveAttribute('href', 'http://localhost:54323/');
  });
});
