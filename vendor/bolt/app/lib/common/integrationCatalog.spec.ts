import { describe, expect, it } from 'vitest';
import {
  CONNECTABLE_INTEGRATIONS,
  connectableIntegrationsByCategory,
  connectableIntegrationsForPhase,
} from './integrationCatalog';

describe('connectable integration catalog', () => {
  it('has unique IDs and public documentation for every entry', () => {
    const ids = CONNECTABLE_INTEGRATIONS.map((integration) => integration.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('google-drive');
    expect(ids).toContain('onedrive');
    expect(ids).toContain('slack');
    expect(ids).toContain('telegram');

    for (const integration of CONNECTABLE_INTEGRATIONS) {
      expect(integration.docsUrl).toMatch(/^https:\/\//);
      expect(integration.summary.length).toBeGreaterThan(20);
      expect(integration.capabilities.length).toBeGreaterThan(0);
    }
  });

  it('uses narrow Google Drive scopes and warns about risky scopes', () => {
    const drive = CONNECTABLE_INTEGRATIONS.find((integration) => integration.id === 'google-drive');
    const gmail = CONNECTABLE_INTEGRATIONS.find((integration) => integration.id === 'gmail-send');
    const baileys = CONNECTABLE_INTEGRATIONS.find((integration) => integration.id === 'whatsapp-baileys');

    expect(drive?.scopes).toContain('https://www.googleapis.com/auth/drive.file');
    expect(drive?.scopes).not.toContain('https://www.googleapis.com/auth/drive');
    expect(gmail?.scopes).toEqual(['https://www.googleapis.com/auth/gmail.send']);
    expect(baileys?.status).toBe('not-recommended');
    expect(baileys?.caution).toMatch(/ToS|ban/);
  });

  it('groups entries and exposes first-phase connector value', () => {
    const groups = connectableIntegrationsByCategory();

    expect(groups['cloud-storage'].map((integration) => integration.id)).toEqual(['google-drive', 'onedrive']);
    expect(connectableIntegrationsForPhase(1).map((integration) => integration.id)).toEqual([
      'google-drive',
      'onedrive',
    ]);
  });

  it('contains no credential material', () => {
    const serialized = JSON.stringify(CONNECTABLE_INTEGRATIONS);

    expect(serialized).not.toMatch(/nvapi-[A-Za-z0-9_-]+/);
    expect(serialized).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
    expect(serialized).not.toMatch(/ghp_[A-Za-z0-9]{20,}/);
    expect(serialized).not.toMatch(/ya29\.[A-Za-z0-9_-]+/);
  });
});
