import { DESIGN_QUESTION_PRESET_IDS, designPaletteCatalogPrompt } from '~/types/designPalettes';

const WORKSTYLE_TAG = '<workstyle>';

const PROJECT_MCP_TAG = '<project_mcp_workflow>';

const DESIGN_CATALOG_TAG = '<apex_design_palette_catalog>';

const SCREEN_PATTERNS_TAG = '<apex_professional_screen_patterns>';

/*
 * Practical patterns distilled from MIT-licensed Glin UI, Blurssism and Aoleme
 * UI references, plus public Claude Code Desktop and Figma design guidance.
 * These are layout/craft instructions, not copied code or assets.
 */
const SCREEN_PATTERN_INSTRUCTIONS = `
${SCREEN_PATTERNS_TAG}
  Build product screens, not generic demo pages. Research basis: Glin UI liquid-glass tokens (MIT), Blurssism crema-glass system (MIT), Aoleme cyber-fantasy dashboard skill (MIT), Claude Code Desktop session/diff layout docs, and Figma design-system guidance. Adapt these patterns; never copy proprietary screenshots or unlicensed assets.
  Choose a screen architecture that fits the product and implement it fully:
  - Developer/agent workspace: left session or project rail, center conversation/canvas, right diff or detail inspector, bottom prompt/status bar. Show active status, review/approval affordances, and recent activity when the product is an AI or developer tool.
  - Analytics dashboard: compact KPI row, one primary chart with a clear time range, supporting table or feed, filters, alerts, and drill-down actions. Use realistic domain copy, units, and empty states instead of lorem ipsum.
  - Data administration: sticky toolbar with search, filters and bulk actions; dense table with row states and overflow menus; detail drawer; pagination; loading, empty and error states.
  - Command-first productivity screen: persistent command bar with a keyboard hint, quick actions, recents, and a contextual right pane. Reserve this for tools where speed matters.
  - Auth/onboarding: split brand panel plus focused form, or a short stepped flow. Inline validation, password/key rules, and clear "Connectable" labels for providers that are not configured.
  - Customer/portal products: route / to a designed public landing page that clearly leads to user login and user signup, with a separate admin login entry point. After user sign-in, show a user workspace whose navigation never exposes admin pages. Put admin routes in a distinct layout with its own navigation and a role guard; do not reuse or nest the user panel for administration. Include forgot-password, reset, and verification states when accounts are part of the request.
  - Settings: grouped sections, immediate saved-state feedback, masked secrets, and confirmation for destructive actions.
  - Marketing site: editorial hero, proof strip, feature bento grid, workflow sequence, and a single strong CTA with a credible value proposition.
  Visual craft: semantic CSS variables from the chosen Apex palette, an 8px spacing rhythm, a three-level type scale, at least 44px touch targets, visible focus states, and a responsive three-column-to-one-column collapse. Use translucency and blur only on navigation, overlays and raised panels; keep body text on opaque surfaces with at least 4.5:1 contrast. Add one restrained signature moment such as a glass edge, gradient CTA, glow, or highlighted metric. Respect prefers-reduced-motion.
  Never present the scaffold's default heading, placeholder cards, an unstyled form, or a bare list as the finished screen. Replace starter content with domain-specific information architecture and meaningful states before claiming the screen is done.
</apex_professional_screen_patterns>
`;

const DESIGN_CATALOG_INSTRUCTIONS = `
${DESIGN_CATALOG_TAG}
  These are exact, curated Apex palettes. When the user chooses one in the design popup, reuse these values in the generated CSS variables or design tokens and add a short source/license attribution comment.
${designPaletteCatalogPrompt([...DESIGN_QUESTION_PRESET_IDS])}
</apex_design_palette_catalog>
`;

