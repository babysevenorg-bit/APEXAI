import { asSchema, isStepCount, simulateReadableStream, streamText, toUIMessageStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import {
  APEX_DATABASE_QUERY_TOOL,
  APEX_DATABASE_SCHEMA_TOOL,
  APEX_ENABLE_LOCAL_DATABASE_TOOL,
  APEX_OPEN_DATABASE_VIEWER_TOOL,
  APEX_QUESTION_TOOL,
  APEX_SHELL_WATCH_TOOL,
  getProjectToolNames,
  projectToolDefinitions,
} from './projectMcp.shared';

describe('getProjectToolNames', () => {
  it('includes built-in web and image research tools when web search is enabled', () => {
    const tools = getProjectToolNames(true);

    expect(tools).toContain('web_search');
    expect(tools).toContain('web_fetch');
    expect(tools).toContain('web_image_search');
  });

  it('omits built-in web and image research tools when web search is disabled', () => {
    const tools = getProjectToolNames(false);

    expect(tools).not.toContain('web_search');
    expect(tools).not.toContain('web_fetch');
    expect(tools).not.toContain('web_image_search');
    expect(tools).toContain('project_read_file');
  });

  it('keeps every Apex-owned tool available', () => {
    const tools = getProjectToolNames(true);

    expect(tools).toContain('apex_start_expo_device_qr');
    expect(tools).toContain(APEX_SHELL_WATCH_TOOL);
    expect(tools).toContain(APEX_ENABLE_LOCAL_DATABASE_TOOL);
    expect(tools).toContain(APEX_OPEN_DATABASE_VIEWER_TOOL);
    expect(tools).toContain(APEX_DATABASE_SCHEMA_TOOL);
    expect(tools).toContain(APEX_DATABASE_QUERY_TOOL);
    expect(tools).toContain(APEX_QUESTION_TOOL);
  });
});

describe('project tool input validation', () => {
  it('accepts no arguments for the Apex local database tools', () => {
    for (const name of [APEX_ENABLE_LOCAL_DATABASE_TOOL, APEX_OPEN_DATABASE_VIEWER_TOOL] as const) {
      const schema = projectToolDefinitions[name].inputSchema;

      expect(schema.parse({})).toEqual({});
      expect(() => schema.parse({ path: 'src/App.tsx' })).toThrow();
      expect(projectToolDefinitions[name].description).toContain('Apex-only');
    }
  });

  it('validates the read-only database query tool input', () => {
    const schema = projectToolDefinitions[APEX_DATABASE_QUERY_TOOL].inputSchema;

    expect(schema.parse({ sql: 'SELECT * FROM apex_notes;' })).toEqual({ sql: 'SELECT * FROM apex_notes;' });
    expect(() => schema.parse({})).toThrow();
    expect(() => schema.parse({ sql: 'SELECT 1;', table: 'apex_notes' })).toThrow();
    expect(projectToolDefinitions[APEX_DATABASE_QUERY_TOOL].description).toContain('read-only');
    expect(projectToolDefinitions[APEX_DATABASE_SCHEMA_TOOL].description).toContain('Apex-only');
  });

  it('validates structured clarification question input', () => {
    const schema = projectToolDefinitions[APEX_QUESTION_TOOL].inputSchema;

    const input = {
      questions: [
        {
          header: 'Auth scope',
          question: 'Which flow?',
          options: [{ label: 'Email only', description: 'No password.', recommended: true }, { label: 'Passkey' }],
          multiple: false,
        },
      ],
    };

    expect(schema.parse(input)).toEqual(input);
    expect(() => schema.parse({ questions: [] })).toThrow();
    expect(() =>
      schema.parse({
        questions: [{ header: 'Auth scope', question: 'Which flow?', options: [{ label: 'Only option' }] }],
      }),
    ).toThrow();
    expect(projectToolDefinitions[APEX_QUESTION_TOOL].description).toContain('recommended');
  });

  it('publishes the numbered edit arguments as required top-level schema fields', async () => {
    const schema = await asSchema(projectToolDefinitions.project_replace_lines.inputSchema).jsonSchema;

    expect(schema.required).toEqual(['path', 'startLine', 'endLine', 'expectedRevision', 'newText']);
    expect(schema.properties).not.toHaveProperty('lineRange');
  });

  it('reports invalid input to the model and allows a corrected call within the same stream', async () => {
    const model = new MockLanguageModelV4({
      doStream: async (params) => {
        const isRetry = params.prompt.some((message) => message.role === 'tool');

        return {
          stream: simulateReadableStream({
            chunks: [
              {
                type: 'tool-call' as const,
                toolCallId: isRetry ? 'corrected' : 'invalid',
                toolName: 'project_read_file',
                input: isRetry ? '{"path":"src/App.tsx"}' : '{"file":"src/App.tsx"}',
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
        };
      },
    });

    const result = await streamText({
      model,
      prompt: 'Read src/App.tsx.',
      tools: { project_read_file: projectToolDefinitions.project_read_file },
      stopWhen: isStepCount(2),
    });

    const chunks = await Array.fromAsync(toUIMessageStream({ stream: result.stream }));

    expect(model.doStreamCalls).toHaveLength(2);
    expect(chunks.filter((chunk) => chunk.type === 'tool-input-available')).toEqual([
      expect.objectContaining({ toolCallId: 'corrected', input: { path: 'src/App.tsx' } }),
    ]);
    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: 'tool-input-error',
        toolCallId: 'invalid',
        errorText: expect.stringContaining('path'),
      }),
    );
  });
});
