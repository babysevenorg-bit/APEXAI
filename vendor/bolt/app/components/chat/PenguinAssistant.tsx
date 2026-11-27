import Cookies from 'js-cookie';
import { useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { Button } from '~/components/ui/Button';
import { openApexDatabaseTab } from '~/lib/apex-navigation';
import { usePenguinDatabase } from '~/lib/hooks/usePenguinDatabase';
import {
  DATABASE_ASSISTANT_SYSTEM_PROMPT,
  buildDatabaseAssistantContext,
  describeDatabaseAssistantAction,
  isAllowedDatabaseCommand,
  isReadOnlySql,
  isSafeMigrationPath,
  isSafeSeedPath,
  parseDatabaseAssistantPlan,
  suggestDatabaseAssistantPlan,
  type DatabaseAssistantAction,
  type DatabaseAssistantContext,
  type DatabaseAssistantPlan,
} from '~/lib/runtime/databaseAssistant';
import {
  fetchLocalDatabaseApi,
  nextMigrationPath,
  type ApexDatabaseSchemaTable,
} from '~/lib/runtime/localDatabaseSettings';
import { workbenchStore } from '~/lib/stores/workbench';
import { DEFAULT_MODEL, DEFAULT_PROVIDER, WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

interface SchemaResponse {
  tables: ApexDatabaseSchemaTable[];
}

interface QueryResponse {
  columns: string[];
  rows: Record<string, unknown>[];
}

interface AssistantMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  plan?: DatabaseAssistantPlan;
}

const QUICK_PROMPTS = [
  'Set up Penguin DB',
  'Switch to serverless mode',
  'Create a private bucket',
  'Explain my tables',
  'Open the Penguin console',
];

function redact(value: string): string {
  return value
    .replace(/nvapi-[A-Za-z0-9_-]{20,}/g, '[redacted]')
    .replace(/(api[_-]?key|password|secret)\s*[:=]\s*[^\s,;}]+/gi, '$1: [redacted]');
}

function actionDetail(action: DatabaseAssistantAction): string | undefined {
  if (action.type === 'run_command') {
    return action.reason;
  }

  if (action.type === 'configure_penguin') {
    return action.explanation;
  }

  if (action.type === 'write_migration' || action.type === 'write_seed' || action.type === 'run_query') {
    return action.explanation;
  }

  return undefined;
}

function actionCode(action: DatabaseAssistantAction): string | undefined {
  if (action.type === 'configure_penguin') {
    return JSON.stringify(action.config, null, 2);
  }

  if (action.type === 'write_migration' || action.type === 'write_seed' || action.type === 'run_query') {
    return action.sql;
  }

  return undefined;
}

/**
 * User-opened Penguin side chat. It is mounted only after an explicit click and
 * never inserts itself into the main Apex program chat.
 */
