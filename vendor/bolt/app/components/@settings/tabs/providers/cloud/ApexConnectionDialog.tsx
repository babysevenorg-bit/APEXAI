import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { classNames } from '~/utils/classNames';

type ProviderId = 'nvidia' | 'openrouter';

interface ApexProvider {
  id: ProviderId;
  label: string;
  shortLabel: string;
  configured: boolean;
  userConfigured: boolean;
  source: 'user' | 'apex' | null;
  maskedApiKey?: string;
  baseUrl: string;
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

const ApexConnectionDialog: React.FC<ApexConnectionDialogProps> = ({ open, onClose }) => {
  const [providers, setProviders] = useState<ApexProvider[]>([]);
  const [active, setActive] = useState<ApexActive | null>(null);
  const [selected, setSelected] = useState<ProviderId>('nvidia');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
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

  const selectedProvider = useMemo(
    () => providers.find((provider) => provider.id === selected) ?? null,
    [providers, selected],
  );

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

  useEffect(() => {
    if (!open) {
      return;
    }

    setNotice(null);
    void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) {
      return;
    }

    setBaseUrl(selectedProvider?.baseUrl ?? '');
    setApiKey('');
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

      if (!key) {
        return;
      }

      setSaving(true);
      setNotice(null);

      try {
        const response = await fetch('/apex-api/providers', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ provider: selected, apiKey: key, baseUrl }),
        });

        if (!response.ok) {
          throw new Error(await readError(response));
        }

        setApiKey('');
        await load();
        setNotice('Key verified and encrypted in Apex. Pulling models...');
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
    [apiKey, selected, baseUrl, load, loadModels, autoConnect, autoPick],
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
      setNotice('Stored key removed. The free Apex key may still be available for NVIDIA.');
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

  const handleKeyPaste = useCallback(
    (event: React.ClipboardEvent<HTMLInputElement>) => {
      const pasted = event.clipboardData.getData('text').trim();

      if (!autoConnect || saving || autoRunning || !/^(nvapi-|sk-or-)/i.test(pasted)) {
        return;
      }

      event.preventDefault();
      setApiKey(pasted);
      void saveKey(pasted);
    },
    [autoConnect, saving, autoRunning, saveKey],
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

        <div className="mt-5 flex gap-2" role="tablist" aria-label="Apex providers">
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
                {provider.configured ? ' •' : ''}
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

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-bolt-elements-textSecondary">
                API key
                <input
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  onPaste={handleKeyPaste}
                  placeholder={selectedProvider.id === 'nvidia' ? 'nvapi-...' : 'sk-or-...'}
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
                  className="mt-1 w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 px-3 py-2 text-sm text-bolt-elements-textPrimary outline-none focus:border-purple-500"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!apiKey.trim() || saving || autoRunning}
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
      </div>
    </div>
  );
};

export default ApexConnectionDialog;
