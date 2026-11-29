/*
 * Allowlisted local coding agents. Apex never accepts a command from the
 * renderer: the UI can only request one of these fixed adapters, supply a
 * prompt, and mark the run as explicitly approved.
 */

export const LOCAL_AGENT_IDS = ['codex', 'claude-code', 'gemini-cli'] as const;

/** Fired after settings change agent auth so the main prompt refreshes immediately. */
export const APEX_LOCAL_AGENTS_UPDATED_EVENT = 'apex:local-agents-updated';

export type LocalAgentId = (typeof LOCAL_AGENT_IDS)[number];

/**
 * Apex-managed credentials are never inherited by local CLI agents. The agents
 * use the user's own CLI sign-in/subscription instead.
 */
export const APEX_SECRET_ENV_KEYS = [
  'NVIDIA_API_KEY',
  'APP_KEY_SECRET',
  'OPEN_ROUTER_API_KEY',
  'OPENAI_LIKE_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'CEREBRAS_API_KEY',
  'COHERE_API_KEY',
  'DEEPSEEK_API_KEY',
  'FIREWORKS_API_KEY',
  'GITHUB_TOKEN',
  'GITHUB_ACCESS_TOKEN',
  'GITHUB_BUG_REPORT_TOKEN',
  'VITE_GITHUB_ACCESS_TOKEN',
  'VITE_SUPABASE_ACCESS_TOKEN',
  'VITE_VERCEL_ACCESS_TOKEN',
  'VITE_NETLIFY_ACCESS_TOKEN',
  'NETLIFY_TOKEN',
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'GEMINI_API_KEY',
  'GROQ_API_KEY',
  'HUGGINGFACE_API_KEY',
  'HYPERBOLIC_API_KEY',
  'MISTRAL_API_KEY',
  'MOONSHOT_API_KEY',
  'PERPLEXITY_API_KEY',
  'TOGETHER_API_KEY',
  'XAI_API_KEY',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN',
  'DATABASE_URL',
  'NEON_DATABASE_URL',
  'NEON_API_KEY',
  'MONGODB_URI',
  'MONGODB_API_KEY',
  'MONGODB_DATA_API_KEY',
] as const;

export interface LocalAgentDefinition {
  id: LocalAgentId;
  label: string;
  shortLabel: string;
  command: string;
  authLabel: string;
  docsUrl: string;
  description: string;
}

export const LOCAL_AGENT_DEFINITIONS: Record<LocalAgentId, LocalAgentDefinition> = {
  codex: {
    id: 'codex',
    label: 'Codex via ChatGPT',
    shortLabel: 'Codex',
    command: 'codex',
    authLabel: 'Uses your ChatGPT or OpenAI CLI sign-in',
    docsUrl: 'https://developers.openai.com/codex/cli/',
    description: 'Runs a one-time task on your Apex project files with the installed Codex CLI.',
  },
  'claude-code': {
    id: 'claude-code',
    label: 'Claude Code',
    shortLabel: 'Claude Code',
    command: 'claude',
    authLabel: 'Uses your Claude Code sign-in',
    docsUrl: 'https://code.claude.com/docs/en/overview',
    description: 'Runs a one-time task on your Apex project files with the installed Claude Code CLI.',
  },
  'gemini-cli': {
    id: 'gemini-cli',
    label: 'Gemini CLI',
    shortLabel: 'Gemini CLI',
    command: 'gemini',
    authLabel: 'Uses your Gemini CLI sign-in',
    docsUrl: 'https://geminicli.com/docs/',
    description: 'Runs a one-time task on your Apex project files with the installed Gemini CLI.',
  },
};

export function isLocalAgentId(value: unknown): value is LocalAgentId {
  return typeof value === 'string' && (LOCAL_AGENT_IDS as readonly string[]).includes(value);
}

export interface LocalAgentStatus {
  id: LocalAgentId;
  label: string;
  shortLabel: string;
  available: boolean;
  authenticated?: boolean;
  version?: string;
  detail: string;
  authLabel: string;
  docsUrl: string;
  description: string;
}

/**
 * Shown before the local bridge answers so the engine menu always lists the
 * optional agents instead of briefly reading "Checking local agents...".
 */
export const APEX_LOCAL_AGENT_PLACEHOLDERS: LocalAgentStatus[] = LOCAL_AGENT_IDS.map((id) => {
  const definition = LOCAL_AGENT_DEFINITIONS[id];

  return {
    id,
    label: definition.label,
    shortLabel: definition.shortLabel,
    available: false,
    detail: 'Checking local agent...',
    authLabel: definition.authLabel,
    docsUrl: definition.docsUrl,
    description: definition.description,
  };
});

export interface LocalAgentRunResult {
  ok: boolean;
  agent: LocalAgentId;
  output: string;
  error?: string;
  durationMs: number;

  /** Text files created or changed by the agent, keyed by Apex project path. */
  files?: Record<string, string>;

  /** Project files the agent removed. */
  deleted?: string[];
}

export type LocalAgentRunPhase = 'preparing' | 'running' | 'applying' | 'done' | 'error' | 'cancelled';

/** Wire format for the agent run stream. Renderer never sees raw CLI args or secrets. */
export type LocalAgentRunEvent =
  | { type: 'status'; phase: LocalAgentRunPhase; message: string }
  | { type: 'activity'; label: string; detail?: string }
  | { type: 'output'; text: string }
  | { type: 'result'; result: LocalAgentRunResult }
  | { type: 'error'; error: string };

/** Live progress surfaced in the main prompt while an approved agent works. */
export interface LocalAgentRunView {
  agent: LocalAgentId;
  phase: LocalAgentRunPhase;
  label: string;
  message: string;
  activities: Array<{ label: string; detail?: string }>;
  output: string;
  elapsedMs: number;
  fileCount: number;
  allowCommands?: boolean;
}

export interface LocalAgentWorkspaceResult {
  ok: boolean;
  fileCount: number;
  skipped: number;
  error?: string;
}

/** Result of the fixed Codex ChatGPT device-login flow started from Apex. */
export interface LocalAgentLoginResult {
  ok: boolean;
  agent: LocalAgentId;
  url?: string;
  code?: string;
  output?: string;
  error?: string;
}
