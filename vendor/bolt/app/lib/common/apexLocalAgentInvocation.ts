import type { LocalAgentId } from './apexLocalAgents';

const WORKSPACE_SNAPSHOT_MAX_CHARS = 120_000;
const WORKSPACE_SNAPSHOT_FILE_CHARS = 12_000;
const WORKSPACE_SNAPSHOT_MAX_FILES = 120;

/**
 * Apex-owned prompt and CLI arguments for optional local coding agents.
 *
 * External agents are helpers inside a mirrored workspace. They must change
 * project files directly with their own file tools and return review-first
 * diffs to Apex. Shell tools are disabled where the CLI supports it so the run
 * cannot drift into a terminal workflow or start a competing preview server.
 */
export const APEX_LOCAL_AGENT_TASK_PREFIX = `Apex approved task. The current directory is the user's visible Apex project, including the starter template they chose. Apex has copied the project here and, when available, supplied a file snapshot below. Treat those files as authoritative; edit them directly with your file-editing tool and keep every change reviewable.\n\nDo not use shell commands. Do not list files with shell commands, do not run a server, do not start a preview, and do not run project checks or tests. Apex owns the file tree, preview, and terminal surface. Use the supplied snapshot instead of asking for a file listing or a way to inspect files. If the directory is empty, create the project from scratch here with file edits instead of asking what to build. Keep the existing stack unless the user asks to change it.\n\nUser task:`;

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

function snapshotPriority(filePath: string): number {
  const name = filePath.split('/').pop()?.toLowerCase() ?? '';
  const priorityNames = ['package.json', 'readme.md', 'app.json', 'tsconfig.json', '.gitignore'];
  const priorityIndex = priorityNames.indexOf(name);

  if (priorityIndex >= 0) {
    return priorityIndex;
  }

  if (['app/', 'src/', 'components/'].some((prefix) => filePath.startsWith(prefix))) {
    return priorityNames.length;
  }

  return priorityNames.length + 1;
}

function redactSnapshot(value: string): string {
  return value
    .replace(/nvapi-[A-Za-z0-9_-]{8,}/gi, '[redacted]')
    .replace(/sk-[A-Za-z0-9_-]{12,}/gi, '[redacted]')
    .replace(/\b(api[_-]?key|password|secret|token)\b\s*[:=]\s*["'`]?[^\s"'`,\}]+/gi, '$1: [redacted]');
}

/**
 * Give Codex a bounded, redacted file view. Codex has file-editing tools but no
 * file-reading tool when shell execution is disabled, so Apex supplies the
 * snapshot it already mirrored instead of forcing a shell workflow.
 */
export function buildWorkspaceSnapshot(files: Record<string, string>): string {
  const entries = Object.entries(files)
    .filter(([filePath, content]) => filePath && !filePath.startsWith('.gemini/') && !content.includes('\0'))
    .sort(([left], [right]) => snapshotPriority(left) - snapshotPriority(right) || left.localeCompare(right));

  const listing = entries.map(([filePath]) => `- ${filePath}`).join('\n') || '- (empty project)';

  let snapshot = [
    'Apex project snapshot (authoritative; already copied into the current directory).',
    'Use this snapshot to inspect the project without shell commands. Do not ask for a file listing; apply changes with your file-editing tool.',
    '',
    'Files:',
    listing,
    '',
    'File contents:',
  ].join('\n');

  let used = snapshot.length;
  let included = 0;
  let omitted = 0;

  for (const [filePath, content] of entries) {
    if (included >= WORKSPACE_SNAPSHOT_MAX_FILES || used >= WORKSPACE_SNAPSHOT_MAX_CHARS) {
      omitted += 1;
      continue;
    }

    const previewLength = Math.min(content.length, WORKSPACE_SNAPSHOT_FILE_CHARS);

    let preview = redactSnapshot(content.slice(0, previewLength));

    if (content.length > previewLength) {
      preview += '\n[Truncated by Apex; the full file is in the visible workbench.]';
    }

    const section = `\n--- ${filePath}\n${preview}\n`;

    if (used + section.length > WORKSPACE_SNAPSHOT_MAX_CHARS) {
      omitted += 1;
      continue;
    }

    snapshot += section;
    used += section.length;
    included += 1;
  }

  if (omitted) {
    snapshot += `\n\n[${omitted} file${omitted === 1 ? '' : 's'} omitted from this snapshot to stay within the Apex context budget.]`;
  }

  return snapshot;
}

export function localAgentTask(prompt: string, workspaceFiles?: Record<string, string>): string {
  const snapshot = workspaceFiles ? `\n\n${buildWorkspaceSnapshot(workspaceFiles)}` : '';

  return `${APEX_LOCAL_AGENT_TASK_PREFIX}\n${prompt.trim()}${snapshot}`;
}

export function buildLocalAgentInvocation(
  agent: LocalAgentId,
  cwd: string,
  prompt: string,
  workspaceFiles?: Record<string, string>,
): LocalAgentInvocation {
  const task = localAgentTask(prompt, agent === 'codex' ? workspaceFiles : undefined);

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
