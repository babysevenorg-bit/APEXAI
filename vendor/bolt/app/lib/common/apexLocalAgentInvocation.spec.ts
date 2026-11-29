import { describe, expect, it } from 'vitest';
import { GEMINI_CLI_AGENT_SETTINGS, buildLocalAgentInvocation, localAgentTask } from './apexLocalAgentInvocation';

describe('Apex local agent invocation', () => {
  it('keeps the visible starter template authoritative and forbids terminal work', () => {
    const task = localAgentTask('Add an OTP screen');

    expect(task).toContain('starter template they chose');
    expect(task).toContain('edit them directly with your file-editing tool');
    expect(task).toContain('Do not use shell commands');
    expect(task).toContain('Keep the existing stack');
    expect(task).toContain('Add an OTP screen');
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
