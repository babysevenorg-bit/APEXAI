/**
 * OpenCode-inspired on-demand skills, rewritten for Apex.
 *
 * Skills are short instruction packets advertised by id and loaded only when
 * a prompt references them with @id or a command selects them. No OpenCode
 * files, scripts, or product copy are used.
 */

export interface ApexSkill {
  id: string;
  name: string;
  description: string;
  body: string;
  autoInvoke?: boolean;
}

export const APEX_SKILLS: readonly ApexSkill[] = [
  {
    id: "apex-app-patterns",
    name: "Apex app patterns",
    description: "Use for backend-aware app structure, typed data, env vars, and verification.",
    autoInvoke: true,
    body: [
      "- Keep the project on one boring, well-supported stack.",
      "- Put validation and schema in one place and reuse types across client and server.",
      "- Read configuration from environment variables; document names in .env.example with no real values.",
      "- For local persistence, prefer an in-memory store or SQLite and document the swap path.",
      "- Seed deterministic example data so the first run is useful.",
      "- Verify generated files before claiming the build works."
    ].join("\n")
  },
  {
    id: "apex-review",
    name: "Apex review",
    description: "Use for read-only review of generated apps, tools, and provider routing.",
    autoInvoke: true,
    body: [
      "- Do not edit files while reviewing.",
      "- Report findings in severity order with file and line references.",
      "- Check for secret leaks, unsafe paths, broken compatibility identifiers, and missing verification.",
      "- Confirm provider/model routing never exposes raw keys to the browser.",
      "- End with the exact tests or commands that should confirm the findings."
    ].join("\n")
  },
  {
    id: "apex-repair",
    name: "Apex repair",
    description: "Use when verification, install, or preview steps fail.",
    autoInvoke: true,
    body: [
      "- Capture the exact failing command or check output before editing.",
      "- Inspect the relevant file with view_project before using edit_file.",
      "- Make the smallest exact-match change that addresses the failure.",
      "- Re-run verify_project and report the real result.",
      "- If the same tool fails repeatedly, change approach instead of looping."
    ].join("\n")
  },
  {
    id: "apex-release",
    name: "Apex release",
    description: "Use for packaging or distribution checks.",
    autoInvoke: false,
    body: [
      "- Rotate any real NVIDIA key before distribution.",
      "- Never bake .env.local, raw keys, or masked credential values into images or desktop bundles.",
      "- Rebuild packaged artifacts from a key-free workspace.",
      "- Verify Windows, macOS, and Linux startup paths and the two local services (:3001 and :5173).",
      "- Do not push."
    ].join("\n")
  }
];

export function findApexSkill(id: string): ApexSkill | undefined {
  const normalized = id.toLowerCase();
  return APEX_SKILLS.find((skill) => skill.id === normalized);
}

export function loadApexSkill(id: string): string | null {
  const skill = findApexSkill(id);
  if (!skill) return null;
  return `<skill id="${skill.id}" name="${skill.name}">\n${skill.body}\n</skill>`;
}

export function describeApexSkills(): Array<{ id: string; name: string; description: string }> {
  return APEX_SKILLS.map(({ id, name, description }) => ({ id, name, description }));
}

export function apexSkillsPrompt(): string {
  const lines = APEX_SKILLS.filter((skill) => skill.autoInvoke !== false).map(
    (skill) => `- @${skill.id}: ${skill.description}`,
  );
  return [
    "<skills>",
    "Skills are on-demand instruction packets. Load one by mentioning @skill-id when the task matches.",
    ...lines,
    "</skills>"
  ].join("\n");
}
