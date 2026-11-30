import { describe, expect, it } from 'vitest';
import {
  GEMINI_CLI_AGENT_SETTINGS,
  buildLocalAgentInvocation,
  buildWorkspaceSnapshot,
  localAgentTask,
} from './apexLocalAgentInvocation';

describe('Apex local agent invocation', () => {
  it('keeps the visible starter template authoritative and forbids terminal work', () => {
    const task = localAgentTask('Add an OTP screen');

    expect(task).toContain('starter template they chose');
    expect(task).toContain('edit them directly with your file-editing tool');
    expect(task).toContain('Do not use shell commands');
    expect(task).toContain('Keep the existing stack');
    expect(task).toContain('<apex_rulebook>');
    expect(task).toContain('DESIGN.md is part of the Apex file view');
    expect(task).toContain('User task:\nAdd an OTP screen');
  });

  it('runs Codex with shell execution disabled and the task on stdin', () => {
    const invocation = buildLocalAgentInvocation('codex', '/tmp/apex-template', 'Build the dashboard');

    expect(invocation.args).toEqual([
      'exec',
      '--approve-for-me',
      '--skip-git-repo-check',
      '--ephemeral',
      '--color',
      'never',
      '--json',
      '-c',
      'features.shell_tool=false',
      '-C',
      '/tmp/apex-template',
      '-',
    ]);
    expect(invocation.stdin).toBe(invocation.task);
    expect(invocation.args).not.toContain('--sandbox');
    expect(invocation.args.join(' ')).not.toMatch(/dangerously|shell_tool=true/);
  });

  it('routes opted-in Codex runs through Apex project tools without a host shell', () => {
    const invocation = buildLocalAgentInvocation(
      'codex',
      '/tmp/apex-codex-scratch',
      'Start the Expo app and run the checks',
      undefined,
      {
        useApexTools: true,
        apexMcpUrl: 'http://127.0.0.1:43127/mcp?token=test',
      },
    );

    expect(invocation.args).toEqual([
      'exec',
      '--approve-for-me',
      '--skip-git-repo-check',
      '--ephemeral',
      '--color',
      'never',
      '--json',
      '-c',
      'features.shell_tool=false',
      '-c',
      'mcp_servers.apex.url="http://127.0.0.1:43127/mcp?token=test"',
      '-c',
      'mcp_servers.apex.required=true',
      '-C',
      '/tmp/apex-codex-scratch',
      '-',
    ]);
    expect(invocation.args.join(' ')).not.toMatch(/shell_tool=true|sandbox_mode|danger-full-access/);
    expect(invocation.task).toContain('Apex approved task with full Apex project tools');
    expect(invocation.task).toContain('Use the MCP tools exposed by the "apex" server');
    expect(invocation.task).toContain('Apex Terminal');
    expect(invocation.task).toContain('<apex_rulebook>');
    expect(invocation.task).toContain('Use project_read_file to inspect DESIGN.md');
    expect(invocation.task).not.toContain('Apex project snapshot');
    expect(invocation.task).not.toContain('DESIGN.md is part of the Apex file view');
  });

  it('gives Codex a redacted file snapshot because shell reads are disabled', () => {
    const invocation = buildLocalAgentInvocation('codex', '/tmp/apex-template', 'What are we building?', {
      'package.json': '{"name":"glass-launch"}',
      'app/index.tsx': 'export default function Home() { return null; }',
      'lib/secrets.ts': 'const key = "nvapi-TESTTESTTESTTEST";',
    });

    expect(invocation.stdin).toBe(invocation.task);
    expect(invocation.task).toContain('Apex project snapshot');
    expect(invocation.task).toContain('Use this snapshot to inspect the project without shell commands');
    expect(invocation.task).toContain('app/index.tsx');
    expect(invocation.task).toContain('glass-launch');
    expect(invocation.task).not.toMatch(/nvapi-[A-Za-z0-9_-]{8,}/);
  });

  it('caps oversized snapshots without losing the file listing', () => {
    const files = Object.fromEntries(
      Array.from({ length: 200 }, (_, index) => [`src/file-${index}.ts`, `export const value = ${index};`]),
    );

    const snapshot = buildWorkspaceSnapshot(files);

    expect(snapshot).toContain('src/file-0.ts');
    expect(snapshot).toContain('src/file-199.ts');
    expect(snapshot).toContain('omitted from this snapshot');
  });

  it('does not bloat other agents with the Codex snapshot', () => {
    const invocation = buildLocalAgentInvocation(
      'claude-code',
      '/tmp/apex-template',
      'Polish onboarding',
      {
        'package.json': '{"name":"glass-launch"}',
      },
      { useApexTools: true },
    );

    expect(invocation.task).not.toContain('Apex project snapshot');
    expect(invocation.task).toContain('Do not use shell commands');
  });

  it('restricts Claude Code to file tools in the mirrored workspace', () => {
    const invocation = buildLocalAgentInvocation('claude-code', '/tmp/apex-template', 'Polish onboarding');

    expect(invocation.args.slice(0, 2)).toEqual(['-p', invocation.task]);
    expect(invocation.args).toContain('--tools');
    expect(invocation.args).toContain('Read,Write,Edit,Glob,Grep');
    expect(invocation.args).toContain('--permission-mode');
    expect(invocation.args).toContain('acceptEdits');
    expect(invocation.args.join(' ')).not.toMatch(/Bash|dangerously-skip-permissions|yolo/);
  });

  it('restricts Gemini CLI to file tools through ignored workspace settings', () => {
    const invocation = buildLocalAgentInvocation('gemini-cli', '/tmp/apex-template', 'Add glass login');
    const settings = JSON.parse(GEMINI_CLI_AGENT_SETTINGS) as { tools: { core: string[] } };

    expect(invocation.args.slice(0, 2)).toEqual(['-p', invocation.task]);
    expect(invocation.args).toContain('--approval-mode');
    expect(invocation.args).toContain('auto_edit');
    expect(settings.tools.core).toContain('write_file');
    expect(settings.tools.core).toContain('replace');
    expect(settings.tools.core).not.toContain('run_shell_command');
  });
});
