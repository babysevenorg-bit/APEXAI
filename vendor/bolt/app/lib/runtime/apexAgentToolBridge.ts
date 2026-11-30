/*
 * Renderer half of the local-agent MCP bridge. Approved Codex runs call Apex's
 * own project tools over a per-run localhost MCP server in Electron main; main
 * forwards those calls here, where the visible WebContainer project lives.
 */

import { APEX_LOCAL_AGENT_TOOL_NAMES } from './projectMcp.shared';
import { redactLocalAgentText } from '~/lib/common/apexLocalAgentInvocation';

let installed = false;
let projectToolCaller: Promise<(typeof import('./projectMcp'))['callProjectMcpTool']> | undefined;

function getProjectToolCaller() {
  projectToolCaller ??= import('./projectMcp').then((module) => module.callProjectMcpTool);
  return projectToolCaller;
}

export function installApexAgentToolBridge() {
  if (installed || typeof window === 'undefined' || !window.apexAgentTools) {
    return;
  }

  installed = true;

  window.apexAgentTools.onRequest(async ({ id, name, args }) => {
    const respond = (response: Parameters<NonNullable<Window['apexAgentTools']>['respond']>[0]) => {
      void window.apexAgentTools?.respond(response).catch(() => undefined);
    };

    if (!APEX_LOCAL_AGENT_TOOL_NAMES.includes(name as (typeof APEX_LOCAL_AGENT_TOOL_NAMES)[number])) {
      respond({ id, ok: false, error: `Unknown Apex project tool: ${name}` });
      return;
    }

    try {
      const callProjectMcpTool = await getProjectToolCaller();
      const result = await callProjectMcpTool(name as (typeof APEX_LOCAL_AGENT_TOOL_NAMES)[number], args);

      respond({ id, ok: true, result });
    } catch (error) {
      respond({
        id,
        ok: false,
        error: redactLocalAgentText(error instanceof Error ? error.message : String(error)),
      });
    }
  });
}