export function PenguinAssistant({
  controller,
  onClose,
}: {
  controller: ReturnType<typeof usePenguinDatabase>;
  onClose: () => void;
}) {
  const { busy, config, previews, savePenguinSettings, state } = controller;

  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 0,
      role: 'assistant',
      text: 'Hi — I am the Penguin DB assistant. I can set up the database, explain tables in plain language, manage buckets and permissions, and open the real console in an Apex tab. I only apply an action after you click it.',
    },
  ]);

  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionResult, setActionResult] = useState<string | null>(null);
  const [schemaTables, setSchemaTables] = useState<ApexDatabaseSchemaTable[]>([]);
  const nextId = useRef(1);

  function context(schema = schemaTables): DatabaseAssistantContext {
    return {
      provisioned: state.provisioned,
      ready: state.ready,
      port: state.port,
      migrationCount: state.migrations.length,
      nextMigrationPath: nextMigrationPath(workbenchStore.files.get()),
      schemaTables: schema,
      config,
    };
  }

  async function readSchema(): Promise<ApexDatabaseSchemaTable[]> {
    if (!state.ready) {
      return [];
    }

    const body = await fetchLocalDatabaseApi<SchemaResponse>(previews, '/schema');
    setSchemaTables(body.tables);

    return body.tables;
  }

  async function sendPrompt(prompt: string) {
    const text = prompt.trim();

    if (!text || thinking) {
      return;
    }

    const userId = nextId.current++;
    const placeholderId = nextId.current++;

    setMessages((current) => [
      ...current,
      { id: userId, role: 'user', text },
      { id: placeholderId, role: 'assistant', text: 'Penguin is thinking…' },
    ]);
    setInput('');
    setThinking(true);
    setActionError(null);

    let plan: DatabaseAssistantPlan | undefined;
    let usedFallback = false;

    try {
      const schema = await readSchema().catch(() => schemaTables);
      const model = Cookies.get('selectedModel') || DEFAULT_MODEL;
      const providerName = Cookies.get('selectedProvider') || DEFAULT_PROVIDER.name;

      const response = await fetch('/api/llmcall', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          system: `${DATABASE_ASSISTANT_SYSTEM_PROMPT}\n\nPenguin DB state:\n${buildDatabaseAssistantContext(context(schema))}`,
          message: `${text}\n\nReply with JSON only. Keep the message short and plain-language.`,
          model,
          provider: { name: providerName },
          streamOutput: true,
        }),
      });

      if (!response.ok) {
        throw new Error(`Model request failed with ${response.status}.`);
      }

      plan = parseDatabaseAssistantPlan(await response.text());
    } catch {
      usedFallback = true;
      plan = suggestDatabaseAssistantPlan(text, context());
    }

    const finalPlan = plan ?? suggestDatabaseAssistantPlan(text, context());
    const prefix = usedFallback ? 'Penguin used its local setup guide because the model was unavailable.\n\n' : '';

    setMessages((current) =>
      current.map((message) =>
        message.id === placeholderId ? { ...message, text: `${prefix}${finalPlan.message}`, plan: finalPlan } : message,
      ),
    );
    setThinking(false);
  }

  async function applyAction(action: DatabaseAssistantAction) {
    if (busy || pendingAction) {
      return;
    }

    setPendingAction(action.type);
    setActionError(null);
    setActionResult(null);

    try {
      switch (action.type) {
        case 'setup_local_database':
          await controller.provision();
          break;
        case 'configure_penguin':
          await savePenguinSettings(action.config);
          setActionResult(`${action.config.name} saved in ${action.config.mode} mode.`);
          break;
        case 'run_command':
          if (!isAllowedDatabaseCommand(action.command)) {
            throw new Error('Apex only runs an allowlisted database command.');
          }

          await controller.runCommand(action.command, action.purpose);
          break;
        case 'write_migration': {
          if (!isSafeMigrationPath(action.path)) {
            throw new Error('Apex only writes to a numbered db/migrations file.');
          }

          const absolutePath = path.join(WORK_DIR, action.path);

          if (workbenchStore.files.get()[absolutePath]) {
            throw new Error('Apex will not rewrite a migration that already exists.');
          }

          await workbenchStore.waitForExecutionQueue();
          await workbenchStore.queueProjectMutation(() => workbenchStore.createFile(absolutePath, action.sql));
          toast.success(`${action.path} was created and opened in the editor.`);
          break;
        }
        case 'write_seed':
          if (!isSafeSeedPath(action.path)) {
            throw new Error('Apex only writes seed data to db/seed.sql.');
          }

          await workbenchStore.waitForExecutionQueue();
          await workbenchStore.queueProjectMutation(() =>
            workbenchStore.saveFileContent(path.join(WORK_DIR, action.path), action.sql),
          );
          toast.success(`${action.path} was updated and opened in the editor.`);
          break;
        case 'inspect_schema': {
          const tables = await readSchema();
          setActionResult(
            tables.length === 0
              ? 'No tables are available from the running database yet.'
              : tables
                  .map((table) => `${table.name}: ${table.columns.map((column) => column.name).join(', ')}`)
                  .join('\n'),
          );
          break;
        }
        case 'run_query':
          if (!isReadOnlySql(action.sql)) {
            throw new Error('Apex only runs one read-only statement.');
          }

          {
            const result = await fetchLocalDatabaseApi<QueryResponse>(previews, '/query', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ sql: action.sql }),
            });
            setActionResult(JSON.stringify(result, null, 2));
          }
          break;
        case 'open_database_tab':
          if (!state.ready) {
            throw new Error('Start the Penguin server before opening the preview.');
          }

          openApexDatabaseTab();
          break;
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Penguin could not apply that action.');
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <aside
      aria-label="Penguin DB assistant side chat"
      className="flex h-full w-full max-w-[420px] flex-col border-l border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-bolt-elements-borderColor p-4">
        <div>
          <h2 className="text-base font-semibold text-bolt-elements-textPrimary">Penguin DB assistant</h2>
          <p className="mt-1 text-xs text-bolt-elements-textSecondary">
            Side chat only. Commands stay allowlisted; nothing is applied without your click.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close Penguin DB assistant"
          onClick={onClose}
          className="rounded-md border border-bolt-elements-borderColor px-2 py-1 text-sm text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary"
        >
          ✕
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`rounded-md border p-3 text-sm ${
              message.role === 'user'
                ? 'border-accent-500/30 bg-accent-500/10'
                : 'border-bolt-elements-borderColor bg-bolt-elements-background-depth-2'
            }`}
          >
            <div className="mb-1 text-[10px] uppercase tracking-wide text-bolt-elements-textSecondary">
              {message.role === 'user' ? 'You' : 'Penguin assistant'}
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{redact(message.text)}</pre>
            {message.plan?.actions.map((action, index) => (
              <div
                key={`${message.id}-${index}`}
                className="mt-2 rounded-md border border-bolt-elements-borderColor p-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium">{describeDatabaseAssistantAction(action)}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !!pendingAction}
                    onClick={() => void applyAction(action)}
                  >
                    {pendingAction === action.type ? 'Applying…' : 'Review & apply'}
                  </Button>
                </div>
                {actionDetail(action) && (
                  <p className="mt-1 text-xs text-bolt-elements-textSecondary">{redact(actionDetail(action)!)}</p>
                )}
                {actionCode(action) && (
                  <pre className="mt-2 overflow-x-auto rounded bg-bolt-elements-background-depth-1 p-2 text-[11px]">
                    {redact(actionCode(action)!)}
                  </pre>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="space-y-3 border-t border-bolt-elements-borderColor p-4">
        <div className="flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void sendPrompt(prompt)}
              disabled={thinking || busy}
              className="rounded-full border border-bolt-elements-borderColor px-2 py-1 text-xs text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary"
            >
              {prompt}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <textarea
            aria-label="Ask the Penguin DB assistant"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void sendPrompt(input);
              }
            }}
            placeholder="Ask about setup, buckets, permissions or tables…"
            className="min-h-16 flex-1 rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-2 text-xs"
          />
          <Button size="sm" disabled={thinking || busy || !input.trim()} onClick={() => void sendPrompt(input)}>
            {thinking ? 'Thinking…' : 'Ask'}
          </Button>
        </div>
        <p className="text-[11px] text-bolt-elements-textSecondary">
          No key fields live here. Cloud credentials stay encrypted on the Apex server.
        </p>
        {actionError && <p className="text-xs text-red-500">{actionError}</p>}
        {actionResult && (
          <pre className="max-h-32 overflow-auto rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-2 text-xs">
            {redact(actionResult)}
          </pre>
        )}
      </div>
    </aside>
  );
}
