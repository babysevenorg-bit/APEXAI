import { isStepCount, simulateReadableStream, streamText, toUIMessageStream, type ToolSet } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { createAgentLoopTools } from './agent-loop';
import { normalizeBuildToolCall, repairBuildToolCall } from './project-tool-input';
import { toSafeStreamErrorMessage } from '~/lib/.server/api/errors';
import { projectToolDefinitions } from '~/lib/runtime/projectMcp.shared';

const patch = {
  path: '/home/project/tailwind.config.js',
  expectedRevision: 'a'.repeat(64),
  lineRange: { start: 1, end: 11 },
  newText: 'export default { content: [] };',
};

async function streamPatch(input: Record<string, unknown>) {
  const model = new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          {
            type: 'tool-call' as const,
            toolCallId: 'tailwind-edit',
            toolName: 'project_patch_file',
            input: JSON.stringify(input),
          },
          {
            type: 'finish' as const,
            finishReason: { unified: 'tool-calls' as const, raw: 'tool_calls' },
            usage: {
              inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
              outputTokens: { total: 1, text: 1, reasoning: 0 },
            },
          },
        ],
      }),
    }),
  });

  const result = await streamText({
    model,
    prompt: 'Update the Tailwind config.',
    toolChoice: 'required',
    tools: { project_patch_file: projectToolDefinitions.project_patch_file },
    repairToolCall: repairBuildToolCall,
  });

  const chunks = await Array.fromAsync(toUIMessageStream({ stream: result.stream, onError: toSafeStreamErrorMessage }));
  expect(model.doStreamCalls).toHaveLength(1);

  return chunks;
}

async function streamToolCall(toolName: string, input: Record<string, unknown>, tools: ToolSet) {
  const model = new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: 'tool-call' as const, toolCallId: 'repair', toolName, input: JSON.stringify(input) },
          {
            type: 'finish' as const,
            finishReason: { unified: 'tool-calls' as const, raw: 'tool_calls' },
            usage: {
              inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
              outputTokens: { total: 1, text: 1, reasoning: 0 },
            },
          },
        ],
      }),
    }),
  });

  const result = await streamText({
    model,
    prompt: 'Make a simple landing page.',
    tools,
    toolChoice: 'required',
    repairToolCall: repairBuildToolCall,
    stopWhen: isStepCount(1),
  });

  return Array.fromAsync(toUIMessageStream({ stream: result.stream, onError: toSafeStreamErrorMessage }));
}

describe('project patch call repair', () => {
  it('repairs the captured stringified range without changing its revision or replacement text', async () => {
    const chunks = await streamPatch({ ...patch, lineRange: '{start: 1, end: 11}' });

    expect(chunks.filter((chunk) => chunk.type.startsWith('tool-input'))).toEqual([
      expect.objectContaining({ type: 'tool-input-available', toolCallId: 'tailwind-edit', input: patch }),
    ]);
  });

  it.each([[1, 11], patch.lineRange].map((lineRange) => ({ lineRange })))(
    'repairs the reported $lineRange call with an extraneous replacementReason',
    async ({ lineRange }) => {
      const chunks = await streamPatch({ ...patch, lineRange, replacementReason: 'Update config' });

      expect(chunks.filter((chunk) => chunk.type.startsWith('tool-input'))).toEqual([
        expect.objectContaining({ type: 'tool-input-available', toolCallId: 'tailwind-edit', input: patch }),
      ]);
      expect(chunks.some((chunk) => chunk.type === 'tool-output-available')).toBe(false);
    },
  );

  it.each([
    { fields: { lineRange: [1, 11, 12] }, hint: 'positive integer start and end' },
    { fields: { lineRange: [0, 11] }, hint: 'positive integer start and end' },
    { fields: { lineRange: '{start: 1, start: 11}' }, hint: 'positive integer start and end' },
    { fields: { lineRange: [1, 11], expectedRevision: 'invalid' }, hint: 'Copy expectedRevision' },
    { fields: { unexpectedField: 'sensitive-value' }, hint: 'Remove fields outside the patch schema' },
  ])('returns a safe field-specific error when automatic repair would require guessing', async ({ fields, hint }) => {
    const chunks = await streamPatch({ ...patch, ...fields, replacementReason: 'sensitive-value' });
    const invalid = chunks.find((chunk) => chunk.type === 'tool-input-error');

    expect(chunks.some((chunk) => chunk.type === 'tool-input-available')).toBe(false);
    expect(invalid?.errorText).toContain(hint);
    expect(invalid?.errorText).not.toMatch(/sensitive-value|unexpectedField/);
  });
});

