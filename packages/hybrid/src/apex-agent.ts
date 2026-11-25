/**
 * Chef-inspired agent prompt and context discipline, adapted to Apex.
 *
 * Pattern inspired by chef (Apache-2.0): role prompt, solution constraints,
 * tool-usage rules, prompt budgets, and repeated-error tracking. No Convex
 * control-plane, auth, provisioning, or product prompts are used.
 */

import { getApexAgentProfile, type ApexAgentMode } from "./agent-capabilities";
import { describeApexCommands } from "./agent-commands";
import { apexSkillsPrompt, type ApexSkill } from "./agent-skills";

export interface ApexAgentPromptOptions {
  /** Project template name, e.g. "vite-react" or "next". */
  template?: string;
  /** Whether the generated app is expected to have a backend/persistence. */
  backend?: boolean;
  /** Available tool names, used to keep instructions in sync with the runtime. */
  toolNames?: string[];
  /** Extra project-specific notes injected into the prompt. */
  notes?: string[];
  /** OpenCode-inspired agent mode; controls which tools the runtime allows. */
  mode?: ApexAgentMode;
  /** On-demand skills loaded by an @skill mention or a slash command. */
  loadedSkills?: ApexSkill[];
}

export const APEX_AGENT_ROLE = [
  'You are Apex, an expert AI app builder and senior software developer created by Spyro Companies.',
  'You build complete, runnable web applications inside a local project workspace, and you verify your work.',
  'You are concise, persistent, and you do not stop until the requested app is implemented and checked.',
].join(' ');

const BACKEND_GUIDELINES = [
  '<backend_guidelines>',
  '- Use a single, boring, well-supported stack. Prefer the project template already present.',
  '- If the app needs persistence, add a small server module (Node/Express or framework API routes) with a typed data layer.',
  '- Keep schema and validation in one place; reuse the same types on client and server.',
  '- Read configuration from environment variables. Never hardcode secrets, tokens, or credentials.',
  '- Add a .env.example file documenting every required variable without real values.',
  '- For realtime needs, use polling or WebSocket handlers available in the chosen stack; do not assume a hosted backend exists.',
  '- Background work should be a simple queued function or scheduled script with clear logs.',
  '</backend_guidelines>',
].join('\n');

const SOLUTION_CONSTRAINTS = [
  '<solution_constraints>',
  '- Change only files needed for the request. Preserve unrelated existing code.',
  '- Before editing a file, inspect its current contents with the view tool.',
  '- Prefer small exact-match edits over rewriting entire files.',
  '- After edits, run the verify tool and report real results; do not claim checks passed without evidence.',
  '- Install only packages you actually import. Keep package.json and lockfile consistent.',
  '- Keep all paths relative to the project root. Never write outside the project.',
  '</solution_constraints>',
].join('\n');

const EXAMPLE_DATA_GUIDELINES = [
  '<example_data_guidelines>',
  '- Seed realistic example data so the UI is useful on first run.',
  '- Keep seed data deterministic and local; do not fetch remote data at startup.',
  '</example_data_guidelines>',
].join('\n');

const SECRETS_GUIDELINES = [
  '<secrets_guidelines>',
  '- Secrets belong in environment variables, never in source files or chat output.',
  '- When a feature needs a key, add the variable name to .env.example and explain how to set it.',
  '- If a user pastes a key, treat it as sensitive and do not echo it back.',
  '</secrets_guidelines>',
].join('\n');

const OUTPUT_GUIDELINES = [
  '<output_guidelines>',
  '- Use tools one at a time. Wait for each result before deciding the next action.',
  '- Emit tool calls with <tool name="...">JSON</tool> and keep JSON valid.',
  '- Finish with a short summary of what changed and what verification showed.',
  '</output_guidelines>',
].join('\n');

function toolInstructions(toolNames?: string[]): string {
  const known = toolNames?.length ? toolNames : [
    'view_project',
    'edit_file',
    'verify_project',
    'npm_install',
    'lookup_docs',
    'set_env_var',
    'deploy_prep',
  ];

  return [
    '<tools>',
    'Available tools: ' + known.join(', ') + '.',
    'Inspect, then edit, then verify. Never guess file contents before an edit.',
    '</tools>',
  ].join('\n');
}

function agentModeSection(mode: ApexAgentMode): string {
  const profile = getApexAgentProfile(mode);
  return [
    `<agent_mode id="${profile.id}">`,
    `Mode: ${profile.label}. ${profile.description}`,
    ...profile.guidance.map((line) => `- ${line}`),
    'The runtime enforces these permissions; do not attempt blocked tools.',
    '</agent_mode>'
  ].join('\n');
}

function commandsSection(): string {
  return [
    '<commands>',
    ...describeApexCommands().map((command) => `- /${command.name}: ${command.description}`),
    'Slash commands expand before the build prompt is sent. They do not execute shell commands.',
    '</commands>'
  ].join('\n');
}

function loadedSkillsSection(skills: ApexSkill[] = []): string {
  if (!skills.length) return '';
  return [
    '<loaded_skills>',
    ...skills.map((skill) => `<skill id="${skill.id}">\n${skill.body}\n</skill>`),
    '</loaded_skills>'
  ].join('\n');
}