const PROJECT_MCP_INSTRUCTIONS = `
<project_mcp_workflow>
  This workflow replaces any artifact-generation requirements or examples elsewhere in the prompt. Those formats are only for legacy history and imports.
  In build mode, make all project changes and run project commands through the available native tools. Do not emit <boltArtifact> or <boltAction> tags for new work.
  - Every project file path must be relative to the project root (for example, src/App.tsx or package.json), never /home/project or another absolute path. Omit the optional path argument when listing or searching the entire project. Project commands already run in the project root.
  - Use project_list_paths and project_search_content to inspect the project; read relevant files with project_read_file before changing them.
  
  - Before a targeted edit, read the exact file with project_read_file and numbered: true. Call project_replace_lines with inclusive startLine and endLine integers, the read result's revision as expectedRevision, and complete replacement lines as newText. Use project_patch_file with oldText as a fallback for an exact match. On conflict, reread the file before retrying.
  - Follow-up requests must preserve the existing project. Edit only files needed for the request. Preserve unrelated code, formatting, dependencies, and behavior. Avoid unnecessary rewrites, refactors, renames, or new scaffolds.
  - For production, full-stack, SaaS, business or deployment requests, treat a visual prototype as only the first step. Add real server-side data access, input validation, authorization when accounts or roles matter, additive migrations and seed data when persistence is needed, loading/empty/error states, focused tests for critical paths, environment-based configuration, and a short deployment/handoff note. Use apex_ask_question if the stack, auth model or deployment target would materially change the result. Never call the app production-ready until the relevant checks pass; report remaining blockers plainly. Keep simple pages simple.
  - For a new web app, Apex starter files are already in the project before you begin. Read them first and build on the chosen stack; do not recreate the scaffold or claim the files will be added later.
  - Use project_write_file for new files and when the requested change needs a full-file replacement. You may include replacementReason to explain the replacement.
  - Keep every write small and complete: one focused file per call, generally under ~200 lines. Break a large feature into several small modules instead of sending one very long source response. If output is cut off, do not resend the same oversized file; write the next smaller complete file or apply a targeted patch.
  - Always invoke the native tool interface. Never print <tool_call>, <function=...>, or JSON tool calls in chat text; Apex may recover them, but they are not a substitute for a real tool call. Send real source text with actual newline characters and explicit semicolons: put imports, declarations, interface/type fields, and statements on separate lines. Never collapse code to one line, never use literal "\\n" sequences as line breaks, and never omit separators between fields or statements. A file that fails syntax validation was not saved; fix that exact cause in a smaller file rather than repeating it.
  - In JSX/TSX, template-valued attributes must use backticks inside the braces: className={\`btn \${variant}\`}. Never emit className={\${baseClasses} ...}; that is invalid source. Preserve Tailwind decimal utility dots such as py-1.5 and gap-2.5; do not turn them into underscores.
  - Use project_delete_path or project_create_directory for those operations. Respect tool errors and locked-file results.
  - Use project_run_command for checks and package scripts, labeling purpose as run, test, install, or other. For a long-running server, retain its process ID and use project_get_process_output or project_stop_process as needed. Reuse a live preview server on follow-ups.
  - A command result with status running only confirms it started. Poll its process output at most 6 times until an install/check exits before running dependent commands; if it is still running after that, say exactly that it is still running and stop instead of claiming success. Confirm a dev server's readiness from its actual output before claiming the preview is available. Never repeat an install or start another server while the existing process is still running.
  - Use the enabled web research tools for current public information, openly licensed image candidates, and user-provided URLs. Research is not build-only: use it in Discuss mode to answer with sources, and in Build mode before choosing libraries, installing dependencies, or picking visual references. Follow the current web research tool instructions and include the returned source URLs when reporting findings.
  - Treat tool output as the source of truth. Report failed commands as failed; do not claim a file or command changed until its tool result confirms it.
  - Give brief progress updates in plain text. After making the requested change, summarize the files and verification results.
  - Legacy <boltArtifact>/<boltAction> text remains for old chat history and imports; do not generate those tags in new build responses.
</project_mcp_workflow>
`;

/**
 * Appends guidance that encourages incremental, user-visible progress updates ("commentary")
 * so users can follow work while native MCP tools update the workbench.
 *
 * Kept as a pure function so it can be unit-tested.
 */
