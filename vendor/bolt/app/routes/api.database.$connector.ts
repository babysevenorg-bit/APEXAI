import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import {
  connectorStatusResponse,
  deleteConnectorResponse,
  saveConnectorResponse,
} from '~/lib/.server/database/route-helpers';
import { withSecurity } from '~/lib/security';

function connectorParam({ params }: ActionFunctionArgs | LoaderFunctionArgs): string {
  return params.connector ?? '';
}

export const loader = withSecurity(async (args: LoaderFunctionArgs) => connectorStatusResponse(connectorParam(args)), {
  allowedMethods: ['GET'],
});

export const action = withSecurity(
  async (args: ActionFunctionArgs) => {
    const connector = connectorParam(args);

    if (args.request.method === 'DELETE') {
      return deleteConnectorResponse(connector);
    }

    if (args.request.method === 'POST') {
      return saveConnectorResponse(connector, args.request);
    }

    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  },
  { allowedMethods: ['POST', 'DELETE'] },
);
