/*
 * Apex on-demand skills for the native-tool workbench agent.
 *
 * Pattern and several instruction bodies are adapted from Anthropic's public
 * Agent Skills collection (https://github.com/anthropics/skills, Apache-2.0).
 * The bodies here are Apex-authored rewrites for WebContainer and Apex tool
 * names; no Anthropic product UI, scripts, or assets are copied.
 *
 * Skills are advertised by id and loaded only when the latest request matches
 * a trigger or explicitly mentions @skill-id, so the base prompt stays small.
 */

export interface ApexWorkbenchSkill {
  id: string;
  name: string;
  description: string;
  triggers: readonly string[];
  body: string;
}

const SKILL_CATALOG_TAG = '<apex_skills>';
const LOADED_SKILLS_TAG = '<loaded_skills>';
const MAX_AUTO_SKILLS = 2;
const MAX_EXPLICIT_SKILLS = 3;

export const APEX_WORKBENCH_SKILLS: readonly ApexWorkbenchSkill[] = [
  {
    id: 'frontend-design',
    name: 'Frontend design',
    description: 'Distinctive visual direction, typography, and copy for new or reshaped UI.',
    triggers: [
      'design',
      'landing',
      'hero',
      'typography',
      'font',
      'palette',
      'brand',
      'redesign',
      'make it look',
      'looks generic',
      'visual',
    ],
    body: [
      "Start from the subject, not a template. Name the audience and the page's single job in one sentence, then choose color, type, and layout for that subject.",
      'Plan before coding: 4-6 named palette values, one or two typefaces with clear roles, a one-sentence layout concept plus an ASCII wireframe, and three principles that make this page specific. Reread the plan and replace any part that would fit any other product just as well.',
      'Typography carries the personality. Pick deliberate families instead of the reflex default, set a real scale with intentional weights, and keep body line length under about 80 characters.',
      'Structural devices must encode information. Numbered markers only for real sequences; no ALL-CAPS eyebrow over every heading; no accenting one word in a headline; middle-dot meta strings only when they really are attributes.',
      'Avoid the current generated-page tells: warm cream plus terracotta accent, near-black plus acid green, hairline broadsheet columns, identical rounded cards with the same soft shadow, and a trailing arrow on every link.',
      'Spend boldness in one place: one memorable element, quiet everything around it. Allow one load or reveal moment; animate user actions rather than every section.',
      'Write copy as design content: sentence case, active voice, plain verbs, and a CTA that names its result ("Save changes"). Errors say what happened and how to fix it; empty states invite the next action.',
      'Self-critique before reporting: screenshot the preview if one is running, remove one accessory, then fix contrast, focus states, and reduced motion.',
    ].join('\n'),
  },
  {
    id: 'webapp-verification',
    name: 'Web app verification',
    description: 'Run and verify a local web app with the preview server, tests, and real states.',
    triggers: [
      'test',
      'tests',
      'verify',
      'check',
      'broken',
      'not working',
      'bug',
      'console',
      'preview',
      'debug',
      'error',
    ],
    body: [
      'Apex runs in WebContainer: no Python, no headless Chromium download, no Playwright browser binary. Verify with the running preview plus programmatic tests.',
      "1. Reuse one dev server: project_run_command with the project's own dev script, keep the returned p-xxxx processId, and poll project_get_process_output at most 6 times until previewReady.",
      '2. previewReady means the server is up, not that the app works. Read the process output for the first real compile or runtime error and fix that cause before interacting.',
      "3. Prefer role and text selectors in tests. Add Vitest with @testing-library/react (or the framework's own runner) for unit and DOM assertions; jsdom works in WebContainer.",
      '4. Reconnaissance then action: list the interactive elements from the source you just wrote, then assert each expected outcome (submit adds a row, invalid input shows its message, empty state appears with no data).',
      '5. Cover four states for every data screen: loading, empty, error, success.',
      '6. Never claim a check passed without exit code 0 in tool output. If the server is still compiling after six polls, say exactly that and stop.',
    ].join('\n'),
  },
  {
    id: 'component-library',
    name: 'Component library',
    description: 'Structure multi-component React UI without one giant page file.',
    triggers: [
      'component',
      'shadcn',
      'radix',
      'dashboard',
      'form',
      'table',
      'routing',
      'multi-page',
      'settings page',
      'modal',
    ],
    body: [
      'Build complex UI from a small, consistent component layer instead of one giant page file.',
      'Stack: React + TypeScript + Vite + Tailwind, with local shadcn/ui-style components (Radix primitives for dialogs, popovers, menus, tabs, tooltips) when the project already uses them; otherwise plain React with the same discipline.',
      "Structure: one component per file under src/components, features in src/features/<name>, shared primitives in src/components/ui, data access in src/lib. Reuse the project's existing @/ path alias instead of adding a second one.",
      'Compose, do not fork: wrap primitives with variants instead of duplicating class strings, keep one class-merge helper, and keep every color, space, and radius in one tokens file.',
      'Make each interactive primitive keyboard-accessible with visible focus, and do not reimplement what Radix already handles.',
      'State: local state for UI, one store or context per domain for shared state, server state through the data layer, and routing in the router rather than in components.',
      'Keep files under roughly 200 lines, split before they grow, and delete files you replace instead of leaving dead copies.',
    ].join('\n'),
  },
  {
    id: 'mcp-server',
    name: 'MCP server',
    description: 'Design and verify a Model Context Protocol server with a good tool surface.',
    triggers: ['mcp', 'model context protocol', 'mcp server', 'tool server', 'expose api as tools'],
    body: [
      'When the user asks for an MCP server, build a small, well-designed tool surface rather than a thin HTTP wrapper.',
      'Transport: stdio for local servers, Streamable HTTP with stateless JSON for remote ones.',
      'Use TypeScript with @modelcontextprotocol/server (v2) for a new server. Use @modelcontextprotocol/sdk (v1) only when package.json already depends on it, mention the codemod `npx @modelcontextprotocol/codemod@latest v1-to-v2 .` once, and never mix both in one project.',
      'Name tools consistently as service_verb_noun (for example github_list_issues). Give each a Zod input schema with constraints, field descriptions, and an example where the format is not obvious.',
      'Declare an outputSchema and return structuredContent where the SDK supports it. Return focused, paginated results with a cursor and a next hint instead of dumping a whole API response into context.',
      'Errors must state what failed, why, and the exact next step the calling model can take.',
      'Set annotations honestly: readOnlyHint, destructiveHint, idempotentHint, openWorldHint.',
      'Verify with the real build and `npx @modelcontextprotocol/inspector`; report the actual result instead of assuming the tools work.',
    ].join('\n'),
  },
  {
    id: 'document-export',
    name: 'Document export',
    description: 'Generate PDF, Word, Excel, or PowerPoint files from an app in WebContainer.',
    triggers: [
      'pdf',
      'excel',
      'spreadsheet',
      'word',
      'docx',
      'xlsx',
      'powerpoint',
      'pptx',
      'report file',
      'invoice',
      'export',
      'csv',
    ],
    body: [
      'Use pure-JavaScript libraries so exports work in WebContainer. Never shell out to LibreOffice, Pandoc, or a system PDF binary.',
      'PDF: pdf-lib for generated documents, jsPDF for simple text layouts. Embed fonts explicitly when text is not ASCII.',
      'Excel or CSV: exceljs for styled workbooks and formulas, SheetJS for parsing. Neutralize leading = + - @ in user-supplied CSV cells to block formula injection.',
      'Word: the docx package, built from paragraph and table helpers instead of hand-written XML.',
      'PowerPoint: pptxgenjs driven by a defined layout grid rather than absolute guesses.',
      'Generate on the server when files can be large, stream the download, and set both Content-Type and a safe Content-Disposition filename.',
      'Verify by generating a real sample file and checking its bytes or size before reporting success.',
    ].join('\n'),
  },
];

