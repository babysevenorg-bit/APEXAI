import { databaseApiFetch } from '~/lib/services/databaseApi';
import { setDatabaseConnectorStatus } from '~/lib/stores/databaseConnectors';
import { githubConnectionStore } from '~/lib/stores/githubConnection';
import { gitlabConnection, gitlabConnectionStore } from '~/lib/stores/gitlabConnection';
import { useMCPStore } from '~/lib/stores/mcp';
import { netlifyConnection, updateNetlifyConnection } from '~/lib/stores/netlify';
import { checkSupabaseServerCredential, supabaseConnection, updateSupabaseConnection } from '~/lib/stores/supabase';
import { updateVercelConnection, vercelConnection } from '~/lib/stores/vercel';
import type { NetlifyUser } from '~/types/netlify';
import type { SupabaseStats, SupabaseUser } from '~/types/supabase';
import type { VercelUser, VercelUserResponse } from '~/types/vercel';

export type ConnectorActivationId =
  'github' | 'gitlab' | 'vercel' | 'netlify' | 'supabase' | 'neon' | 'mongodb' | 'browserUseCloud';

// Browser Use Cloud MCP server configuration
const BROWSER_USE_SERVER = 'browser-use-cloud';
const BROWSER_USE_URL = 'https://api.browser-use.com/v3/mcp';
const BROWSER_USE_KEY_HEADER = 'X-Browser-Use-API-Key';
const BROWSER_USE_KEY_PREFIX = 'bu_';

interface SupabaseConnectionResponse {
  error?: string;
  user?: SupabaseUser;
  stats?: SupabaseStats;
}

async function ensureServerCredential(endpoint: string) {
  const response = await fetch(endpoint);

  if (!response.ok) {
    throw new Error(`No valid API key is configured. Add a key to enable this connector.`);
  }
}

interface DatabaseStatusResponse {
  status?: {
    configured?: boolean;
    source?: 'user' | 'apex' | null;
    maskedConnectionString?: string;
    maskedApiKey?: string;
    metadata?: Record<string, string>;
    updatedAt?: string;
  };
  error?: string;
}

/**
 * Only the masked status returned by the server is kept in renderer state. The
 * entered secret is posted once and discarded as soon as this call resolves.
 */
async function activateDatabaseConnector(connector: 'neon' | 'mongodb', enteredSecret: string) {
  const label = connector === 'neon' ? 'Neon' : 'MongoDB';
  const secret = enteredSecret.trim();
  const endpoint = `/database/${connector}`;

  if (!secret) {
    const response = await databaseApiFetch(endpoint);

    if (!response.ok) {
      throw new Error(`No ${label} credential is configured. Add one to enable this connector.`);
    }

    const data = (await response.json()) as DatabaseStatusResponse;

    if (!data.status?.configured) {
      throw new Error(`No ${label} credential is configured. Add one to enable this connector.`);
    }

    setDatabaseConnectorStatus(connector, data.status);

    return;
  }

  const field = /^(?:postgres(?:ql)?|mongodb(?:\+srv)?):\/\//i.test(secret) ? 'connectionString' : 'apiKey';

  const response = await databaseApiFetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ [field]: secret }),
  });

  const data = (await response.json()) as DatabaseStatusResponse;

  if (!response.ok || !data.status?.configured) {
    throw new Error(data.error || `${label} rejected this credential. Check it and try again.`);
  }

  setDatabaseConnectorStatus(connector, data.status);
}

export async function activateConnector(connector: ConnectorActivationId, enteredApiKey = '') {
  const apiKey = enteredApiKey.trim();

  switch (connector) {
    case 'github': {
      const connection = githubConnectionStore.get();
      const token = apiKey || connection.token;

      if (token) {
        await githubConnectionStore.connect(token, connection.metadata?.tokenType || 'classic');
      } else {
        await ensureServerCredential('/api/github-user');
      }

      return;
    }

    case 'gitlab': {
      const connection = gitlabConnection.get();
      const token = apiKey || connection.token;

      if (!token) {
        throw new Error('Enter a GitLab personal access token to enable this connector.');
      }

      const result = await gitlabConnectionStore.connect(token, connection.gitlabUrl || 'https://gitlab.com');

      if (!result.success) {
        throw new Error(result.error || 'GitLab rejected this token. Check it and try again.');
      }

      return;
    }

    case 'vercel': {
      const token = apiKey || vercelConnection.get().token;

      if (!token) {
        await ensureServerCredential('/api/vercel-user');

        return;
      }

      const response = await fetch('https://api.vercel.com/v2/user', {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`Vercel rejected this token (${response.status}). Check it and try again.`);
      }

      const data = (await response.json()) as VercelUserResponse;

      // Normalize the response - Vercel API can return user nested or at root level
      const user: VercelUser = data.user
        ? data.user
        : {
            id: data.id!,
            username: data.username!,
            email: data.email!,
            name: data.name!,
            avatar: data.avatar,
          };

      updateVercelConnection({ user, token });

      return;
    }

    case 'netlify': {
      const token = apiKey || netlifyConnection.get().token;

      if (!token) {
        await ensureServerCredential('/api/netlify-user');

        return;
      }

      const response = await fetch('https://api.netlify.com/api/v1/user', {
        headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'ApexBySpyroCompanies/1.0' },
      });

      if (!response.ok) {
        throw new Error(`Netlify rejected this token (${response.status}). Check it and try again.`);
      }

      const user = (await response.json()) as NetlifyUser;
      updateNetlifyConnection({ user, token });

      return;
    }

    case 'supabase': {
      const token = apiKey || supabaseConnection.get().token || import.meta.env?.VITE_SUPABASE_ACCESS_TOKEN;

      if (!token) {
        if (!(await checkSupabaseServerCredential())) {
          throw new Error('No valid API key is configured. Add a key to enable this connector.');
        }

        return;
      }

      const response = await fetch('/api/supabase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });

      const data = (await response.json()) as SupabaseConnectionResponse;

      if (!response.ok) {
        throw new Error(data.error || 'Supabase rejected this token. Check it and try again.');
      }

      updateSupabaseConnection({ user: data.user, stats: data.stats, token });

      return;
    }

    case 'neon':
    case 'mongodb': {
      await activateDatabaseConnector(connector, apiKey);
      return;
    }

    case 'browserUseCloud': {
      const store = useMCPStore.getState();
      const currentServer = store.settings.mcpConfig.mcpServers[BROWSER_USE_SERVER];

      const storedKey =
        currentServer && 'headers' in currentServer ? currentServer.headers?.[BROWSER_USE_KEY_HEADER] : '';

      const key = apiKey || storedKey || '';

      if (!key) {
        throw new Error('Enter a Browser Use API key to enable this connector.');
      }

      if (!key.startsWith(BROWSER_USE_KEY_PREFIX)) {
        throw new Error(`Browser Use API keys start with "${BROWSER_USE_KEY_PREFIX}".`);
      }

      const updatedSettings = {
        ...store.settings,
        mcpConfig: {
          ...store.settings.mcpConfig,
          mcpServers: {
            ...store.settings.mcpConfig.mcpServers,
            [BROWSER_USE_SERVER]: {
              type: 'streamable-http' as const,
              url: BROWSER_USE_URL,
              headers: { [BROWSER_USE_KEY_HEADER]: key },
            },
          },
        },
      };

      await store.updateSettings(updatedSettings);

      if (useMCPStore.getState().serverTools[BROWSER_USE_SERVER]?.status !== 'available') {
        await store.updateSettings(store.settings);
        throw new Error('Browser Use could not validate this API key. The connector is still off.');
      }

      return;
    }
  }
}
