import { databaseCredentialVault } from './credential-vault';
import { executeDatabaseWrite } from './execute';
import { ApiError, toApiErrorResponse } from '~/lib/.server/api/errors';
import { readJsonBody } from '~/lib/.server/api/read-body';
import {
  assertDatabaseWriteAllowed,
  isDatabaseConnectorId,
  isDatabaseOperation,
  isDatabaseProvider,
  redactDatabaseError,
  DATABASE_LIMITS,
  type DatabaseConnectorId,
  type DatabaseOperation,
} from '~/lib/common/databaseConnectors';

export const DATABASE_RESPONSE_HEADERS = { 'Cache-Control': 'no-store' } as const;

export function invalidConnectorResponse() {
  return Response.json({ error: 'Choose Neon or MongoDB.' }, { status: 400, headers: DATABASE_RESPONSE_HEADERS });
}

export function databaseErrorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return toApiErrorResponse(error);
  }

  return Response.json({ error: redactDatabaseError(error) }, { status: 400, headers: DATABASE_RESPONSE_HEADERS });
}

export function connectorStatusResponse(connectorParam: string) {
  if (!isDatabaseConnectorId(connectorParam)) {
    return invalidConnectorResponse();
  }

  return Response.json(
    { connector: connectorParam, status: databaseCredentialVault.status(connectorParam) },
    { headers: DATABASE_RESPONSE_HEADERS },
  );
}

export async function saveConnectorResponse(connectorParam: string, request: Request) {
  if (!isDatabaseConnectorId(connectorParam)) {
    return invalidConnectorResponse();
  }

  let body: Record<string, unknown>;

  try {
    body = await readJsonBody<Record<string, unknown>>(request, {
      maxBytes: DATABASE_LIMITS.MAX_SECRET_CHARS * 4,
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }

  try {
    const status = databaseCredentialVault.set(connectorParam, {
      ...(typeof body.connectionString === 'string' ? { connectionString: body.connectionString } : {}),
      ...(typeof body.apiKey === 'string' ? { apiKey: body.apiKey } : {}),
      ...(typeof body.projectId === 'string' ? { projectId: body.projectId } : {}),
      ...(typeof body.branchId === 'string' ? { branchId: body.branchId } : {}),
      ...(typeof body.appId === 'string' ? { appId: body.appId } : {}),
      ...(typeof body.baseUrl === 'string' ? { baseUrl: body.baseUrl } : {}),
    });

    return Response.json({ connector: connectorParam, status }, { headers: DATABASE_RESPONSE_HEADERS });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

export function deleteConnectorResponse(connectorParam: string) {
  if (!isDatabaseConnectorId(connectorParam)) {
    return invalidConnectorResponse();
  }

  databaseCredentialVault.delete(connectorParam);

  return Response.json(
    { connector: connectorParam, status: databaseCredentialVault.status(connectorParam) },
    { headers: DATABASE_RESPONSE_HEADERS },
  );
}

export async function databaseWriteResponse(
  connectorParam: string,
  request: Request,
  expectedOperation?: DatabaseOperation,
) {
  if (!isDatabaseConnectorId(connectorParam)) {
    return invalidConnectorResponse();
  }

  let body: Record<string, unknown>;

  try {
    body = await readJsonBody<Record<string, unknown>>(request, {
      maxBytes: DATABASE_LIMITS.MAX_SQL_CHARS * 2,
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }

  const provider = body.provider ?? connectorParam;

  if (!isDatabaseProvider(provider) || provider !== connectorParam) {
    return Response.json(
      { error: 'The action provider does not match the selected connector.' },
      { status: 400, headers: DATABASE_RESPONSE_HEADERS },
    );
  }

  const operation = body.operation ?? expectedOperation;

  if (!isDatabaseOperation(operation) || (expectedOperation && operation !== expectedOperation)) {
    return Response.json(
      { error: 'Unsupported database operation.' },
      { status: 400, headers: DATABASE_RESPONSE_HEADERS },
    );
  }

  try {
    assertDatabaseWriteAllowed({
      provider,
      operation,
      payload: typeof body.payload === 'string' ? body.payload : '',
      confirmDestructive: body.confirmDestructive === true,
    });

    const result = await executeDatabaseWrite(connectorParam, {
      provider,
      operation,
      payload: body.payload as string,
      confirmDestructive: body.confirmDestructive === true,
    });

    return Response.json(result, { headers: DATABASE_RESPONSE_HEADERS });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

export function isSupportedConnector(value: string): value is DatabaseConnectorId {
  return isDatabaseConnectorId(value);
}