function triggerPattern(trigger: string): RegExp {
  const escaped = trigger.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
}

const TRIGGER_PATTERNS = new Map<string, RegExp[]>(
  APEX_WORKBENCH_SKILLS.map((skill) => [skill.id, skill.triggers.map(triggerPattern)]),
);

export function findWorkbenchSkill(id: string): ApexWorkbenchSkill | undefined {
  const normalized = id.toLowerCase();
  return APEX_WORKBENCH_SKILLS.find((skill) => skill.id === normalized);
}

/** Skills mentioned with @id in the request, in source order, capped. */
export function explicitSkills(input: string): ApexWorkbenchSkill[] {
  const found: ApexWorkbenchSkill[] = [];
  const seen = new Set<string>();
  const pattern = /(^|\s)@([a-z0-9-]+)/gi;

  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    const skill = findWorkbenchSkill(match[2]);

    if (!skill || seen.has(skill.id)) {
      continue;
    }

    seen.add(skill.id);
    found.push(skill);
  }

  return found.slice(0, MAX_EXPLICIT_SKILLS);
}

/** Highest-scoring trigger matches for a request, excluding already-loaded ids. */
export function matchedSkills(input: string, exclude: readonly string[] = []): ApexWorkbenchSkill[] {
  if (!input.trim()) {
    return [];
  }

  const skip = new Set(exclude);
  const scored: Array<{ skill: ApexWorkbenchSkill; score: number }> = [];

  for (const skill of APEX_WORKBENCH_SKILLS) {
    if (skip.has(skill.id)) {
      continue;
    }

    const patterns = TRIGGER_PATTERNS.get(skill.id) ?? [];
    const score = patterns.filter((pattern) => pattern.test(input)).length;

    if (score > 0) {
      scored.push({ skill, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.skill.id.localeCompare(b.skill.id))
    .slice(0, MAX_AUTO_SKILLS)
    .map((entry) => entry.skill);
}

export function selectWorkbenchSkills(input: string): ApexWorkbenchSkill[] {
  const explicit = explicitSkills(input);
  return [
    ...explicit,
    ...matchedSkills(
      input,
      explicit.map((skill) => skill.id),
    ),
  ];
}

export function workbenchSkillsCatalog(): string {
  return APEX_WORKBENCH_SKILLS.map((skill) => `- @${skill.id}: ${skill.description}`).join('\n');
}

/** Deterministic prompt section; returns an empty string when nothing is loaded. */
export function renderWorkbenchSkills(selected: readonly ApexWorkbenchSkill[]): string {
  if (selected.length === 0) {
    return '';
  }

  const loaded = selected
    .map((skill) => `<skill id="${skill.id}" name="${skill.name}">\n${skill.body}\n</skill>`)
    .join('\n');

  return [
    `${SKILL_CATALOG_TAG}\nSkills are curated instruction packets loaded from the request. Mention @skill-id to force one.\n${workbenchSkillsCatalog()}\n</apex_skills>`,
    `<loaded_skills>\n${loaded}\n</loaded_skills>`,
  ].join('\n\n');
}

/** Append matched skills to a build prompt only once. */
export function withApexWorkbenchSkills(systemPrompt: string, request: string): string {
  if (systemPrompt.includes(LOADED_SKILLS_TAG)) {
    return systemPrompt;
  }

  const section = renderWorkbenchSkills(selectWorkbenchSkills(request));

  return section ? `${systemPrompt}\n\n${section}` : systemPrompt;
}
