import type { LocalAgentId } from './apexLocalAgents';

/**
 * Apex-owned prompt and CLI arguments for optional local coding agents.
 *
 * External agents are helpers inside a mirrored workspace. They must change
 * project files directly with their own file tools and return review-first
 * diffs to Apex. Shell tools are disabled where the CLI supports it so the run
 * cannot drift into a terminal workflow or start a competing preview server.
 */
export const APEX_LOCAL_AGENT_TASK_PREFIX = `Apex approved task. The current directory is the user's visible Apex project, including the starter template they chose. Treat those files as authoritative; edit them directly with your file-editing tool and keep every change reviewable.\n\nDo not use shell commands. Do not list files with shell commands, do not run a server, and do not start a preview. Apex owns the file tree, preview, and terminal surface. If the directory is empty, create the project from scratch here with file edits instead of asking what to build. Keep the existing stack unless the user asks to change it.\n\nUser task:`;

/** Gemini CLI has no per-run CLI flag for its built-in tool allowlist. */
export const GEMINI_CLI_AGENT_SETTINGS = JSON.stringify({
  tools: {
    core: ['glob', 'grep_search', 'list_directory', 'read_file', 'read_many_files', 'replace', 'write_file'],
  },
});

export interface LocalAgentInvocation {
  args: string[];
  stdin: string;
  task: string;
}

export function localAgentTask(prompt: string): string {
  return `${APEX_LOCAL_AGENT_TASK_PREFIX}\n${prompt.trim()}`;
}

export function buildLocalAgentInvocation(agent: LocalAgentId, cwd: string, prompt: string): LocalAgentInvocation {
  const task = localAgentTask(prompt);

  if (agent === 'codex') {
    return {
      /*
       * `-` reads the task from stdin. Shell execution is off: file_change
       * events are the only way Codex can alter the mirrored project.
       */
      args: [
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
        cwd,
        '-',
      ],
      stdin: task,
      task,
    };
  }

  if (agent === 'claude-code') {
    return {
      // Restrict built-in tools to file work; no shell, web, or MCP tools.
      args: [
        '-p',
        task,
        '--tools',
        'Read,Write,Edit,Glob,Grep',
        '--permission-mode',
        'acceptEdits',
        '--disallowedTools',
        'mcp__*',
      ],
      stdin: '',
      task,
    };
  }

  return {
    /*
     * Apex writes the file-only tool policy into the mirrored workspace's
     * ignored .gemini/settings.json before the process starts.
     */
    args: ['-p', task, '--approval-mode', 'auto_edit', '-e', 'none'],
    stdin: '',
    task,
  };
}
