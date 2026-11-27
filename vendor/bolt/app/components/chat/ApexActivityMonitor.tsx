import * as Popover from '@radix-ui/react-popover';
import React from 'react';
import type { AgentActivity } from './toolActivity';
import { classNames } from '~/utils/classNames';

interface ApexActivityMonitorProps {
  activities: AgentActivity[];
  isStreaming: boolean;
}

const STATE_ICON: Record<AgentActivity['state'], string> = {
  thinking: 'i-svg-spinners:90-ring-with-bg',
  'approval-needed': 'i-ph:hand',
  'tool-pending': 'i-svg-spinners:90-ring-with-bg',
  'process-running': 'i-ph:play',
  done: 'i-ph:check',
  error: 'i-ph:x',
};

const STATE_TEXT: Record<AgentActivity['state'], string> = {
  thinking: 'Working',
  'approval-needed': 'Needs you',
  'tool-pending': 'Starting',
  'process-running': 'Still running',
  done: 'Done',
  error: 'Failed',
};

export function ApexActivityMonitor({ activities, isStreaming }: ApexActivityMonitorProps) {
  const [open, setOpen] = React.useState(false);
  const runningCount = activities.filter((activity) => activity.stillRunning).length;
  const active = isStreaming || runningCount > 0;

  function jumpToActivity(activity: AgentActivity) {
    setOpen(false);

    if (activity.id === 'apex-thinking' || typeof document === 'undefined') {
      return;
    }

    const row = document.querySelector(`[data-agent-activity-id=${JSON.stringify(activity.id)}]`);
    row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Apex activity"
          aria-label={active ? `Apex activity: ${runningCount || 1} running` : 'Apex activity'}
          className={classNames(
            'relative flex h-7 items-center gap-1 rounded-md px-1.5 text-xs transition-colors',
            active
              ? 'bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent'
              : 'bg-bolt-elements-item-backgroundDefault text-bolt-elements-item-contentDefault hover:bg-bolt-elements-item-backgroundActive',
          )}
        >
          <span className={classNames(active ? 'i-ph:terminal-window' : 'i-ph:terminal', 'text-base')} />
          {runningCount > 0 && (
            <span className="min-w-[16px] rounded-full bg-bolt-elements-background-depth-3 px-1 text-[10px] leading-4">
              {runningCount}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={8}
          align="end"
          className={classNames(
            'z-50 w-[min(380px,calc(100vw-24px))] rounded-xl border border-bolt-elements-borderColor p-3 shadow-lg',
            'bg-bolt-elements-background-depth-2 text-bolt-elements-textPrimary',
          )}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="i-ph:terminal-window text-base text-bolt-elements-item-contentAccent" />
              <span className="text-sm font-medium">Apex activity</span>
            </div>
            {runningCount > 0 ? (
              <span className="flex items-center gap-1 rounded-full bg-bolt-elements-item-backgroundAccent px-2 py-0.5 text-[10px] text-bolt-elements-item-contentAccent">
                <span className="i-svg-spinners:90-ring-with-bg" />
                Still running
              </span>
            ) : (
              <span className="text-[10px] text-bolt-elements-textTertiary">All caught up</span>
            )}
          </div>

          {activities.length === 0 ? (
            <p className="py-3 text-xs text-bolt-elements-textSecondary">
              {isStreaming
                ? 'Apex is preparing the next step.'
                : 'No tools are running. Send a message to start a build.'}
            </p>
          ) : (
            <ul className="max-h-[320px] space-y-1 overflow-y-auto">
              {activities.map((activity) => (
                <li key={activity.id}>
                  <button
                    type="button"
                    onClick={() => jumpToActivity(activity)}
                    className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left hover:bg-bolt-elements-background-depth-3"
                  >
                    <span
                      className={classNames(
                        STATE_ICON[activity.state],
                        activity.stillRunning
                          ? 'mt-0.5 text-bolt-elements-item-contentAccent'
                          : activity.state === 'error'
                            ? 'mt-0.5 text-bolt-elements-icon-error'
                            : 'mt-0.5 text-bolt-elements-textTertiary',
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs text-bolt-elements-textPrimary">{activity.label}</span>
                      <span className="block text-[10px] text-bolt-elements-textTertiary">
                        {activity.source === 'agent' ? 'Apex agent' : 'Project tool'} · {STATE_TEXT[activity.state]}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <p className="mt-2 border-t border-bolt-elements-borderColor pt-2 text-[10px] text-bolt-elements-textTertiary">
            Select an item to jump to its tool row. Nothing here launches a background agent.
          </p>
          <Popover.Arrow className="fill-bolt-elements-background-depth-2" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