describe('small-model tool call repair', () => {
  it('maps a filename-style call to a supplied read tool', async () => {
    const chunks = await streamToolCall(
      'tailwind.config.js',
      {},
      { project_read_file: projectToolDefinitions.project_read_file },
    );

    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: 'tool-input-available',
        toolName: 'project_read_file',
        input: { path: 'tailwind.config.js' },
      }),
    );
  });

  it.each([
    {
      alias: 'read',
      target: 'project_read_file' as const,
      input: { path: 'src/App.tsx' },
      expected: { path: 'src/App.tsx' },
    },
    {
      alias: 'glob',
      target: 'project_list_paths' as const,
      input: { path: 'src' },
      expected: { path: 'src' },
    },
    {
      alias: 'grep',
      target: 'project_search_content' as const,
      input: { query: 'TODO' },
      expected: { query: 'TODO' },
    },
    {
      alias: 'shell',
      target: 'project_run_command' as const,
      input: { command: 'npm test', purpose: 'test' },
      expected: { command: 'npm test', purpose: 'test' },
    },
    {
      alias: 'webfetch',
      target: 'web_fetch' as const,
      input: { url: 'https://example.com/docs' },
      expected: { url: 'https://example.com/docs' },
    },
    {
      alias: 'image_search',
      target: 'web_image_search' as const,
      input: { query: 'open licensed mountain photo', limit: 3 },
      expected: { query: 'open licensed mountain photo', limit: 3 },
    },
  ])(
    'maps OpenCode-style $alias to $target without widening the tool set',
    async ({ alias, target, input, expected }) => {
      const chunks = await streamToolCall(alias, input, { [target]: projectToolDefinitions[target] });

      expect(chunks).toContainEqual(
        expect.objectContaining({
          type: 'tool-input-available',
          toolName: target,
          input: expected,
        }),
      );
      expect(chunks.some((chunk) => chunk.type === 'tool-input-error')).toBe(false);
    },
  );

  it('drops a model-supplied description field from strict project tool input', async () => {
    const chunks = await streamToolCall(
      'project_run_command',
      { command: 'npm run dev', purpose: 'run', description: 'Start the development server' },
      { project_run_command: projectToolDefinitions.project_run_command },
    );

    expect(chunks.some((chunk) => chunk.type === 'tool-input-error')).toBe(false);
    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: 'tool-input-available',
        input: { command: 'npm run dev', purpose: 'run' },
      }),
    );
  });

  it('maps raw source text in a filename-style call to a supplied write tool', async () => {
    const chunks = await streamText({
      model: new MockLanguageModelV4({
        doStream: async () => ({
          stream: simulateReadableStream({
            chunks: [
              {
                type: 'tool-call' as const,
                toolCallId: 'raw-write',
                toolName: 'src/App.tsx',
                input: 'export default function App() { return null; }',
              },
              {
                type: 'finish' as const,
                finishReason: { unified: 'tool-calls' as const, raw: 'tool_calls' },
                usage: {
                  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
                  outputTokens: { total: 1, text: 1, reasoning: 0 },
                },
              },
            ],
          }),
        }),
      }),
      prompt: 'Make a simple landing page.',
      tools: { project_write_file: projectToolDefinitions.project_write_file },
      toolChoice: 'required',
      repairToolCall: repairBuildToolCall,
      stopWhen: isStepCount(1),
    });

    const chunksOut = await Array.fromAsync(
      toUIMessageStream({ stream: chunks.stream, onError: toSafeStreamErrorMessage }),
    );

    expect(chunksOut).toContainEqual(
      expect.objectContaining({
        type: 'tool-input-available',
        toolName: 'project_write_file',
        input: {
          path: 'src/App.tsx',
          content: 'export default function App() { return null; }',
        },
      }),
    );
  });

  it('restores escaped line breaks in a recovered write call', () => {
    const normalized = normalizeBuildToolCall({
      toolName: 'project_write_file',
      input: {
        path: 'src/App.tsx',
        content: "import React from 'react'\\nexport default function App() { return null; }\\n",
      },
      availableToolNames: ['project_write_file'],
    });

    expect(normalized).toMatchObject({
      toolName: 'project_write_file',
      input: {
        path: 'src/App.tsx',
        content: "import React from 'react'\nexport default function App() { return null; }\n",
      },
    });
  });

  it('maps a legacy file artifact to a supplied write tool', async () => {
    const chunks = await streamToolCall(
      'boltArtifact',
      {
        content:
          '<boltAction type="file" filePath="src/App.tsx">export default function App() { return null; }</boltAction>',
      },
      { project_write_file: projectToolDefinitions.project_write_file },
    );

    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: 'tool-input-available',
        toolName: 'project_write_file',
        input: {
          path: 'src/App.tsx',
          content: 'export default function App() { return null; }',
        },
      }),
    );
  });

  it.each(['create_directory', 'mkdir', 'create_folder'])(
    'maps a %s call to the supplied directory tool',
    async (toolName) => {
      const chunks = await streamToolCall(
        toolName,
        { path: 'src/components/ui' },
        {
          project_create_directory: projectToolDefinitions.project_create_directory,
        },
      );

      expect(chunks.some((chunk) => chunk.type === 'tool-input-error')).toBe(false);
      expect(chunks).toContainEqual(
        expect.objectContaining({
          type: 'tool-input-available',
          toolName: 'project_create_directory',
          input: { path: 'src/components/ui' },
        }),
      );
    },
  );

  it('defaults recursive when a loose delete call targets a directory', async () => {
    const chunks = await streamToolCall(
      'delete_folder',
      { path: 'src/lib' },
      {
        project_delete_path: projectToolDefinitions.project_delete_path,
      },
    );

    expect(chunks.some((chunk) => chunk.type === 'tool-input-error')).toBe(false);
    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: 'tool-input-available',
        toolName: 'project_delete_path',
        input: { path: 'src/lib', recursive: true },
      }),
    );
  });

  it('repairs a loose plan shape without changing the requested goal', async () => {
    const loop = createAgentLoopTools([{ role: 'user', content: 'Make a simple landing page.' }], true, true);

    const chunks = await streamToolCall(
      'agent_plan',
      {
        goal: 'Make a simple landing page',
        steps: 'Inspect starter\nImplement landing page\nRun checks',
        criteria: ['Hero is visible', 'Checks pass'],
      },
      loop.tools,
    );

    expect(chunks.some((chunk) => chunk.type === 'tool-input-error')).toBe(false);
    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: 'tool-output-available',
        toolCallId: 'repair',
        output: {
          plan: {
            goal: 'Make a simple landing page',
            steps: ['Inspect starter', 'Implement landing page', 'Run checks'],
            criteria: [
              { id: 'criterion-1', description: 'Hero is visible' },
              { id: 'criterion-2', description: 'Checks pass' },
            ],
            requiresPreview: true,
          },
        },
      }),
    );
  });

  it('does not invent a capability for an undeclared tool', async () => {
    const chunks = await streamToolCall(
      'delete_everything',
      {},
      { project_read_file: projectToolDefinitions.project_read_file },
    );

    expect(chunks.some((chunk) => chunk.type === 'tool-input-available')).toBe(false);
    expect(chunks.some((chunk) => chunk.type === 'tool-input-error')).toBe(true);
  });
});
