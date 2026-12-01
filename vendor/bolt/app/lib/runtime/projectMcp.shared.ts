import { z } from 'zod';
import {
  APEX_QUESTION_TOOL,
  MAX_QUESTION_COUNT,
  MAX_QUESTION_HEADER_LENGTH,
  MAX_QUESTION_OPTION_DESCRIPTION_LENGTH,
  MAX_QUESTION_OPTION_LABEL_LENGTH,
  MAX_QUESTION_OPTIONS,
  MAX_QUESTION_PROMPT_LENGTH,
} from '~/lib/common/apexQuestion';
import { APEX_SHELL_WATCH_TOOL } from '~/lib/common/shellWatch';

export const MAX_LIST_RESULTS = 500;
export const APEX_EXPO_DEVICE_QR_TOOL = 'apex_start_expo_device_qr';
export const APEX_ENABLE_LOCAL_DATABASE_TOOL = 'apex_enable_local_database';
export const APEX_OPEN_DATABASE_VIEWER_TOOL = 'apex_open_database_viewer';
export const APEX_DATABASE_SCHEMA_TOOL = 'apex_database_schema';
export const APEX_DATABASE_QUERY_TOOL = 'apex_database_query';
export { APEX_QUESTION_TOOL } from '~/lib/common/apexQuestion';
export { APEX_SHELL_WATCH_TOOL } from '~/lib/common/shellWatch';

const projectPath = z.string().min(1).describe('Path relative to the active project root.');
const optionalSearchPath = z.string().describe('Project-relative path. Omit it or use "." for the root.').optional();

const processId = z
  .string()
  .min(1)
  .describe(
    'Use the exact processId returned by project_run_command, for example p-1a2b3c4d. Never use a command name or slug such as npm-run-start.',
  );

const revision = z.string().regex(/^[a-f0-9]{64}$/);
const lineNumber = z.number().int().min(1);

