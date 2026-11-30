import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  callProjectMcpTool: vi.fn(),
  onRequest: vi.fn(),
  respond: vi.fn(),
}));

vi.mock('./projectMcp', () => ({ callProjectMcpTool: mocks.callProjectMcpTool }));

import { installApexAgentToolBridge } from './apexAgentToolBridge';

describe('installApexAgentToolBridge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.respond.mockResolvedValue(undefined);
    vi.stubGlobal('window', {
      apexAgentTools: {
        onRequest: mocks.onRequest,
        respond: mocks.respond,
      },
    });
  });

  it('registers once and forwards only curated Apex project tools', async () => {
    installApexAgentToolBridge();
    installApexAgentToolBridge();

    expect(mocks.onRequest).toHaveBeenCalledTimes(1);

    const handler = mocks.onRequest.mock.calls[0]?.[0] as (request: {
      id: string;
      name: string;
      args: Record<string, unknown>;
    }) => Promise<void>;

    const result = { content: [{ type: 'text', text: 'ok' }] };
    mocks.callProjectMcpTool.mockResolvedValue(result);

    await handler({ id: 'call-1', name: 'project_read_file', args: { path: 'package.json' } });
    expect(mocks.callProjectMcpTool).toHaveBeenCalledWith('project_read_file', { path: 'package.json' });
    expect(mocks.respond).toHaveBeenCalledWith({ id: 'call-1', ok: true, result });

    await handler({ id: 'call-2', name: 'apex_ask_question', args: {} });
    expect(mocks.callProjectMcpTool).toHaveBeenCalledTimes(1);
    expect(mocks.respond).toHaveBeenLastCalledWith({
      id: 'call-2',
      ok: false,
      error: 'Unknown Apex project tool: apex_ask_question',
    });
  });
});
