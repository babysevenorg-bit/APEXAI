import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  databaseApiFetch: vi.fn(),
  setDatabaseConnectorStatus: vi.fn(),
  updateSettings: vi.fn(),
  mcp: {
    settings: { mcpConfig: { mcpServers: {} } },
    serverTools: {},
  },
}));

vi.mock('~/lib/services/databaseApi', () => ({ databaseApiFetch: mocks.databaseApiFetch }));
vi.mock('~/lib/stores/databaseConnectors', () => ({
  setDatabaseConnectorStatus: mocks.setDatabaseConnectorStatus,
}));
vi.mock('~/lib/stores/githubConnection', () => ({
  githubConnectionStore: { get: () => ({ token: '', tokenType: 'classic' }), connect: vi.fn() },
}));
vi.mock('~/lib/stores/gitlabConnection', () => ({
  gitlabConnection: { get: () => ({ token: '', gitlabUrl: 'https://gitlab.com' }) },
  gitlabConnectionStore: { connect: vi.fn() },
}));
vi.mock('~/lib/stores/vercel', () => ({
  vercelConnection: { get: () => ({ token: '' }) },
  updateVercelConnection: vi.fn(),
}));
vi.mock('~/lib/stores/netlify', () => ({
  netlifyConnection: { get: () => ({ token: '' }) },
  updateNetlifyConnection: vi.fn(),
}));
vi.mock('~/lib/stores/supabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/lib/stores/supabase')>()),
  supabaseConnection: { get: () => ({ token: '' }) },
  updateSupabaseConnection: vi.fn(),
}));
vi.mock('~/lib/stores/mcp', () => ({
  useMCPStore: { getState: () => ({ ...mocks.mcp, updateSettings: mocks.updateSettings }) },
}));

import { activateConnector } from './connectorActivation';

const maskedStatus = {
  configured: true,
  source: 'user',
  maskedConnectionString: 'postgresql://user:••••@db.example.test/app',
  maskedApiKey: 'napi-1••••890',
  metadata: { host: 'db.example.test', database: 'app' },
  updatedAt: '2026-01-01T00:00:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('database connector activation', () => {
  it('posts a entered secret once and keeps only the masked server status', async () => {
    const raw = 'postgresql://user:raw-secret@db.example.test/app?key=raw-key';

    mocks.databaseApiFetch.mockResolvedValue(
      Response.json({ status: maskedStatus, connectionString: raw, apiKey: 'raw-key' }),
    );

    await activateConnector('neon', raw);

    expect(mocks.databaseApiFetch).toHaveBeenCalledTimes(1);
    expect(mocks.databaseApiFetch).toHaveBeenCalledWith('/database/neon', expect.objectContaining({ method: 'POST' }));

    const init = mocks.databaseApiFetch.mock.calls[0][1] as { body: string };
    expect(JSON.parse(init.body)).toEqual({ connectionString: raw });

    expect(mocks.setDatabaseConnectorStatus).toHaveBeenCalledWith('neon', maskedStatus);
    expect(JSON.stringify(mocks.setDatabaseConnectorStatus.mock.calls[0][1])).not.toContain(raw);
    expect(JSON.stringify(mocks.setDatabaseConnectorStatus.mock.calls[0][1])).not.toContain('raw-key');
  });

  it('uses stored server credentials without a renderer-side secret', async () => {
    mocks.databaseApiFetch.mockResolvedValue(Response.json({ status: maskedStatus }));

    await activateConnector('mongodb');

    expect(mocks.databaseApiFetch).toHaveBeenCalledWith('/database/mongodb');
    expect(mocks.setDatabaseConnectorStatus).toHaveBeenCalledWith('mongodb', maskedStatus);
  });

  it('rejects a connector whose server credential is missing', async () => {
    mocks.databaseApiFetch.mockResolvedValue(Response.json({ status: { configured: false, source: null } }));

    await expect(activateConnector('mongodb')).rejects.toThrow('No MongoDB credential is configured');
    expect(mocks.setDatabaseConnectorStatus).not.toHaveBeenCalled();
  });
});