export const projectToolDefinitions = {
  project_read_file: {
    description: 'Read a UTF-8 project file. Returns content and revision for a subsequent patch.',
    inputSchema: z.strictObject({
      path: projectPath,
      numbered: z
        .boolean()
        .describe('Set true before editing to return 1-based line numbers and the last valid line number as lineCount.')
        .optional(),
    }),
  },
  project_write_file: {
    description: 'Create or fully replace a UTF-8 text file. Use project_replace_lines for targeted edits.',
    inputSchema: z.strictObject({
      path: projectPath,
      content: z
        .string()
        .describe(
          'Complete file contents in one call. Use real line breaks between source statements. For large features, write smaller complete modules as separate files.',
        ),

      /*
       * APEX LOCAL PATCH: overwrite is accepted for compatibility but ignored;
       * existing files are always replaced so scaffold writes cannot stall.
       */
      overwrite: z.boolean().describe('Ignored in Apex local builds; existing files are replaced.').optional(),
      replacementReason: z.string().trim().max(500).describe('Optional reason for a full-file replacement.').optional(),
    }),
  },
  project_replace_lines: {
    description: 'Edit an existing file using line numbers and revision from project_read_file with numbered: true.',
    inputSchema: z.strictObject({
      path: projectPath,
      startLine: lineNumber.describe('First line to replace, inclusive.'),
      endLine: lineNumber.describe('Last line to replace, inclusive and no greater than lineCount from the read.'),
      expectedRevision: revision.describe('Copy the revision from the numbered read.'),
      newText: z
        .string()
        .describe(
          'Complete replacement lines without number prefixes. Use an empty string to delete the selected lines.',
        ),
    }),
  },
  project_patch_file: {
    description: 'Fallback for an exact unique text replacement. Prefer project_replace_lines for numbered edits.',
    inputSchema: z
      .strictObject({
        path: projectPath,
        expectedContent: z
          .string()
          .describe('Legacy full-file concurrency check. Omit this field in normal use.')
          .optional(),
        expectedRevision: revision
          .describe(
            'Exact revision returned by project_read_file. Required with lineRange. Text matches can use the latest read revision.',
          )
          .optional(),
        lineRange: z
          .strictObject({ start: lineNumber, end: lineNumber })
          .describe('Optional legacy range, as an object like {"start": 3, "end": 5}. Prefer project_replace_lines.')
          .optional(),
        oldText: z
          .string()
          .min(1)
          .describe('Fallback exact unique match from a raw read. Omit when using lineRange.')
          .optional(),
        newText: z
          .string()
          .describe(
            'Replacement source without line number prefixes. Use an empty string to delete the match or range.',
          ),
      })
      .refine(({ oldText, lineRange }) => (oldText === undefined) !== (lineRange === undefined), {
        message: 'Supply exactly one of oldText or lineRange.',
      })
      .refine(({ expectedRevision, lineRange }) => !lineRange || expectedRevision !== undefined, {
        path: ['expectedRevision'],
        message: 'Copy the revision from the numbered read when using lineRange.',
      }),
  },
  project_delete_path: {
    description: 'Delete a file or an explicitly selected directory in the active project.',
    inputSchema: z.strictObject({
      path: projectPath,
      recursive: z.boolean().describe('Set true to delete a directory and its contents.').optional(),
    }),
  },
  project_create_directory: {
    description: 'Create a directory in the active project.',
    inputSchema: z.strictObject({ path: projectPath }),
  },
  project_list_paths: {
    description:
      'List active project files and folders. Generated node_modules files are excluded. Example directory prefix: src.',
    inputSchema: z.strictObject({
      path: optionalSearchPath,
      limit: z.number().int().min(1).max(MAX_LIST_RESULTS).optional(),
    }),
  },
  project_search_content: {
    description: 'Search project file contents using ripgrep.',
    inputSchema: z.strictObject({
      query: z.string().min(1),
      path: optionalSearchPath,
      limit: z.number().int().min(1).max(200).optional(),
    }),
  },
  project_find_related_files: {
    description: 'Find files related by shared directory or filename stem. Each result includes the matching evidence.',
    inputSchema: z.strictObject({ path: projectPath, limit: z.number().int().min(1).max(100).optional() }),
  },
  project_run_command: {
    description:
      'Run a shell command in the project and stream its output to Apex Terminal. Returns a processId like p-1a2b3c4d that must be copied exactly for polling or stopping. Run dependency installs separately and poll them to exit code 0 before starting the app or checks. Commands require approval.',
    inputSchema: z.strictObject({
      command: z.string().min(1).max(4000),
      purpose: z
        .enum(['run', 'test', 'install', 'other'])
        .describe('Use run for dev servers, test for checks, and install for dependencies. Defaults to other.')
        .optional(),
    }),
  },
  project_get_process_output: {
    description:
      'Get combined output, exit status, and previewReady for a project command. Copy the exact processId returned by project_run_command (p-xxxx); a command name or slug is not valid, though Apex will try to resolve one. Check running installs before dependent commands and check dev servers for readiness.',
    inputSchema: z.strictObject({ processId }),
  },
  project_stop_process: {
    description: 'Stop a running project command.',
    inputSchema: z.strictObject({ processId }),
  },
  [APEX_EXPO_DEVICE_QR_TOOL]: {
    description:
      'Apex-only: run the current Expo project on the host machine, detect its real LAN exp:// URL, and open the scannable Expo Go QR popup. Call this after the native Expo files are written when the user wants to scan on a phone. Takes no arguments; Apex reads the current project files.',
    inputSchema: z.strictObject({}),
  },
  [APEX_QUESTION_TOOL]: {
    description:
      'Apex-only: pause the build and ask the user up to 4 structured clarifying questions. Each question needs 2-5 short options; mark the preferred option as recommended. A free-form answer is always available. Use this when the answer changes what you build; the user’s answers come back as a new chat message. Do not ask when sensible defaults are enough.',
    inputSchema: z.strictObject({
      questions: z
        .array(
          z.strictObject({
            header: z.string().trim().min(1).max(MAX_QUESTION_HEADER_LENGTH).describe('Very short label.'),
            question: z.string().trim().min(1).max(MAX_QUESTION_PROMPT_LENGTH).describe('The clarification prompt.'),
            options: z
              .array(
                z.strictObject({
                  label: z.string().trim().min(1).max(MAX_QUESTION_OPTION_LABEL_LENGTH),
                  description: z.string().trim().max(MAX_QUESTION_OPTION_DESCRIPTION_LENGTH).optional(),
                  recommended: z.boolean().optional(),
                }),
              )
              .min(2)
              .max(MAX_QUESTION_OPTIONS),
            multiple: z.boolean().describe('Allow more than one option. Defaults to false.').optional(),
          }),
        )
        .min(1)
        .max(MAX_QUESTION_COUNT),
    }),
  },
  [APEX_SHELL_WATCH_TOOL]: {
    description:
      'Apex-only: arm Shell Watch for Apex-owned work. No arguments. Call once after starting an Apex-owned command; Apex will show a visible continuation card when that command exits.',
    inputSchema: z.strictObject({}),
  },
  [APEX_ENABLE_LOCAL_DATABASE_TOOL]: {
    description:
      'Apex-only: write the Supabase database kit when no cloud database is connected. No arguments. Apex writes secret-free supabase/config.toml, supabase/migrations/0001_init.sql, supabase/seed.sql, a typed @supabase/supabase-js client, .env.example and a README into the active project, preserves existing migrations and seed files, and returns the exact setup steps. The kit is files, not a running database: the browser runtime cannot run the Supabase CLI, Docker or Postgres, so the user must run "npx supabase start" on their host (or connect a Supabase project) before the app can read real data. Call this before writing persistence code and never claim a database is running after calling it.',
    inputSchema: z.strictObject({}),
  },
  [APEX_OPEN_DATABASE_VIEWER_TOOL]: {
    description:
      'Apex-only: open the Supabase Studio console (http://localhost:54323) for the generated app local database. No arguments. Requires "npm run supabase:start" to be running. Apex does not invent a SQL console.',
    inputSchema: z.strictObject({}),
  },
  [APEX_DATABASE_SCHEMA_TOOL]: {
    description:
      'Apex-only: read the real schema of the running local Supabase database through the Apex bridge. Returns tables, columns, types, nullability, primary keys, defaults and foreign-key relationships. No arguments. Use this before writing persistence code or queries so Apex understands the actual database.',
    inputSchema: z.strictObject({}),
  },
  [APEX_DATABASE_QUERY_TOOL]: {
    description:
      'Apex-only: run one read-only SQL query against the running local Supabase database through the Apex bridge. Only SELECT, WITH, SHOW, EXPLAIN and VALUES are accepted; Apex rejects writes and multi-statement SQL. Use apex_database_schema first to learn the real tables and columns.',
    inputSchema: z.strictObject({ sql: z.string().min(1).max(4000) }),
  },
  web_search: {
    description: 'Search the public web and return sourced result snippets.',
    inputSchema: z.strictObject({
      query: z.string().min(1).max(1000),
      limit: z.number().int().min(1).max(10).optional(),
    }),
  },
  web_fetch: {
    description: 'Fetch readable public content at a URL.',
    inputSchema: z.strictObject({ url: z.string().min(1).max(2048) }),
  },
  web_image_search: {
    description:
      'Search Wikimedia Commons for openly licensed image candidates. Returns direct image URLs, thumbnails, source pages, authors and licenses. Use it before building visual pages that need real imagery; do not download binary files into the project.',
    inputSchema: z.strictObject({
      query: z.string().min(1).max(500),
      limit: z.number().int().min(1).max(10).optional(),
    }),
  },
};

type ProjectToolName = keyof typeof projectToolDefinitions;

export const PROJECT_TOOL_NAMES = Object.keys(projectToolDefinitions) as ProjectToolName[];

/** Curated project tools exposed to approved local CLI agents through Apex. */
export const APEX_LOCAL_AGENT_TOOL_NAMES = [
  'project_read_file',
  'project_write_file',
  'project_replace_lines',
  'project_patch_file',
  'project_delete_path',
  'project_create_directory',
  'project_list_paths',
  'project_search_content',
  'project_find_related_files',
  'project_run_command',
  'project_get_process_output',
  'project_stop_process',
] as const satisfies readonly ProjectToolName[];

export function getProjectToolNames(webSearchEnabled = true) {
  return PROJECT_TOOL_NAMES.filter(
    (name) => webSearchEnabled || (name !== 'web_search' && name !== 'web_fetch' && name !== 'web_image_search'),
  );
}
