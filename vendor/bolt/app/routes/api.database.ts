import type { LoaderFunctionArgs } from 'react-router';
import { allDatabaseConnectorStatuses } from '~/lib/.server/database/credential-vault';
import { DATABASE_RESPONSE_HEADERS } from '~/lib/.server/database/route-helpers';
import { withSecurity } from '~/lib/security';

export const loader = withSecurity(
  async (_args: LoaderFunctionArgs) => {
    return Response.json({ connectors: allDatabaseConnectorStatuses() }, { headers: DATABASE_RESPONSE_HEADERS });
  },
  { allowedMethods: ['GET'] },
);
