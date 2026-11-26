import { useStore } from '@nanostores/react';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { openApexSettings } from '~/lib/apex-navigation';
import {
  DATABASE_CONNECTOR_LABELS,
  destructiveMongoReason,
  destructiveSqlReason,
  type DatabaseProvider,
} from '~/lib/common/databaseConnectors';
import { databaseApiFetch } from '~/lib/services/databaseApi';
import { databaseConnectorStatuses, refreshDatabaseConnectorStatuses } from '~/lib/stores/databaseConnectors';
import type { DatabaseAlert as DatabaseAlertType } from '~/types/actions';
import { classNames } from '~/utils/classNames';

interface Props {
  alert: DatabaseAlertType;
  clearAlert: () => void;
  postMessage: (message: string) => void;
}

interface ApplyResponse {
  error?: string;
  message?: string;
}

/**
 * Review-first alert for Neon and MongoDB actions. It never holds a credential:
 * the server vault resolves secrets when Apply is pressed and returns only a
 * bounded status message.
 */
export function DatabaseAlert({ alert, clearAlert, postMessage }: Props) {
  const statuses = useStore(databaseConnectorStatuses);
  const status = alert.provider === 'supabase' ? undefined : statuses[alert.provider];
  const [isExecuting, setIsExecuting] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [confirmed, setConfirmed] = useState(false);

  const configured = alert.provider === 'supabase' ? true : status?.configured === true;
  const label = DATABASE_CONNECTOR_LABELS[alert.provider];

  useEffect(() => {
    void refreshDatabaseConnectorStatuses();
  }, []);

  const destructiveReason = useMemo(() => {
    if (alert.provider === 'mongodb' || alert.operation === 'collection' || alert.operation === 'import') {
      return destructiveMongoReason(alert.content);
    }

    return destructiveSqlReason(alert.content);
  }, [alert.content, alert.operation, alert.provider]);

  const apply = async () => {
    if (destructiveReason && !confirmed) {
      postMessage(`*Apex blocked the ${label} ${alert.operation} until destructive changes are explicitly confirmed.*`);
      return;
    }

    setIsExecuting(true);

    try {
      const route = alert.operation === 'migration' ? 'migrate' : 'query';

      const response = await databaseApiFetch(`/database/${alert.provider}/${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: alert.provider,
          operation: alert.operation,
          payload: alert.content,
          confirmDestructive: confirmed,
        }),
      });

      const data = (await response.json()) as ApplyResponse;

      if (!response.ok) {
        throw new Error(data.error || `${label} apply failed.`);
      }

      const result = data.message ? ` ${data.message}` : '';
      postMessage(`*Applied the reviewed ${label} ${alert.operation}.${result}*`);
      clearAlert();
    } catch (error) {
      postMessage(
        `*Error applying ${label} ${alert.operation}*\n\`\`\`\n${error instanceof Error ? error.message : String(error)}\n\`\`\`\n`,
      );
    } finally {
      setIsExecuting(false);
    }
  };

  const connect = () => {
    if (alert.provider === 'supabase') {
      document.dispatchEvent(new CustomEvent('open-supabase-connection'));
      return;
    }

    openApexSettings('connectors');
    window.setTimeout(() => {
      document.dispatchEvent(
        new CustomEvent<DatabaseProvider>('open-database-connector', { detail: alert.provider as DatabaseProvider }),
      );
    }, 0);
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -20 }}
        transition={{ duration: 0.3 }}
        className="max-w-chat rounded-lg border-l-2 border-l-[#00E599] border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2"
      >
        <div className="p-4 pb-2">
          <h3 className="text-sm font-medium text-bolt-elements-textPrimary">{alert.title}</h3>
          <p className="mt-1 text-xs text-bolt-elements-textSecondary">{alert.description}</p>
        </div>

        <div className="px-4">
          {!configured ? (
            <div className="rounded-md bg-bolt-elements-background-depth-3 p-3 text-sm text-bolt-elements-textPrimary">
              Connect {label} in Apex settings to apply this {alert.operation}. Credentials stay on the server.
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setIsCollapsed((value) => !value)}
                className="flex w-full items-center gap-2 rounded-md bg-bolt-elements-background-depth-3 p-2 text-left text-sm text-bolt-elements-textPrimary"
              >
                <div className="i-ph:database" />
                <span className="grow">Review {alert.operation}</span>
                <div className={classNames('i-ph:caret-up transition-transform', isCollapsed ? 'rotate-180' : '')} />
              </button>
              {!isCollapsed && (
                <pre className="mt-2 max-h-60 overflow-auto rounded-md bg-bolt-elements-background-depth-4 p-3 font-mono text-xs text-bolt-elements-textSecondary">
                  {alert.content}
                </pre>
              )}
              {status?.source && (
                <p className="mt-2 text-xs text-bolt-elements-textSecondary">
                  Using {status.source === 'apex' ? 'the shared Apex environment' : 'your encrypted credential'}
                  {status.maskedConnectionString ? ` · ${status.maskedConnectionString}` : ''}
                </p>
              )}
            </>
          )}
        </div>

        <div className="p-4">
          {destructiveReason && (
            <label className="mb-3 flex items-start gap-2 text-xs text-bolt-elements-textSecondary">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="mt-0.5"
              />
              <span>{destructiveReason} I have reviewed this exact payload.</span>
            </label>
          )}
          <p className="mb-4 text-sm text-bolt-elements-textSecondary">
            Apex does not run database changes automatically. Review the payload, then apply it explicitly.
          </p>
          <div className="flex gap-2">
            {!configured ? (
              <button
                type="button"
                onClick={connect}
                className="rounded-md bg-[#00E599] px-3 py-2 text-sm font-medium text-[#062B22] hover:bg-[#00c987]"
              >
                Connect {label}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void apply()}
                disabled={isExecuting || Boolean(destructiveReason && !confirmed)}
                className={classNames(
                  'rounded-md bg-[#00E599] px-3 py-2 text-sm font-medium text-[#062B22] hover:bg-[#00c987]',
                  isExecuting || (destructiveReason && !confirmed) ? 'cursor-not-allowed opacity-60' : '',
                )}
              >
                {isExecuting ? 'Applying…' : 'Apply Changes'}
              </button>
            )}
            <button
              type="button"
              onClick={clearAlert}
              disabled={isExecuting}
              className="rounded-md border border-bolt-elements-borderColor px-3 py-2 text-sm text-bolt-elements-textSecondary disabled:opacity-60"
            >
              Dismiss
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
