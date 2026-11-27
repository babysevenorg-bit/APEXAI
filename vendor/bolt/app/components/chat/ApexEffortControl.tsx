import * as Popover from '@radix-ui/react-popover';
import React from 'react';
import { AGENT_EFFORT_TIERS, getAgentEffortTier, normalizeAgentEffort } from '~/lib/common/agentEffort';
import { classNames } from '~/utils/classNames';

interface ApexEffortControlProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

const QUICK_VALUES = [10, 40, 70, 100];

const TIER_VALUES: Record<(typeof AGENT_EFFORT_TIERS)[number]['id'], number> = {
  eco: 10,
  balanced: 40,
  high: 70,
  max: 100,
};

export function ApexEffortControl({ value, onChange, disabled }: ApexEffortControlProps) {
  const [open, setOpen] = React.useState(false);
  const effort = normalizeAgentEffort(value);
  const tier = getAgentEffortTier(effort);
  const filledSegments = Math.max(1, Math.ceil((effort / 100) * 5));

  function update(next: number) {
    onChange(normalizeAgentEffort(next));
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          title={`Agent effort ${effort}% — ${tier.label}`}
          aria-label={`Agent effort ${effort}%, ${tier.label}`}
          className={classNames(
            'flex h-7 items-center gap-1.5 rounded-md border px-1.5 text-xs transition-colors',
            disabled && 'cursor-not-allowed opacity-50',
            'border-bolt-elements-borderColor bg-bolt-elements-item-backgroundDefault text-bolt-elements-item-contentDefault hover:bg-bolt-elements-item-backgroundActive',
          )}
        >
          <span className="relative inline-flex h-3.5 w-6 items-center rounded-[3px] border border-current px-[2px]">
            <span className="flex h-[8px] w-full gap-[1px]">
              {[0, 1, 2, 3, 4].map((segment) => (
                <span
                  key={segment}
                  className={classNames(
                    'h-full flex-1 rounded-[1px]',
                    segment < filledSegments ? 'bg-current' : 'bg-current opacity-20',
                  )}
                />
              ))}
            </span>
            <span className="absolute -right-[4px] top-[3px] h-[6px] w-[2px] rounded-r bg-current opacity-60" />
          </span>
          <span className="tabular-nums">{effort}%</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={8}
          align="end"
          className={classNames(
            'z-50 w-[min(340px,calc(100vw-24px))] rounded-xl border border-bolt-elements-borderColor p-4 shadow-lg',
            'bg-bolt-elements-background-depth-2 text-bolt-elements-textPrimary',
          )}
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="i-ph:lightning text-base text-bolt-elements-item-contentAccent" />
                <span className="text-sm font-medium">Agent effort</span>
              </div>
              <p className="mt-1 text-[11px] text-bolt-elements-textSecondary">
                Control how deeply Apex works on the next message.
              </p>
            </div>
            <span className="text-xl font-semibold tabular-nums text-bolt-elements-item-contentAccent">{effort}%</span>
          </div>

          <div className="mb-3 flex gap-1">
            {AGENT_EFFORT_TIERS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => update(TIER_VALUES[option.id])}
                className={classNames(
                  'flex-1 rounded-md border px-1 py-1 text-[10px]',
                  option.id === tier.id
                    ? 'border-bolt-elements-item-contentAccent bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent'
                    : 'border-bolt-elements-borderColor text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-3',
                )}
              >
                {option.shortLabel}
              </button>
            ))}
          </div>

          <input
            aria-label="Agent effort percent"
            type="range"
            min={0}
            max={100}
            step={1}
            value={effort}
            onChange={(event) => update(Number(event.target.value))}
            className="w-full accent-bolt-elements-item-contentAccent"
          />
          <div className="mt-1 flex justify-between text-[10px] text-bolt-elements-textTertiary">
            <span>Saves tokens</span>
            <span>Uses more tokens</span>
          </div>

          <div className="mt-3 rounded-lg bg-bolt-elements-background-depth-3 p-2">
            <p className="text-xs font-medium">
              {tier.label} · {effort}%
            </p>
            <p className="mt-1 text-[11px] text-bolt-elements-textSecondary">{tier.description}</p>
          </div>

          <div className="mt-3 flex flex-wrap gap-1">
            {QUICK_VALUES.map((quick) => (
              <button
                key={quick}
                type="button"
                onClick={() => update(quick)}
                className={classNames(
                  'rounded-md px-2 py-1 text-[10px]',
                  effort === quick
                    ? 'bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent'
                    : 'bg-bolt-elements-background-depth-3 text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary',
                )}
              >
                {quick}%
              </button>
            ))}
          </div>

          <p className="mt-3 text-[10px] text-bolt-elements-textTertiary">
            Behavior only: your selected model and approval rules stay unchanged. Applies to the next message.
          </p>
          <Popover.Arrow className="fill-bolt-elements-background-depth-2" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
