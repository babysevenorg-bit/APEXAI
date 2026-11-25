/**
 * OpenCode-inspired reusable commands, rewritten for Apex.
 *
 * Commands expand a short slash prompt into a deterministic Apex prompt.
 * They never execute shell commands or fetch remote templates, so untrusted
 * arguments cannot turn into tool execution.
 */

import type { ApexAgentMode } from "./agent-capabilities";
import { APEX_SKILLS, findApexSkill, type ApexSkill } from "./agent-skills";

export interface ApexCommand {
  name: string;
  description: string;
  template: string;
  mode?: ApexAgentMode;
  skills?: string[];
}

export const APEX_COMMANDS: readonly ApexCommand[] = [
  {
    name: "plan",
    description: "Plan a change without editing source files.",
    mode: "plan",
    skills: ["apex-app-patterns"],
    template:
      "Plan this Apex change without editing source files: $ARGUMENTS. Return objective, relevant files, ordered steps, verification commands, blockers, and a next move."
  },
  {
    name: "review",
    description: "Review Apex work in severity order.",
    mode: "review",
    skills: ["apex-review"],
    template:
      "Review this Apex work without editing it: $ARGUMENTS. Report findings in severity order with file and line references, then list the checks that should confirm the findings."
  },
  {
    name: "verify",
    description: "Verify generated files and Apex behavior.",
    skills: ["apex-app-patterns"],
    template:
      "Verify this Apex work and report only real results: $ARGUMENTS. Check generated files, provider routing, and secret handling before claiming success."
  },
  {
    name: "fix",
    description: "Diagnose and repair a failing Apex build or tool loop.",
    skills: ["apex-repair"],
    template:
      "Diagnose and fix this Apex issue: $ARGUMENTS. Inspect before editing, use the smallest safe change, and verify afterward."
  },
  {
    name: "compact",
    description: "Summarize an Apex session for continuation.",
    template:
      "Summarize this Apex session for continuation: $ARGUMENTS. Use Objective, Requirements, Decisions, Completed, Active, Blockers, Next Move, and Relevant Files."
  }
];

export interface ExpandedApexCommand {
  text: string;
  command: ApexCommand | null;
}

function parseArguments(input: string): string[] {
  const tokens: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(input)) !== null) {
    tokens.push(match[1] ?? match[2] ?? match[3] ?? "");
  }
  return tokens;
}

/** Expand a leading /command. Unknown commands are returned unchanged. */
export function expandApexCommand(input: string): ExpandedApexCommand {
  const trimmed = input.trim();
  const match = /^\/([a-z0-9-]+)(?:\s+([\s\S]*))?$/i.exec(trimmed);
  if (!match) return { text: input, command: null };

  const command = APEX_COMMANDS.find((entry) => entry.name === match[1].toLowerCase());
  if (!command) return { text: input, command: null };

  const args = (match[2] ?? "").trim();
  const positional = parseArguments(args);
  let text = command.template.replace(/\$ARGUMENTS/g, args).replace(/\$(\d+)/g, (_all, digit: string) => {
    return positional[Number(digit) - 1] ?? "";
  });

  if (!command.template.includes("$ARGUMENTS") && !/\$\d/.test(command.template) && args) {
    text = `${command.template.trim()}\n\n${args}`;
  }

  return { text, command };
}

export interface ResolvedPromptContext {
  prompt: string;
  command: ApexCommand | null;
  mode?: ApexAgentMode;
  skills: ApexSkill[];
}

/**
 * Resolve slash commands and @skill mentions without executing anything.
 * Skills are deduplicated and loaded only when explicitly referenced.
 */
export function resolveApexPromptContext(input: string): ResolvedPromptContext {
  const skills: ApexSkill[] = [];
  const seen = new Set<string>();

  const addSkill = (id: string) => {
    const skill = findApexSkill(id);
    if (!skill || seen.has(skill.id)) return;
    seen.add(skill.id);
    skills.push(skill);
  };

  // Remove skill references before command expansion so they cannot leave
  // stray spaces inside a command template's punctuation. Keep explicit
  // mentions in source order after the command's own skills.
  const explicitSkills: string[] = [];
  const cleanedInput = input.replace(/(^|\s)@([a-z0-9-]+)/gi, (whole, space: string, id: string) => {
    if (!findApexSkill(id)) return whole;
    explicitSkills.push(id);
    return space;
  });
  const expanded = expandApexCommand(cleanedInput);
  expanded.command?.skills?.forEach(addSkill);
  explicitSkills.forEach(addSkill);

  return {
    prompt: expanded.text.trim(),
    command: expanded.command,
    mode: expanded.command?.mode,
    skills
  };
}

export function describeApexCommands() {
  return APEX_COMMANDS.map((command) => ({
    name: command.name,
    description: command.description,
    mode: command.mode ?? null
  }));
}

export function allApexSkillIds(): string[] {
  return APEX_SKILLS.map((skill) => skill.id);
}
