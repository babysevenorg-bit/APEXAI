/*
 * Per-run MCP server for approved local CLI agents.
 *
 * Codex's host shell stays disabled. Opt-in runs connect to this localhost-only
 * server and use Apex's own project tools, which execute in the visible
 * WebContainer project and stream commands into Apex Terminal. Main forwards
 * each tool call to the renderer over IPC; no renderer-supplied command or
 * credential is accepted here.
 */

import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { AnySchema } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { BrowserWindow, ipcMain } from 'electron';
import { redactLocalAgentText } from '../../../app/lib/common/apexLocalAgentInvocation';
import { APEX_LOCAL_AGENT_TOOL_NAMES, projectToolDefinitions } from '../../../app/lib/runtime/projectMcp.shared';

const TOOL_TIMEOUT_MS = 320_000;
const TOOL_TEXT_LIMIT = 200_000;
const MCP_PATH = '/mcp';

type RendererToolResponse =
  | { id: string; ok: true; result: unknown }
  | { id: string; ok: false; error: string };

interface PendingToolCall {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
  signal?: AbortSignal;
  onAbort?: () => void;
  settle: (error?: Error, value?: unknown) => void;
}

const pendingToolCalls = new Map<string, PendingToolCall>();
let resultHandlerRegistered = false;

function ensureResultHandler() {
  if (resultHandlerRegistered) {
    return;
  }

  resultHandlerRegistered = true;
  ipcMain.handle('apex:agent-tool-result', (_event, response: RendererToolResponse) => {
    if (!response || typeof response.id !== 'string') {
      return;
    }

    const pending = pendingToolCalls.get(response.id);

    if (!pending) {
      return;
    }

    if (response.ok === true) {
      pending.settle(undefined, response.result);
    } else {
      pending.settle(new Error(typeof response.error === 'string' ? response.error : 'Apex tool call failed.'));
    }
  });
}

function invokeRendererTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
  const window = BrowserWindow.getAllWindows().find((candidate) => !candidate.isDestroyed());

  if (!window || window.webContents.isDestroyed()) {
    return Promise.reject(new Error('The Apex workbench is not ready for local agent tools.'));
  }

  const id = randomUUID();

  return new Promise<unknown>((resolve, reject) => {
    const pending: PendingToolCall = {
      resolve,
      reject,
      timer: undefined as unknown as NodeJS.Timeout,
      signal,
      settle: (error, value) => {
        clearTimeout(pending.timer);
        pending.signal?.removeEventListener('abort', pending.onAbort ?? (() => undefined));
        pendingToolCalls.delete(id);

        if (error) {
          pending.reject(error);
        } else {
          pending.resolve(value);
        }
      },
    };

    pending.timer = setTimeout(() => {
      pending.settle(new Error('The Apex workbench did not finish this tool call in time.'));
    }, TOOL_TIMEOUT_MS);
    pending.timer.unref?.();

    if (signal) {
      pending.onAbort = () => pending.settle(new Error('The local agent run was stopped.'));
      signal.addEventListener('abort', pending.onAbort, { once: true });
    }

    pendingToolCalls.set(id, pending);
    window.webContents.send('apex:agent-tool-request', { id, name, args });
  });
}

function redactToolResult(value: unknown, depth = 0): unknown {
  if (depth > 12) {
    return undefined;
  }

  if (typeof value === 'string') {
    return redactLocalAgentText(value).slice(0, TOOL_TEXT_LIMIT);
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactToolResult(item, depth + 1));
  }

  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(value)) {
      result[key] = redactToolResult(item, depth + 1);
    }

    return result;
  }

  return value;
}

async function toWebRequest(request: IncomingMessage): Promise<Request> {
  const host = request.headers.host ?? '127.0.0.1';
  const url = new URL(request.url ?? MCP_PATH, `http://${host}`);
  const headers = new Headers();

  for (const [name, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) {
      for (const entry of value) {
        headers.append(name, entry);
      }
    } else if (value) {
      headers.set(name, value);
    }
  }

  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }

  const method = request.method ?? 'GET';
  const body = chunks.length && method !== 'GET' && method !== 'HEAD' ? Buffer.concat(chunks) : undefined;

  return new Request(url, { method, headers, body });
}

async function sendWebResponse(response: ServerResponse, webResponse: Response) {
  response.statusCode = webResponse.status;

  webResponse.headers.forEach((value, name) => {
    response.setHeader(name, value);
  });

  if (!webResponse.body) {
    response.end();
    return;
  }

  response.end(Buffer.from(await webResponse.arrayBuffer()));
}

export interface ApexProjectMcpServer {
  url: string;
  close: () => Promise<void>;
}

/** Start a token-protected MCP endpoint for one approved local agent run. */
export async function startApexProjectMcpServer(): Promise<ApexProjectMcpServer> {
  ensureResultHandler();

  const token = randomUUID().replace(/-/g, '');
  const sessionId = randomUUID();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: () => sessionId,
    enableJsonResponse: true,
    maxRequestBodySize: 16 * 1024 * 1024,
  });
  const server = new McpServer({ name: 'apex-project', version: '1.0.0' });

  for (const name of APEX_LOCAL_AGENT_TOOL_NAMES) {
    const definition = projectToolDefinitions[name] as {
      description?: string;
      inputSchema?: AnySchema;
    };

    server.registerTool(name, definition, async (args: Record<string, unknown>, extra: { signal?: AbortSignal }) => {
      const result = await invokeRendererTool(name, args, extra.signal);

      return redactToolResult(result) as CallToolResult;
    });
  }

  await server.connect(transport);

  const httpServer = createServer(async (request, response) => {
    try {
      const webRequest = await toWebRequest(request);
      const url = new URL(webRequest.url);

      if (url.pathname !== MCP_PATH || url.searchParams.get('token') !== token) {
        response.statusCode = 404;
        response.end();
        return;
      }

      await sendWebResponse(response, await transport.handleRequest(webRequest));
    } catch (error) {
      if (!response.headersSent) {
        response.statusCode = 500;
      }

      response.end(error instanceof Error ? error.message : String(error));
    }
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(0, '127.0.0.1', () => {
      httpServer.off('error', reject);
      resolve();
    });
  });

  const address = httpServer.address();

  if (!address || typeof address === 'string') {
    await server.close();
    throw new Error('Apex could not start the local agent tool server.');
  }

  let closed = false;

  return {
    url: `http://127.0.0.1:${address.port}${MCP_PATH}?token=${token}`,
    async close() {
      if (closed) {
        return;
      }

      closed = true;
      httpServer.closeAllConnections?.();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));

      for (const [id, pending] of pendingToolCalls) {
        pending.settle(new Error('The local agent run ended before this tool call finished.'));
        pendingToolCalls.delete(id);
      }

      await server.close().catch(() => undefined);
    },
  };
}
