import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { IconType } from 'react-icons';
import { SiClaudecode, SiGooglegemini } from 'react-icons/si';
import { TbBrandOpenai } from 'react-icons/tb';
import { toast } from 'react-toastify';
import { APEX_LOCAL_AGENTS_UPDATED_EVENT } from '~/lib/common/apexLocalAgents';
import type {
  LocalAgentId,
  LocalAgentLoginResult,
  LocalAgentRunResult,
  LocalAgentStatus,
} from '~/lib/common/apexLocalAgents';
import type { ApexProviderId } from '~/lib/common/apexLocalProviders';
import { classNames } from '~/utils/classNames';

type ProviderId = ApexProviderId;

interface ApexProvider {
  id: ProviderId;
  label: string;
  shortLabel: string;
  configured: boolean;
  userConfigured: boolean;
  source: 'user' | 'apex' | null;
  maskedApiKey?: string;
  baseUrl: string;
  credentialKind: 'apiKey' | 'aws';
  keyPlaceholder: string;
  baseUrlRequired: boolean;
  docsUrl: string;
}

interface ApexActive {
  provider: ProviderId;
  model: string;
  tested?: boolean;
  credentialSource?: 'user' | 'apex';
  updatedAt?: string;
}

interface ApexModel {
  id: string;
  usable: boolean;
  rejectReason?: string;
  tier?: string;
  family?: string;
}

interface ProvidersPayload {
  providers: ApexProvider[];
  active: ApexActive | null;
}

interface ModelsPayload {
  models: ApexModel[];
  source?: 'user' | 'apex';
  activeModelId?: string | null;
}

interface TestPayload {
  ok: boolean;
  content?: string;
  latencyMs?: number;
  error?: string;
}

interface AutoPayload {
  ok: boolean;
  provider?: ProviderId;
  model?: string;
  source?: 'user' | 'apex';
  tried?: string[];
  error?: string;
}

interface ApexConnectionDialogProps {
  open: boolean;
  onClose: () => void;
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  return payload?.error ?? `Request failed (${response.status}).`;
}

const AGENT_ICONS: Record<LocalAgentId, IconType> = {
  codex: TbBrandOpenai,
  'claude-code': SiClaudecode,
  'gemini-cli': SiGooglegemini,
};

