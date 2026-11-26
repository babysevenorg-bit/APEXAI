import { describe, expect, it } from 'vitest';
import { DEFAULT_TAB_CONFIG, TAB_DESCRIPTIONS, TAB_ICONS, TAB_LABELS } from './constants';
import { TAB_LABELS as SHARED_TAB_LABELS } from './types';

describe('local database settings tab', () => {
  it('is a visible user tab in the settings home grid', () => {
    const config = DEFAULT_TAB_CONFIG.find((tab) => tab.id === 'local-database');

    expect(config).toMatchObject({ id: 'local-database', visible: true, window: 'user' });
  });

  it('has consistent labels, descriptions and icons everywhere', () => {
    expect(TAB_LABELS['local-database']).toBe('Database Console');
    expect(SHARED_TAB_LABELS['local-database']).toBe('Database Console');
    expect(TAB_DESCRIPTIONS['local-database']).toContain('PGlite');
    expect(TAB_ICONS['local-database']).toBeDefined();
  });
});
