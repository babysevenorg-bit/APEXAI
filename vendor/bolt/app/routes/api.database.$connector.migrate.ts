import type { ActionFunctionArgs } from 'react-router';
import { databaseWriteResponse } from '~/lib/.server/database/route-helpers';
import { withSecurity } from '~/lib/security';

export const action = withSecurity(
  async ({ params, request }: ActionFunctionArgs) =>
    databaseWriteResponse(params.connector ?? '', request, 'migration'),
  { allowedMethods: ['POST'] },
);