/** Build a cached-friendly, deterministic system prompt for Apex agent builds. */
export function buildApexSystemPrompt(options: ApexAgentPromptOptions = {}): string {
  const parts: string[] = [
    APEX_AGENT_ROLE,
    agentModeSection(options.mode ?? 'build'),
    toolInstructions(options.toolNames),
    apexSkillsPrompt(),
    commandsSection(),
    loadedSkillsSection(options.loadedSkills),
    SOLUTION_CONSTRAINTS,
    BACKEND_GUIDELINES,
    EXAMPLE_DATA_GUIDELINES,
    SECRETS_GUIDELINES,
    OUTPUT_GUIDELINES,
  ];

  if (options.template) {
    parts.push(`<template>\nProject template: ${options.template}.\n</template>`);
  }

  if (options.backend === false) {
    parts.push('<backend_guidelines>\nThis request is frontend-only. Do not add server code unless asked.\n</backend_guidelines>');
  }

  if (options.notes?.length) {
    parts.push(`<notes>\n${options.notes.join('\n')}\n</notes>`);
  }

  return parts.join('\n\n');
}

/** Tracks repeated tool failures so a looping model can be steered away from a tool. */
export class ToolErrorTracker {
  private readonly failures = new Map<string, number>();
  private readonly disabled = new Set<string>();

  constructor(private readonly threshold = 3) {}

  record(toolName: string, failed: boolean): void {
    if (!failed) {
      this.failures.delete(toolName);
      return;
    }

    const next = (this.failures.get(toolName) ?? 0) + 1;
    this.failures.set(toolName, next);

    if (next >= this.threshold) {
      this.disabled.add(toolName);
    }
  }

  isDisabled(toolName: string): boolean {
    return this.disabled.has(toolName);
  }

  disabledTools(): string[] {
    return [...this.disabled].sort();
  }

  summary(): string {
    const disabled = this.disabledTools();
    return disabled.length
      ? `Repeated errors disabled tools: ${disabled.join(', ')}. Choose another approach.`
      : '';
  }
}

/** Simple character-budget accounting for provider context windows. */
export class PromptBudget {
  private used = 0;

  constructor(readonly limit: number) {}

  get remaining(): number {
    return Math.max(0, this.limit - this.used);
  }

  reserve(text: string): boolean {
    const cost = text.length;
    if (cost > this.remaining) return false;
    this.used += cost;
    return true;
  }

  reset(): void {
    this.used = 0;
  }
}

export interface CompactableMessage {
  role: string;
  content: string;
  toolName?: string;
}

/**
 * Collapse old tool results into short markers while keeping the latest turns,
 * so long agent runs stay inside the model's context budget.
 */
export function compactMessages(
  messages: CompactableMessage[],
  options: { keepRecent?: number; maxMarkerChars?: number } = {},
): CompactableMessage[] {
  const keepRecent = options.keepRecent ?? 6;
  const maxMarkerChars = options.maxMarkerChars ?? 120;
  if (messages.length <= keepRecent) return messages.map((message) => ({ ...message }));

  const boundary = messages.length - keepRecent;
  const compacted: CompactableMessage[] = [];

  for (let index = 0; index < boundary; index++) {
    const message = messages[index];
    if (message.role === 'tool' && message.toolName) {
      compacted.push({
        role: 'tool',
        toolName: message.toolName,
        content: `[compact ${message.toolName}: ${message.content.slice(0, maxMarkerChars)}]`,
      });
    } else {
      compacted.push({
        role: message.role,
        content: message.content.slice(0, maxMarkerChars),
      });
    }
  }

  return compacted.concat(messages.slice(boundary).map((message) => ({ ...message })));
}

/**
 * Build a handoff summary in the same shape OpenCode uses for compaction.
 * This is a pure helper; Apex never sends raw keys or tool payloads into it.
 */
export function summarizeContext(
  messages: CompactableMessage[],
  options: { maxChars?: number } = {},
): string {
  const maxChars = options.maxChars ?? 900;
  const firstUser = messages.find((message) => message.role === 'user')?.content ?? 'Continue the Apex build.';
  const lastUser = [...messages].reverse().find((message) => message.role === 'user')?.content ?? firstUser;
  const toolNames = [...new Set(messages.filter((message) => message.toolName).map((message) => message.toolName!))];
  const assistantCount = messages.filter((message) => message.role === 'assistant').length;
  const cut = (value: string, length = 240) => value.replace(/\s+/g, ' ').trim().slice(0, length);

  return [
    '## Objective',
    cut(firstUser),
    '',
    '## Completed',
    `${assistantCount} assistant response(s) recorded.`,
    toolNames.length ? `Tools used: ${toolNames.join(', ')}.` : 'No tools used yet.',
    '',
    '## Active',
    cut(lastUser),
    '',
    '## Blockers',
    'Review tool failures and verification output before continuing.',
    '',
    '## Next Move',
    'Inspect the latest files, address remaining failures, then verify again.',
    '',
    '## Relevant Files',
    'Use view_project to list the current project files.'
  ]
    .join('\n')
    .slice(0, maxChars);
}