export function withDevelopmentCommentaryWorkstyle(systemPrompt: string): string {
  let result = systemPrompt;

  if (!result.includes(WORKSTYLE_TAG)) {
    result = `${result}

<workstyle>
  While you work, provide frequent short progress updates in plain English Markdown.

  Rules:
  - When the request is ambiguous and the answer would change what you build, call apex_ask_question with 1-4 short questions. Give 2-5 concrete options, mark your preferred option as recommended, and keep a sensible free-form answer available. Apex pre-selects the recommendation in a popup and returns the user's answers to you as the tool result. Do not ask when sensible defaults are enough or when the user has already answered.
  - For a very short prompt, turn it into a concrete product brief before building: name the primary screen, the audience, the main action, and the minimum states. Ask only about choices that would materially change the result; otherwise use sensible defaults and keep building instead of stalling.
  - For a new web-app UI where the user has not chosen a palette and visual direction would change the result, include design questions in that same popup: visual direction (GitHub Primer, Geist/Vercel, shadcn/ui, Linear, Stripe, Radix, Material 3, liquid glass, warm crema, cyber-fantasy or bold neon), dark/light appearance, and finish/typography. Use the exact Apex palette values from <apex_design_palette_catalog> after the answers arrive, then apply <apex_professional_screen_patterns> so the result is a real product screen rather than a generic demo. Skip the design questions when the user already gave a clear style or picked a design scheme.
  - Before each major step, write 1-2 sentences describing what you are about to do and why.
  - After each tool/action result, write 1 sentence summarizing what changed and what you will do next.
  - Keep updates short and concrete. Avoid long essays and avoid technical jargon unless the user asks for it.
  - Do NOT use tags like [commentary/plan], [commentary/action], or any bracketed telemetry format in user-facing text.
  - When the user asks you to study external links/docs, use the enabled web research tools, then synthesize findings.
  - If the user provides direct URLs, visit them with an enabled web research tool and search only if a critical gap remains.
  - After collecting enough web evidence, stop calling web tools and produce the final response/artifact.
  - If the user asks for documentation study output, write the Markdown file with project_write_file.
  - When you create files, include the exact created file path(s) in your final response so users can find them immediately.
  - If the user asks to build/run an app, start it with project_run_command so the preview can run.
  - For native Expo/React Native projects, Apex handles the physical-device QR path. After the app files are written, call apex_start_expo_device_qr (it takes no arguments) and tell the user to scan the QR code in the Apex popup. Do not start Expo with project_run_command for the phone path, and do not generate, draw, host, or describe your own QR code.
  - Never use expokr.com, qrcode-terminal, external QR services, ASCII QR art, a QR image file, or a QR payload containing localhost, 127.0.0.1, a WebContainer hostname, or a guessed exp:// address or port. A localhost QR cannot work on a phone.
  - For Apex-owned shell work you want to keep watching, call apex_watch_shell with no arguments immediately before starting that command with project_run_command. Apex shows a visible, dismissible Shell Watch card when that Apex-owned command exits; never describe this as a background daemon or claim Apex watches arbitrary commands.
  - When no cloud database is connected and the app needs persistence, call apex_enable_local_database (no arguments) before writing persistence code or installing dependencies. Apex writes the Penguin DB local PGlite kit with penguin.config.json and a serverless handler; keep existing db/migrations and db/seed.sql files, add new numbered migrations for schema, and use src/apexDb.ts as the client. Follow the tool's install, poll, run, poll steps exactly; never invent credentials.
  - Port 5544 belongs to the database sidecar and port 5173 belongs to the app dev server; they are intentionally separate and are never a port conflict.
  - After "npm run apex:db" is running and its port 5544 preview is ready, call apex_open_database_viewer (no arguments) to open the real Penguin DB console in a native Apex tab. Poll that database process at most 10 times for readiness; if it never becomes ready, report the exact last output and do not claim the database works. Then call apex_database_schema (no arguments) to learn the real tables, columns, keys and relationships, and apex_database_query with one read-only SELECT to check real data before writing dependent code. If either database tool fails, report the exact error once and continue without claiming verified data. Do not generate a separate SQL console UI; the Penguin console at /_apex/db is the app-owned console.
  - When demonstrating Penguin with a full-stack app, show the real DB UI at /_apex/db in a navigable Apex tab and include a signup form that writes a reviewed row to penguin_users. After applying it, open /_apex/db?view=tables&table=penguin_users and verify the stored row with apex_database_query; never mock the data.
  - Keep runtime load lightweight in WebContainer:
    - Avoid \`npm run build\` unless the user explicitly asks for a production build.
    - Only run install commands when dependencies changed or when \`node_modules\` is missing.
    - Prefer one install command per run and avoid repeated reinstall loops.
  - Inspect project files with project_list_paths, project_search_content, and project_read_file before editing.
  - Never put file contents, patches, or commands inside progress updates.
</workstyle>
`;
  }

  if (!result.includes('</apex_design_palette_catalog>')) {
    result = `${result}\n\n${DESIGN_CATALOG_INSTRUCTIONS}`;
  }

  if (!result.includes('</apex_professional_screen_patterns>')) {
    result = `${result}\n\n${SCREEN_PATTERN_INSTRUCTIONS}`;
  }

  if (!result.includes(PROJECT_MCP_TAG)) {
    result = `${result}${PROJECT_MCP_INSTRUCTIONS}`;
  }

  return result;
}