const ApexConnectionDialog: React.FC<ApexConnectionDialogProps> = ({ open, onClose }) => {
  const [providers, setProviders] = useState<ApexProvider[]>([]);
  const [active, setActive] = useState<ApexActive | null>(null);
  const [selected, setSelected] = useState<ProviderId>('nvidia');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [awsRegion, setAwsRegion] = useState('');
  const [awsAccessKeyId, setAwsAccessKeyId] = useState('');
  const [awsSecretAccessKey, setAwsSecretAccessKey] = useState('');
  const [awsSessionToken, setAwsSessionToken] = useState('');
  const [models, setModels] = useState<ApexModel[]>([]);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [saving, setSaving] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [activating, setActivating] = useState<string | null>(null);
  const [testedModel, setTestedModel] = useState<string | null>(null);
  const [autoConnect, setAutoConnect] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [agentStatuses, setAgentStatuses] = useState<LocalAgentStatus[]>([]);
  const [agentPrompt, setAgentPrompt] = useState('');
  const [agentApproved, setAgentApproved] = useState(false);
  const [agentSelected, setAgentSelected] = useState('codex');
  const [agentRunning, setAgentRunning] = useState(false);
  const [agentResult, setAgentResult] = useState<LocalAgentRunResult | null>(null);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [agentLoggingIn, setAgentLoggingIn] = useState(false);
  const [agentLogin, setAgentLogin] = useState<LocalAgentLoginResult | null>(null);
  const [agentConnected, setAgentConnected] = useState(false);
  const [agentLoginError, setAgentLoginError] = useState<string | null>(null);

  const selectedProvider = useMemo(
    () => providers.find((provider) => provider.id === selected) ?? null,
    [providers, selected],
  );

  const isAwsProvider = selectedProvider?.credentialKind === 'aws';
  const selectedAgent = agentStatuses.find((agent) => agent.id === agentSelected);

  const loadModels = useCallback(async (provider: ProviderId, silent = false) => {
    setLoadingModels(true);

    if (!silent) {
      setNotice(null);
    }

    try {
      const response = await fetch(`/apex-api/providers/models?provider=${encodeURIComponent(provider)}`, {
        cache: 'no-store',
      });

      if (!response.ok) {
        setModels([]);
        setModelsLoaded(false);

        if (!silent && response.status !== 401) {
          setNotice(await readError(response));
        }

        return;
      }

      const payload = (await response.json()) as ModelsPayload;
      setModels(payload.models ?? []);
      setModelsLoaded(true);
    } catch (error) {
      if (!silent) {
        setNotice(error instanceof Error ? error.message : String(error));
      }
    } finally {
      setLoadingModels(false);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/apex-api/providers', { cache: 'no-store' });

      if (!response.ok) {
        setNotice(await readError(response));
        return;
      }

      const payload = (await response.json()) as ProvidersPayload;
      setProviders(payload.providers ?? []);
      setActive(payload.active ?? null);

      const nextSelected =
        payload.active?.provider ?? payload.providers?.find((item) => item.configured)?.id ?? 'nvidia';
      setSelected(nextSelected);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }, []);

  const loadAgents = useCallback(async () => {
    try {
      const response = await fetch('/apex-api/agents', { cache: 'no-store' });

      if (!response.ok) {
        return;
      }

      const payload = (await response.json().catch(() => ({}))) as { agents?: LocalAgentStatus[] };
      const agents = payload.agents ?? [];
      setAgentStatuses(agents);
      window.dispatchEvent(new Event(APEX_LOCAL_AGENTS_UPDATED_EVENT));
      setAgentConnected(Boolean(agents.find((agent) => agent.id === 'codex')?.authenticated));
      setAgentSelected((current) => {
        const available = agents.find((agent) => agent.available);
        return available?.id ?? current;
      });
    } catch {
      // Agent status is optional; provider configuration still works without it.
    }
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    setNotice(null);
    void load();
    void loadAgents();
  }, [open, load, loadAgents]);

  useEffect(() => {
    if (!open) {
      return;
    }

    setBaseUrl(selectedProvider?.baseUrl ?? '');
    setApiKey('');
    setAwsRegion('');
    setAwsAccessKeyId('');
    setAwsSecretAccessKey('');
    setAwsSessionToken('');
    setModels([]);
    setModelsLoaded(false);
    setTestedModel(null);

    if (selectedProvider?.configured) {
      void loadModels(selected, true);
    }
  }, [open, selected, selectedProvider, loadModels]);

  const autoPick = useCallback(
    async (provider: ProviderId) => {
      setAutoRunning(true);
      setNotice(null);

      try {
        const response = await fetch('/apex-api/providers/auto', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ provider }),
        });

        const payload = (await response.json()) as AutoPayload;

        if (!response.ok || !payload.ok || !payload.model) {
          throw new Error(payload.error ?? (await readError(response)));
        }

        await load();
        setNotice(
          `Auto-selected ${payload.model}${payload.source === 'apex' ? ' with the free Apex key' : ' with your key'}.`,
        );
        toast.success('Apex model activated');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setNotice(message);
        toast.error(message);
      } finally {
        setAutoRunning(false);
      }
    },
    [load],
  );

  const saveKey = useCallback(
    async (keyOverride?: string) => {
      const key = (keyOverride ?? apiKey).trim();

      const body = isAwsProvider
        ? {
            provider: selected,
            region: awsRegion.trim(),
            accessKeyId: awsAccessKeyId.trim(),
            secretAccessKey: awsSecretAccessKey.trim(),
            sessionToken: awsSessionToken.trim(),
          }
        : { provider: selected, apiKey: key, baseUrl };

      if (isAwsProvider ? !awsAccessKeyId.trim() || !awsSecretAccessKey.trim() : !key) {
        return;
      }

      setSaving(true);
      setNotice(null);

      try {
        const response = await fetch('/apex-api/providers', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });

        if (!response.ok) {
          throw new Error(await readError(response));
        }

        setApiKey('');
        setAwsSecretAccessKey('');
        await load();
        setNotice(`${selectedProvider?.label ?? selected} connected. Credentials are encrypted on this device.`);
        toast.success(`${selectedProvider?.label ?? selected} connected`);
        await loadModels(selected);

        if (autoConnect) {
          await autoPick(selected);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setNotice(message);
        toast.error(message);
      } finally {
        setSaving(false);
      }
    },
    [
      apiKey,
      selected,
      selectedProvider,
      baseUrl,
      isAwsProvider,
      awsRegion,
      awsAccessKeyId,
      awsSecretAccessKey,
      awsSessionToken,
      load,
      loadModels,
      autoConnect,
      autoPick,
    ],
  );

  const removeKey = useCallback(async () => {
    setSaving(true);
    setNotice(null);

    try {
      const response = await fetch('/apex-api/providers', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: selected }),
      });

      if (!response.ok) {
        throw new Error(await readError(response));
      }

      setModels([]);
      setModelsLoaded(false);
      setTestedModel(null);
      await load();
      setNotice('Stored credentials removed. The free Apex key may still be available for NVIDIA.');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }, [selected, load]);

  const testModel = useCallback(
    async (model: string) => {
      setTesting(model);
      setNotice(null);

      try {
        const response = await fetch('/apex-api/providers/test', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ provider: selected, model }),
        });

        const payload = (await response.json()) as TestPayload;

        if (!response.ok || !payload.ok) {
          throw new Error(payload.error ?? (await readError(response)));
        }

        setTestedModel(model);
        setNotice(`${model} responded in ${payload.latencyMs ?? 0} ms: ${payload.content ?? 'OK'}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setNotice(message);
      } finally {
        setTesting(null);
      }
    },
    [selected],
  );

  const activateModel = useCallback(
    async (model: string) => {
      setActivating(model);
      setNotice(null);

      try {
        const response = await fetch('/apex-api/providers/active', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            provider: selected,
            model,
            tested: testedModel === model,
            credentialSource: selectedProvider?.source === 'apex' ? 'apex' : undefined,
          }),
        });

        if (!response.ok) {
          throw new Error(await readError(response));
        }

        await load();
        setNotice(`${model} is now active. New chats will use it.`);
        toast.success('Apex model activated');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setNotice(message);
        toast.error(message);
      } finally {
        setActivating(null);
      }
    },
    [selected, selectedProvider, testedModel, load],
  );

  const clearActive = useCallback(async () => {
    setNotice(null);

    try {
      const response = await fetch('/apex-api/providers/active', { method: 'DELETE' });

      if (!response.ok) {
        throw new Error(await readError(response));
      }

      await load();
      setNotice('Activation cleared. Apex will use its default model.');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice(message);
    }
  }, [load]);

  const runAgent = useCallback(async () => {
    const prompt = agentPrompt.trim();

    if (!prompt) {
      setAgentError('Enter a task for the selected local agent.');
      return;
    }

    if (!agentApproved) {
      setAgentError('Approve this one-time run before starting it.');
      return;
    }

    setAgentRunning(true);
    setAgentError(null);
    setAgentResult(null);

    try {
      const response = await fetch('/apex-api/agents/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agent: agentSelected, prompt, confirmed: true }),
      });

      const payload = (await response.json()) as LocalAgentRunResult & { error?: string };

      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? (await readError(response)));
      }

      setAgentResult(payload);
      setAgentPrompt('');
      setAgentApproved(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setAgentError(message);
      toast.error(message);
    } finally {
      setAgentRunning(false);
    }
  }, [agentPrompt, agentApproved, agentSelected]);

  const connectCodex = useCallback(async () => {
    setAgentLoggingIn(true);
    setAgentLoginError(null);
    setAgentLogin(null);
    setAgentConnected(false);

    try {
      const response = await fetch('/apex-api/agents/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agent: 'codex' }),
      });

      const payload = (await response.json()) as LocalAgentLoginResult & { error?: string };

      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? (await readError(response)));
      }

      setAgentLogin(payload);
      toast.success('Codex sign-in opened');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setAgentLoginError(message);
      toast.error(message);
    } finally {
      setAgentLoggingIn(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !agentLogin?.ok || agentConnected) {
      return undefined;
    }

    let cancelled = false;
    let attempts = 0;

    const timer = window.setInterval(async () => {
      if (!cancelled) {
        attempts += 1;

        try {
          const response = await fetch('/apex-api/agents', { cache: 'no-store' });

          if (response.ok) {
            const payload = (await response.json()) as { agents?: LocalAgentStatus[] };
            const agents = payload.agents ?? [];
            setAgentStatuses(agents);
            window.dispatchEvent(new Event(APEX_LOCAL_AGENTS_UPDATED_EVENT));

            const codex = agents.find((agent) => agent.id === 'codex');

            if (codex?.authenticated) {
              setAgentConnected(true);
              toast.success('Codex connected to ChatGPT');
              window.clearInterval(timer);
            } else if (attempts >= 450) {
              setAgentLoginError('Sign-in did not finish. Start a new code and try again.');
              window.clearInterval(timer);
            }
          }
        } catch {
          // Keep polling; transient status failures should not cancel sign-in.
        }
      }
    }, 2000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, agentLogin?.ok, agentConnected]);

  const handleKeyPaste = useCallback(
    (event: React.ClipboardEvent<HTMLInputElement>) => {
      const pasted = event.clipboardData.getData('text').trim();

      if (!autoConnect || saving || autoRunning || isAwsProvider || pasted.length < 12 || /\s/.test(pasted)) {
        return;
      }

      event.preventDefault();
      setApiKey(pasted);
      void saveKey(pasted);
    },
    [autoConnect, saving, autoRunning, isAwsProvider, saveKey],
  );

  if (!open) {
    return null;
  }

  const activeLabel = active ? `${active.provider} · ${active.model}` : 'None';

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 sm:p-8" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Close Apex API Keys"
        className="absolute inset-0 cursor-default bg-black/70"
        onClick={onClose}
      />

      <div
        className={classNames(
          'relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border border-bolt-elements-borderColor',
          'bg-bolt-elements-background-depth-1 p-5 shadow-2xl',
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-bolt-elements-textPrimary">Apex API Keys</h3>
            <p className="mt-1 text-xs text-bolt-elements-textSecondary">
              Keys are verified by Apex and encrypted on this device. Only masked previews are shown here.
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg px-2 py-1 text-sm text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-3"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-3 py-2 text-xs">
          <span className="text-bolt-elements-textSecondary">Active for workbench</span>
          <code className="text-bolt-elements-textPrimary">{activeLabel}</code>
          {active ? (
            <button
              type="button"
              className="ml-auto text-purple-500 hover:underline"
              onClick={() => void clearActive()}
            >
              Clear
            </button>
          ) : null}
        </div>

        {notice ? (
          <div className="mt-3 rounded-lg border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-xs text-bolt-elements-textPrimary">
            {notice}
          </div>
        ) : null}

        <div className="mt-5 flex max-h-32 flex-wrap gap-2 overflow-y-auto" role="tablist" aria-label="Apex providers">
          {providers.length ? (
            providers.map((provider) => (
              <button
                key={provider.id}
                type="button"
                role="tab"
                aria-selected={selected === provider.id}
                className={classNames(
                  'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                  selected === provider.id
                    ? 'bg-purple-500/15 text-purple-500'
                    : 'text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-2',
                )}
                onClick={() => setSelected(provider.id)}
              >
                {provider.shortLabel}
                {provider.configured ? (
                  <span className="ml-1 text-[10px] text-green-500" title="Connected" aria-label="Connected">
                    ✓
                  </span>
                ) : null}
              </button>
            ))
          ) : (
            <span className="text-xs text-bolt-elements-textSecondary">Loading providers...</span>
          )}
        </div>

        {selectedProvider ? (
          <div className="mt-4 space-y-3 rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-bolt-elements-textSecondary">
              <span>{selectedProvider.label}</span>
              {selectedProvider.configured ? (
                <span className="rounded-full bg-green-500/10 px-2 py-0.5 text-[10px] font-medium text-green-500">
                  Connected
                </span>
              ) : (
                <span className="rounded-full bg-bolt-elements-background-depth-3 px-2 py-0.5 text-[10px] text-bolt-elements-textTertiary">
                  Not connected
                </span>
              )}
              {selectedProvider.source === 'apex' ? (
                <span className="rounded-full bg-purple-500/10 px-2 py-0.5 text-[10px] text-purple-500">
                  Apex free key
                </span>
              ) : null}
              {selectedProvider.maskedApiKey ? (
                <code className="text-bolt-elements-textPrimary">{selectedProvider.maskedApiKey}</code>
              ) : (
                <span>No key saved</span>
              )}
              <a
                className="ml-auto text-purple-500 hover:underline"
                href={selectedProvider.docsUrl}
                target="_blank"
                rel="noreferrer"
              >
                Get a key
              </a>
            </div>

            {isAwsProvider ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs text-bolt-elements-textSecondary">
                  AWS region
                  <input
                    type="text"
                    value={awsRegion}
                    onChange={(event) => setAwsRegion(event.target.value)}
                    placeholder="us-east-1"
                    autoComplete="off"
                    spellCheck={false}
                    className="mt-1 w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 px-3 py-2 text-sm text-bolt-elements-textPrimary outline-none focus:border-purple-500"
                  />
                </label>
                <label className="block text-xs text-bolt-elements-textSecondary">
                  Access key ID
                  <input
                    type="text"
                    value={awsAccessKeyId}
                    onChange={(event) => setAwsAccessKeyId(event.target.value)}
                    placeholder="AKIA..."
                    autoComplete="off"
                    spellCheck={false}
                    className="mt-1 w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 px-3 py-2 text-sm text-bolt-elements-textPrimary outline-none focus:border-purple-500"
                  />
                </label>
                <label className="block text-xs text-bolt-elements-textSecondary">
                  Secret access key
                  <input
                    type="password"
                    value={awsSecretAccessKey}
                    onChange={(event) => setAwsSecretAccessKey(event.target.value)}
                    placeholder="AWS secret access key"
                    autoComplete="off"
                    spellCheck={false}
                    className="mt-1 w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 px-3 py-2 text-sm text-bolt-elements-textPrimary outline-none focus:border-purple-500"
                  />
                </label>
                <label className="block text-xs text-bolt-elements-textSecondary">
                  Session token (optional)
                  <input
                    type="password"
                    value={awsSessionToken}
                    onChange={(event) => setAwsSessionToken(event.target.value)}
                    placeholder="For temporary credentials"
                    autoComplete="off"
                    spellCheck={false}
                    className="mt-1 w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 px-3 py-2 text-sm text-bolt-elements-textPrimary outline-none focus:border-purple-500"
                  />
                </label>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs text-bolt-elements-textSecondary">
                  API key
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    onPaste={handleKeyPaste}
                    placeholder={selectedProvider?.keyPlaceholder ?? 'API key'}
                    autoComplete="off"
                    spellCheck={false}
                    className="mt-1 w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 px-3 py-2 text-sm text-bolt-elements-textPrimary outline-none focus:border-purple-500"
                  />
                </label>
                <label className="block text-xs text-bolt-elements-textSecondary">
                  Base URL
                  <input
                    type="url"
                    value={baseUrl}
                    onChange={(event) => setBaseUrl(event.target.value)}
                    placeholder={selectedProvider?.baseUrlRequired ? 'https://.../v1' : undefined}
                    className="mt-1 w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 px-3 py-2 text-sm text-bolt-elements-textPrimary outline-none focus:border-purple-500"
                  />
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={
                  saving ||
                  autoRunning ||
                  (isAwsProvider
                    ? !awsRegion.trim() || !awsAccessKeyId.trim() || !awsSecretAccessKey.trim()
                    : !apiKey.trim())
                }
                className="rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                onClick={() => void saveKey()}
              >
                {saving ? 'Saving...' : 'Save key'}
              </button>
              <label className="flex items-center gap-1.5 text-xs text-bolt-elements-textSecondary">
                <input
                  type="checkbox"
                  checked={autoConnect}
                  onChange={(event) => setAutoConnect(event.target.checked)}
                />
                Auto-pick a working model
              </label>
              {selectedProvider.userConfigured ? (
                <button
                  type="button"
                  disabled={saving}
                  className="ml-auto text-xs text-red-400 hover:underline disabled:opacity-50"
                  onClick={() => void removeKey()}
                >
                  Remove saved key
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="mt-5">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-medium text-bolt-elements-textPrimary">Models</h4>
            <button
              type="button"
              disabled={autoRunning || !selectedProvider?.configured}
              className="rounded-lg border border-purple-500/40 px-2 py-1 text-xs text-purple-500 disabled:opacity-50"
              onClick={() => void autoPick(selected)}
            >
              {autoRunning ? 'Testing models...' : 'Auto-pick working model'}
            </button>
            <button
              type="button"
              disabled={loadingModels || !selectedProvider?.configured}
              className="text-xs text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary disabled:opacity-50"
              onClick={() => void loadModels(selected)}
            >
              {loadingModels ? 'Loading...' : 'Refresh models'}
            </button>
          </div>

          {modelsLoaded && !models.length ? (
            <p className="mt-3 text-xs text-bolt-elements-textSecondary">
              No models were returned. Save a valid key or refresh the catalog.
            </p>
          ) : null}

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {models.slice(0, 20).map((model) => (
              <div
                key={model.id}
                className="flex flex-col gap-2 rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3"
              >
                <div className="min-w-0">
                  <code className="block truncate text-xs text-bolt-elements-textPrimary" title={model.id}>
                    {model.id}
                  </code>
                  <span className="text-[11px] text-bolt-elements-textSecondary">
                    {model.usable ? (model.tier ?? 'model') : (model.rejectReason ?? 'Unavailable')}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={!model.usable || testing === model.id}
                    className="rounded-lg border border-bolt-elements-borderColor px-2 py-1 text-[11px] text-bolt-elements-textSecondary disabled:opacity-50"
                    onClick={() => void testModel(model.id)}
                  >
                    {testing === model.id ? 'Testing...' : 'Test'}
                  </button>
                  <button
                    type="button"
                    disabled={!model.usable || testedModel !== model.id || activating === model.id}
                    className="rounded-lg bg-purple-500/15 px-2 py-1 text-[11px] font-medium text-purple-500 disabled:opacity-50"
                    onClick={() => void activateModel(model.id)}
                  >
                    {activating === model.id ? 'Activating...' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-medium text-bolt-elements-textPrimary">Bring your own coding agent</h4>
            {selectedAgent?.authenticated ? (
              <span className="rounded-full bg-green-500/10 px-2 py-0.5 text-[10px] font-medium text-green-500">
                Connected
              </span>
            ) : (
              <span className="rounded-full bg-bolt-elements-background-depth-3 px-2 py-0.5 text-[10px] text-bolt-elements-textTertiary">
                Optional
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-bolt-elements-textSecondary">
            Apex works on its own with free NVIDIA models. These optional helpers use your existing Codex, Claude Code,
            or Gemini CLI sign-in — no external API key to add here. Once connected, choose them from the engine menu on
            the main prompt. Each run needs your approval, and Apex never passes its provider keys to these CLIs.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {agentStatuses.length ? (
              agentStatuses.map((agent) => {
                const AgentIcon = AGENT_ICONS[agent.id];

                return (
                  <button
                    key={agent.id}
                    type="button"
                    aria-pressed={agentSelected === agent.id}
                    disabled={!agent.available}
                    className={classNames(
                      'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs',
                      agentSelected === agent.id
                        ? 'bg-purple-500/15 text-purple-500'
                        : 'text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-3',
                      !agent.available ? 'cursor-not-allowed opacity-50' : '',
                    )}
                    onClick={() => {
                      setAgentSelected(agent.id);
                      setAgentApproved(false);
                      setAgentResult(null);
                      setAgentError(null);
                    }}
                    title={agent.detail}
                  >
                    <AgentIcon className="text-sm" aria-hidden="true" />
                    <span>{agent.shortLabel}</span>
                    <span className="text-[11px] text-bolt-elements-textTertiary">
                      {!agent.available
                        ? 'Not installed'
                        : agent.authenticated === false
                          ? 'Sign in needed'
                          : 'Connected'}
                    </span>
                  </button>
                );
              })
            ) : (
              <span className="text-xs text-bolt-elements-textSecondary">Checking installed agents...</span>
            )}
          </div>

          {agentSelected === 'codex' ? (
            <div className="mt-3 rounded-lg border border-purple-500/25 bg-bolt-elements-background-depth-3 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={agentLoggingIn}
                  className="flex items-center gap-1.5 rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  onClick={() => void connectCodex()}
                >
                  <TbBrandOpenai className="text-sm" aria-hidden="true" />
                  {agentLoggingIn
                    ? 'Opening sign-in...'
                    : agentConnected || selectedAgent?.authenticated
                      ? 'Reconnect ChatGPT'
                      : 'Continue with ChatGPT'}
                </button>
                {agentLogin?.url ? (
                  <a
                    className="text-xs text-purple-500 hover:underline"
                    href={agentLogin.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open sign-in page
                  </a>
                ) : null}
              </div>

              <p className="mt-2 text-[11px] text-bolt-elements-textTertiary">
                No API key needed. Codex uses your ChatGPT sign-in; Apex stays the main app and these agents stay
                optional.
              </p>

              {agentLogin?.code ? (
                <p className="mt-2 text-xs text-bolt-elements-textSecondary">
                  Sign in to ChatGPT, then enter code{' '}
                  <code className="rounded bg-bolt-elements-background-depth-2 px-1.5 py-0.5 text-bolt-elements-textPrimary">
                    {agentLogin.code}
                  </code>
                  . {agentConnected ? 'Codex is connected to ChatGPT.' : 'Waiting for the browser sign-in to finish...'}
                </p>
              ) : null}

              {agentLoginError ? <p className="mt-2 text-xs text-red-400">{agentLoginError}</p> : null}
            </div>
          ) : null}

          <label className="mt-3 block text-xs text-bolt-elements-textSecondary">
            Task for {selectedAgent?.shortLabel ?? 'your agent'}
            <textarea
              value={agentPrompt}
              onChange={(event) => setAgentPrompt(event.target.value)}
              rows={3}
              placeholder={`Give ${selectedAgent?.shortLabel ?? 'the agent'} a one-time task in its Apex workspace.`}
              className="mt-1 w-full resize-y rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 px-3 py-2 text-sm text-bolt-elements-textPrimary outline-none focus:border-purple-500"
            />
          </label>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-bolt-elements-textSecondary">
              <input
                type="checkbox"
                checked={agentApproved}
                onChange={(event) => setAgentApproved(event.target.checked)}
              />
              I approve this one-time run
            </label>
            <button
              type="button"
              disabled={
                agentRunning ||
                !agentApproved ||
                !agentPrompt.trim() ||
                !selectedAgent?.available ||
                selectedAgent.authenticated === false
              }
              className="rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              onClick={() => void runAgent()}
            >
              {agentRunning ? 'Running agent...' : 'Run approved task'}
            </button>
            {selectedAgent ? (
              <a
                className="ml-auto text-xs text-purple-500 hover:underline"
                href={selectedAgent.docsUrl}
                target="_blank"
                rel="noreferrer"
              >
                Agent setup
              </a>
            ) : null}
          </div>

          {agentError ? <p className="mt-2 text-xs text-red-400">{agentError}</p> : null}
          {agentResult ? (
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-bolt-elements-background-depth-3 p-2 text-[11px] text-bolt-elements-textPrimary">
              {agentResult.output.trim() || 'The agent finished without output.'}
            </pre>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default ApexConnectionDialog;
