import { useStore } from '@nanostores/react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { isAllowedDatabaseCommand } from '~/lib/runtime/databaseAssistant';
import { APEX_DATABASE_SCRIPT, applyLocalDatabaseKit, planLocalDatabaseKit } from '~/lib/runtime/localDatabaseKit';
import {
  APEX_DATABASE_API_BASE,
  NEW_MIGRATION_TEMPLATE,
  NEW_SEED_TEMPLATE,
  describeLocalDatabase,
  nextMigrationPath,
} from '~/lib/runtime/localDatabaseSettings';
import {
  PENGUIN_CONFIG_PATH,
  formatPenguinConfig,
  mergePenguinConfig,
  parsePenguinSetup,
  readPenguinConfig,
  type PenguinConfigPatch,
  type PenguinSetup,
} from '~/lib/runtime/penguinDatabase';
import { callProjectMcpTool } from '~/lib/runtime/projectMcp';
import { workbenchStore } from '~/lib/stores/workbench';
import { WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

/**
 * One controller for every user-opened database surface: the Settings setup
 * wizard and the side-chat assistant. Commands stay allowlisted and file writes
 * stay inside the workbench mutation queue.
 */
export function usePenguinDatabase() {
  const files = useStore(workbenchStore.files);
  const previews = useStore(workbenchStore.previews);
  const [busy, setBusy] = useState(false);
  const [hostReady, setHostReady] = useState(false);

  useEffect(() => {
    let active = true;

    const check = async () => {
      try {
        const response = await fetch(`${APEX_DATABASE_API_BASE}/health`, { cache: 'no-store' });
        const body = (await response.json().catch(() => undefined)) as { available?: boolean } | undefined;

        if (active) {
          setHostReady(!!body?.available);
        }
      } catch {
        if (active) {
          setHostReady(false);
        }
      }
    };

    void check();

    const timer = setInterval(() => void check(), 15000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const state = useMemo(
    () => describeLocalDatabase(files, previews, WORK_DIR, hostReady),
    [files, previews, hostReady],
  );

  const plan = useMemo(() => planLocalDatabaseKit(files), [files]);
  const config = useMemo(() => readPenguinConfig(files), [files]);

  async function provision() {
    setBusy(true);

    try {
      await workbenchStore.waitForExecutionQueue();

      const result = await workbenchStore.queueProjectMutation(() =>
        applyLocalDatabaseKit({
          files: workbenchStore.files.get(),
          writeFile: (absolutePath, content) => workbenchStore.saveFileContent(absolutePath, content),
        }),
      );

      toast.success(`Supabase local kit added: ${result.writes.length} files. Start it with ${APEX_DATABASE_SCRIPT}.`);

      if (result.packageJsonRecovered) {
        toast.warning('Apex repaired an invalid package.json before writing the Supabase local kit.');
      }

      return result;
    } finally {
      setBusy(false);
    }
  }

  async function setupPenguin(setup: PenguinSetup) {
    const normalized = parsePenguinSetup(setup);

    if (!normalized) {
      throw new Error('Check the database name, mode, location, permissions and bucket name.');
    }

    setBusy(true);

    try {
      await workbenchStore.waitForExecutionQueue();

      const result = await workbenchStore.queueProjectMutation(async () => {
        const applied = await applyLocalDatabaseKit({
          files: workbenchStore.files.get(),
          writeFile: (absolutePath, content) => workbenchStore.saveFileContent(absolutePath, content),
          setup: normalized,
        });

        const current = readPenguinConfig(workbenchStore.files.get());
        const next = mergePenguinConfig(current, normalized);

        await workbenchStore.saveFileContent(path.join(WORK_DIR, PENGUIN_CONFIG_PATH), formatPenguinConfig(next));

        return applied;
      });

      toast.success(
        `${normalized.name} is configured in ${normalized.mode} mode. ${result.writes.length} database files are ready.`,
      );

      if (result.packageJsonRecovered) {
        toast.warning('Apex repaired an invalid package.json before applying database settings.');
      }

      return result;
    } finally {
      setBusy(false);
    }
  }

  async function savePenguinSettings(patch: PenguinConfigPatch) {
    await workbenchStore.waitForExecutionQueue();
    await workbenchStore.queueProjectMutation(() => {
      const current = readPenguinConfig(workbenchStore.files.get());
      return workbenchStore.saveFileContent(
        path.join(WORK_DIR, PENGUIN_CONFIG_PATH),
        formatPenguinConfig(mergePenguinConfig(current, patch)),
      );
    });
  }

  async function runCommand(command: string, purpose: 'install' | 'run') {
    if (!isAllowedDatabaseCommand(command)) {
      throw new Error('Apex only runs an allowlisted database command.');
    }

    setBusy(true);

    try {
      const result = await callProjectMcpTool(
        'project_run_command',
        { command, purpose },
        { generation: workbenchStore.projectGeneration.get() },
      );

      const details = result.structuredContent as Record<string, unknown> | undefined;

      if (result.isError) {
        throw new Error(typeof details?.error === 'string' ? details.error : `Apex could not run ${command}.`);
      }

      toast.success(
        details?.waitingForInstall
          ? `Apex is finishing an install before it runs ${command}.`
          : `${command} is running in the Apex terminal.`,
      );

      return result;
    } finally {
      setBusy(false);
    }
  }

  async function startLocalServer() {
    await runCommand('npm install', 'install');
    await runCommand(APEX_DATABASE_SCRIPT, 'run');
  }

  async function createMigration() {
    const relativePath = nextMigrationPath(workbenchStore.files.get());

    setBusy(true);

    try {
      await workbenchStore.waitForExecutionQueue();
      await workbenchStore.queueProjectMutation(() =>
        workbenchStore.createFile(path.join(WORK_DIR, relativePath), NEW_MIGRATION_TEMPLATE),
      );
      toast.success(`${relativePath} created and opened in the editor.`);
    } finally {
      setBusy(false);
    }
  }

  async function editSeed() {
    const relative = state.seedPath ? path.relative(WORK_DIR, state.seedPath) : 'supabase/seed.sql';

    setBusy(true);

    try {
      await workbenchStore.waitForExecutionQueue();
      await workbenchStore.queueProjectMutation(async () => {
        if (!state.seedPath) {
          return workbenchStore.createFile(path.join(WORK_DIR, relative), NEW_SEED_TEMPLATE);
        }

        workbenchStore.setSelectedFile(state.seedPath);

        return true;
      });
      toast.success(`${relative} is ready in the editor.`);
    } finally {
      setBusy(false);
    }
  }

  return {
    busy,
    config,
    files,
    plan,
    state,
    createMigration,
    editSeed,
    provision,
    runCommand,
    savePenguinSettings,
    setupPenguin,
    startLocalServer,
  };
}
