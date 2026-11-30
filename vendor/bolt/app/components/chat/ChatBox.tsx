import { useStore } from '@nanostores/react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import React from 'react';
import type { IconType } from 'react-icons';
import { SiClaudecode, SiGooglegemini } from 'react-icons/si';
import { TbBrandOpenai } from 'react-icons/tb';
import { ClientOnly } from 'remix-utils/client-only';
import { APIKeyManager } from './APIKeyManager';
import { ApexActivityMonitor } from './ApexActivityMonitor';
import { ApexEffortControl } from './ApexEffortControl';
import { AttachmentMenu } from './AttachmentMenu';
import styles from './BaseChat.module.scss';
import FilePreview from './FilePreview';
import { McpTools } from './MCPTools';
import { ScreenshotStateManager } from './ScreenshotStateManager';
import { SendButton } from './SendButton.client';
import { SupabaseConnection } from './SupabaseConnection';
import { TerminalContextAttachments } from './TerminalContextAttachments';
import { ToolAccessMenu } from './ToolAccessMenu';
import type { AgentActivity } from './toolActivity';
import { ModelSelector } from '~/components/chat/ModelSelector';
import { SpeechRecognitionButton } from '~/components/chat/SpeechRecognition';
import { ColorSchemeDialog } from '~/components/ui/ColorSchemeDialog';
import { IconButton } from '~/components/ui/IconButton';
import { ExpoQrModal } from '~/components/workbench/ExpoQrModal';
import type { ElementInfo } from '~/components/workbench/Inspector';
import { SpiderIntroModal } from '~/components/workbench/SpiderIntroModal';
import { SpiderPanel } from '~/components/workbench/SpiderPanel';
import { DEFAULT_AGENT_EFFORT, normalizeAgentEffort } from '~/lib/common/agentEffort';
import { APEX_LOCAL_AGENT_PLACEHOLDERS } from '~/lib/common/apexLocalAgents';
import type { LocalAgentId, LocalAgentRunView, LocalAgentStatus } from '~/lib/common/apexLocalAgents';
import { SPIDER_PLUGIN_ID } from '~/lib/plugins/spider';
import { APEX_SPIDER_TRY_PROMPT, hasSeenSpiderIntro, markSpiderIntroSeen } from '~/lib/plugins/spiderEvents';
import { databaseViewerUrl, openDatabaseViewer, selectReadyDatabasePreview } from '~/lib/stores/databaseViewer';
import { isGitHubConnected } from '~/lib/stores/githubConnection';
import { isGitLabConnected } from '~/lib/stores/gitlabConnection';
import { useMCPStore, type ConnectorId } from '~/lib/stores/mcp';
import { netlifyConnection } from '~/lib/stores/netlify';
import { usePluginStore } from '~/lib/stores/plugins';
import { expoUrlAtom } from '~/lib/stores/qrCodeStore';
import { LOCAL_PROVIDERS } from '~/lib/stores/settings';
import { useSpiderStore } from '~/lib/stores/spider';
import {
  checkSupabaseServerCredential,
  supabaseConnection,
  supabaseServerCredentialAvailable,
} from '~/lib/stores/supabase';
import { terminalContextAttachments } from '~/lib/stores/terminalContext';
import { vercelConnection } from '~/lib/stores/vercel';
import { workbenchStore } from '~/lib/stores/workbench';
import type { DesignScheme } from '~/types/design-scheme';
import type { ProviderInfo } from '~/types/model';
import { classNames } from '~/utils/classNames';
import { PROVIDER_LIST } from '~/utils/constants';

interface ChatBoxProps {
  isModelSettingsCollapsed: boolean;
  setIsModelSettingsCollapsed: (collapsed: boolean) => void;
  provider: any;
  providerList: any[];
  modelList: any[];
  apiKeys: Record<string, string>;
  isModelLoading: string | undefined;
  onApiKeysChange: (providerName: string, apiKey: string) => void;
  uploadedFiles: File[];
  imageDataList: string[];
  textareaRef: React.RefObject<HTMLTextAreaElement | null> | undefined;
  input: string;
  handlePaste: (e: React.ClipboardEvent) => void;
  TEXTAREA_MIN_HEIGHT: number;
  TEXTAREA_MAX_HEIGHT: number;
  isStreaming: boolean;
  handleSendMessage: (event: React.UIEvent, messageInput?: string) => void;
  isListening: boolean;
  startListening: () => void;
  stopListening: () => void;
  chatStarted: boolean;
  exportChat?: () => void;
  qrModalOpen: boolean;
  setQrModalOpen: (open: boolean) => void;
  handleFileUpload: () => void;
  setProvider?: ((provider: ProviderInfo) => void) | undefined;
  model?: string | undefined;
  setModel?: ((model: string) => void) | undefined;
  setUploadedFiles?: ((files: File[]) => void) | undefined;
  setImageDataList?: ((dataList: string[]) => void) | undefined;
  handleInputChange?: ((event: React.ChangeEvent<HTMLTextAreaElement>) => void) | undefined;
  handleStop?: (() => void) | undefined;
  enhancingPrompt?: boolean | undefined;
  enhancePrompt?: (() => void) | undefined;
  chatMode?: 'discuss' | 'build';
  setChatMode?: (mode: 'discuss' | 'build') => void;
  agentMode?: boolean;
  setAgentMode?: (enabled: boolean) => void;
  agentEffort?: number;
  setAgentEffort?: (value: number) => void;
  agentActivities?: AgentActivity[];
  localAgents?: LocalAgentStatus[];
  selectedLocalAgent?: LocalAgentId | null;
  setSelectedLocalAgent?: (agent: LocalAgentId | null) => void;
  localAgentBusy?: boolean;
  localAgentRun?: LocalAgentRunView | null;
  pendingLocalAgentPrompt?: string | null;
  useApexTools?: boolean;
  onUseApexToolsChange?: (enabled: boolean) => void;
  onApproveLocalAgent?: () => void;
  onCancelLocalAgent?: () => void;
  onStopLocalAgentRun?: () => void;
  onDismissLocalAgentRun?: () => void;
  designScheme?: DesignScheme;
  setDesignScheme?: (scheme: DesignScheme) => void;
  selectedElement?: ElementInfo | null;
  setSelectedElement?: ((element: ElementInfo | null) => void) | undefined;
}

const LOCAL_AGENT_ICONS: Record<LocalAgentId, IconType> = {
  codex: TbBrandOpenai,
  'claude-code': SiClaudecode,
  'gemini-cli': SiGooglegemini,
};

export const ChatBox: React.FC<ChatBoxProps> = (props) => {
  const selectedLocalAgentStatus = props.localAgents?.find((agent) => agent.id === props.selectedLocalAgent);
  const SelectedLocalAgentIcon = props.selectedLocalAgent ? LOCAL_AGENT_ICONS[props.selectedLocalAgent] : null;
  const [isMcpToolsOpen, setIsMcpToolsOpen] = React.useState(false);
  const [spiderIntroOpen, setSpiderIntroOpen] = React.useState(false);
  const [spiderIntroBusy, setSpiderIntroBusy] = React.useState(false);
  const [spiderIntroError, setSpiderIntroError] = React.useState<string | null>(null);
  const mcpToolsInitialized = useMCPStore((state) => state.isInitialized);
  const mcpSettings = useMCPStore((state) => state.settings);
  const attachedTerminalContexts = useStore(terminalContextAttachments);
  const setWebSearchEnabled = useMCPStore((state) => state.setWebSearchEnabled);
  const setConnectorEnabled = useMCPStore((state) => state.setConnectorEnabled);
  const serverTools = useMCPStore((state) => state.serverTools);
  const supabaseConnectionState = useStore(supabaseConnection);
  const supabaseConnected = !!supabaseConnectionState.isConnected;
  const supabaseServerAvailable = useStore(supabaseServerCredentialAvailable);
  const githubConnected = useStore(isGitHubConnected);
  const gitlabConnected = useStore(isGitLabConnected);
  const vercelConnected = !!useStore(vercelConnection).user;
  const netlifyConnected = !!useStore(netlifyConnection).user;
  const expoUrl = useStore(expoUrlAtom);
  const readyDatabasePreview = selectReadyDatabasePreview(useStore(workbenchStore.previews));
  const databaseViewerAvailable = readyDatabasePreview ? !!databaseViewerUrl(readyDatabasePreview) : false;

  const spiderEnabled = usePluginStore((state) =>
    state.plugins.some((plugin) => plugin.id === SPIDER_PLUGIN_ID && plugin.enabled),
  );

  const pluginsInitialized = usePluginStore((state) => state.initialized);
  const setPluginEnabled = usePluginStore((state) => state.setEnabled);

  const browserUseCloudAvailable = serverTools['browser-use-cloud']?.status === 'available';
  const agentEffort = normalizeAgentEffort(props.agentEffort ?? DEFAULT_AGENT_EFFORT);

  const connectors = (
    [
      { id: 'github', name: 'GitHub', icon: <div className="i-ph:github-logo text-lg" />, available: githubConnected },
      {
        id: 'gitlab',
        name: 'GitLab',
        icon: <div className="i-ph:gitlab-logo text-lg" />,
        available: gitlabConnected,
      },
      {
        id: 'vercel',
        name: 'Vercel',
        icon: <div className="i-ph:triangle text-lg" />,
        available: vercelConnected,
      },
      {
        id: 'netlify',
        name: 'Netlify',
        icon: <div className="i-ph:cloud text-lg" />,
        available: netlifyConnected,
      },
      {
        id: 'supabase',
        name: 'Supabase',
        icon: <img className="w-4 h-4" height="16" width="16" src="https://cdn.simpleicons.org/supabase" alt="" />,
        available: supabaseConnected || supabaseServerAvailable === true,
      },
      {
        id: 'browserUseCloud',
        name: 'Browser Use Cloud',
        icon: <div className="i-ph:browser text-lg" />,
        available: browserUseCloudAvailable,
      },
    ] as { id: ConnectorId; name: string; icon: React.ReactNode; available: boolean }[]
  )
    .filter((connector) => connector.available)
    .map(({ available: _available, ...connector }) => ({
      ...connector,
      enabled: mcpSettings.connectorEnabled[connector.id],
    }));

  React.useEffect(() => {
    if (mcpSettings.connectorEnabled.supabase && !supabaseConnected && supabaseServerAvailable === undefined) {
      void checkSupabaseServerCredential();
    }

    const availability: Record<ConnectorId, boolean> = {
      github: githubConnected,
      gitlab: gitlabConnected,
      vercel: vercelConnected,
      netlify: netlifyConnected,

      // Keep the saved toggle while a server-only credential is being checked.
      supabase: supabaseConnected || supabaseServerAvailable !== false,
      browserUseCloud: browserUseCloudAvailable,
    };

    for (const [connector, available] of Object.entries(availability) as [ConnectorId, boolean][]) {
      if (!available && mcpSettings.connectorEnabled[connector]) {
        setConnectorEnabled(connector, false);
      }
    }
  }, [
    githubConnected,
    gitlabConnected,
    vercelConnected,
    netlifyConnected,
    browserUseCloudAvailable,
    mcpSettings.connectorEnabled.github,
    mcpSettings.connectorEnabled,
    setConnectorEnabled,
    supabaseConnected,
    supabaseServerAvailable,
  ]);

  React.useEffect(() => {
    if (pluginsInitialized && !hasSeenSpiderIntro()) {
      setSpiderIntroOpen(true);
    }
  }, [pluginsInitialized]);

  function dismissSpiderIntro() {
    markSpiderIntroSeen();
    setSpiderIntroError(null);
    setSpiderIntroOpen(false);
  }

  async function trySpiderFromIntro() {
    setSpiderIntroBusy(true);
    setSpiderIntroError(null);

    try {
      await setPluginEnabled(SPIDER_PLUGIN_ID, true);
      dismissSpiderIntro();
      props.setChatMode?.('build');
      props.setAgentMode?.(true);
      props.handleInputChange?.({
        target: { value: APEX_SPIDER_TRY_PROMPT },
      } as React.ChangeEvent<HTMLTextAreaElement>);

      window.setTimeout(() => {
        props.textareaRef?.current?.focus();
      }, 60);
    } catch (error) {
      setSpiderIntroError(error instanceof Error ? error.message.slice(0, 240) : 'Could not activate Spider.');
    } finally {
      setSpiderIntroBusy(false);
    }
  }

  return (
    <div
      className={classNames(
        'relative bg-bolt-elements-background-depth-2 backdrop-blur p-3 rounded-lg border border-bolt-elements-borderColor relative w-full max-w-chat mx-auto z-prompt',

        /*
         * {
         *   'sticky bottom-2': chatStarted,
         * },
         */
      )}
    >
      <svg className={classNames(styles.PromptEffectContainer)}>
        <defs>
          <linearGradient
            id="line-gradient"
            x1="20%"
            y1="0%"
            x2="-14%"
            y2="10%"
            gradientUnits="userSpaceOnUse"
            gradientTransform="rotate(-45)"
          >
            <stop offset="0%" stopColor="#b44aff" stopOpacity="0%"></stop>
            <stop offset="40%" stopColor="#b44aff" stopOpacity="80%"></stop>
            <stop offset="50%" stopColor="#b44aff" stopOpacity="80%"></stop>
            <stop offset="100%" stopColor="#b44aff" stopOpacity="0%"></stop>
          </linearGradient>
          <linearGradient id="shine-gradient">
            <stop offset="0%" stopColor="white" stopOpacity="0%"></stop>
            <stop offset="40%" stopColor="#ffffff" stopOpacity="80%"></stop>
            <stop offset="50%" stopColor="#ffffff" stopOpacity="80%"></stop>
            <stop offset="100%" stopColor="white" stopOpacity="0%"></stop>
          </linearGradient>
        </defs>
        <rect className={classNames(styles.PromptEffectLine)} pathLength="100" strokeLinecap="round"></rect>
        <rect className={classNames(styles.PromptShine)} x="48" y="24" width="70" height="1"></rect>
      </svg>
      <div>
        <ClientOnly>
          {() => (
            <div className={props.isModelSettingsCollapsed ? 'hidden' : ''}>
              <ModelSelector
                key={props.provider?.name}
                model={props.model}
                setModel={props.setModel}
                modelList={props.modelList}
                provider={props.provider}
                setProvider={props.setProvider}
                providerList={props.providerList || (PROVIDER_LIST as ProviderInfo[])}
                apiKeys={props.apiKeys}
                modelLoading={props.isModelLoading}
              />
              {(props.providerList || []).length > 0 &&
                props.provider &&
                !LOCAL_PROVIDERS.includes(props.provider.name) && (
                  <APIKeyManager
                    provider={props.provider}
                    apiKey={props.apiKeys[props.provider.name] || ''}
                    setApiKey={(key) => {
                      props.onApiKeysChange(props.provider.name, key);
                    }}
                  />
                )}
            </div>
          )}
        </ClientOnly>
      </div>
      <FilePreview
        files={props.uploadedFiles}
        imageDataList={props.imageDataList}
        onRemove={(index) => {
          props.setUploadedFiles?.(props.uploadedFiles.filter((_, i) => i !== index));
          props.setImageDataList?.(props.imageDataList.filter((_, i) => i !== index));
        }}
      />
      <TerminalContextAttachments />
      <ClientOnly>
        {() => (
          <ScreenshotStateManager
            setUploadedFiles={props.setUploadedFiles}
            setImageDataList={props.setImageDataList}
            uploadedFiles={props.uploadedFiles}
            imageDataList={props.imageDataList}
          />
        )}
      </ClientOnly>
      {props.selectedElement && (
        <div className="flex mx-1.5 gap-2 items-center justify-between rounded-lg rounded-b-none border border-b-none border-bolt-elements-borderColor text-bolt-elements-textPrimary flex py-1 px-2.5 font-medium text-xs">
          <div className="flex gap-2 items-center lowercase">
            <code className="bg-accent-500 rounded-4px px-1.5 py-1 mr-0.5 text-white">
              {props?.selectedElement?.tagName}
            </code>
            selected for inspection
          </div>
          <button
            className="bg-transparent text-accent-500 pointer-auto"
            onClick={() => props.setSelectedElement?.(null)}
          >
            Clear
          </button>
        </div>
      )}
      {props.pendingLocalAgentPrompt ? (
        <div className="mb-2 rounded-lg border border-purple-500/40 bg-purple-500/10 p-2 text-xs text-bolt-elements-textPrimary">
          <div className="flex flex-wrap items-center gap-2">
            {props.selectedLocalAgent
              ? React.createElement(LOCAL_AGENT_ICONS[props.selectedLocalAgent], {
                  className: 'text-sm text-purple-500',
                })
              : null}
            <strong>Approve {selectedLocalAgentStatus?.shortLabel ?? 'agent'} run</strong>
            <span className="text-bolt-elements-textSecondary">
              Works on your Apex project files with your own sign-in — no API key. Changes stay review-first.
              {props.selectedLocalAgent === 'codex'
                ? ' Optionally use Apex tools and the Apex terminal instead of a mirrored workspace.'
                : ''}
            </span>
          </div>
          <p className="mt-1 max-h-20 overflow-auto whitespace-pre-wrap rounded-lg bg-bolt-elements-background-depth-2 p-2 text-[11px] text-bolt-elements-textSecondary">
            {props.pendingLocalAgentPrompt}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {props.selectedLocalAgent === 'codex' ? (
              <label className="flex items-center gap-1.5 text-[11px] text-bolt-elements-textSecondary">
                <input
                  type="checkbox"
                  className="accent-purple-500"
                  checked={props.useApexTools === true}
                  disabled={props.localAgentBusy}
                  onChange={(event) => props.onUseApexToolsChange?.(event.target.checked)}
                />
                Use Apex tools + terminal
                <span className="opacity-70">(full project access)</span>
              </label>
            ) : null}
            <button
              type="button"
              disabled={props.localAgentBusy}
              className="rounded-lg bg-purple-500 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
              onClick={props.onApproveLocalAgent}
            >
              {props.localAgentBusy ? 'Running...' : 'Approve & run'}
            </button>
            <button
              type="button"
              className="rounded-lg border border-bolt-elements-borderColor px-2.5 py-1 text-[11px] text-bolt-elements-textSecondary"
              onClick={props.onCancelLocalAgent}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {props.localAgentRun ? (
        <div className="mb-2 rounded-lg border border-purple-500/40 bg-bolt-elements-background-depth-2 p-2.5 text-xs text-bolt-elements-textPrimary">
          <div className="flex flex-wrap items-center gap-2">
            {React.createElement(LOCAL_AGENT_ICONS[props.localAgentRun.agent], {
              className: 'text-sm text-purple-500',
            })}
            <strong>{props.localAgentRun.label}</strong>
            <span
              className={classNames(
                'flex items-center gap-1 text-bolt-elements-textSecondary',
                (props.localAgentRun.phase === 'running' || props.localAgentRun.phase === 'preparing') &&
                  'animate-pulse',
              )}
            >
              <span className="i-ph:brain h-3.5 w-3.5" aria-hidden="true" />
              {props.localAgentRun.message}
              {(props.localAgentRun.phase === 'running' || props.localAgentRun.phase === 'preparing') && (
                <span className="thinking-ellipsis" aria-hidden="true">
                  <span>.</span>
                  <span>.</span>
                  <span>.</span>
                </span>
              )}
            </span>
            <span className="ml-auto tabular-nums text-bolt-elements-textSecondary">
              {Math.floor(props.localAgentRun.elapsedMs / 1000)}s
            </span>
            {(props.localAgentRun.phase === 'running' || props.localAgentRun.phase === 'preparing') &&
              props.onStopLocalAgentRun && (
                <button
                  type="button"
                  className="rounded-lg border border-bolt-elements-borderColor px-2 py-0.5 text-[11px] text-bolt-elements-textSecondary"
                  onClick={props.onStopLocalAgentRun}
                >
                  Stop
                </button>
              )}
            {['done', 'error', 'cancelled'].includes(props.localAgentRun.phase) && props.onDismissLocalAgentRun && (
              <button
                type="button"
                className="rounded-lg border border-bolt-elements-borderColor px-2 py-0.5 text-[11px] text-bolt-elements-textSecondary"
                onClick={props.onDismissLocalAgentRun}
              >
                Dismiss
              </button>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-bolt-elements-textSecondary">
            <span>
              Permission: {props.localAgentRun.useApexTools ? 'Apex tools + Apex terminal' : 'mirrored file edits only'}
            </span>
            <span>Sign-in: your own CLI</span>
            <span>Apex keys: never shared</span>
            {props.localAgentRun.fileCount ? <span>{props.localAgentRun.fileCount} project files</span> : null}
          </div>
          {props.localAgentRun.activities.length ? (
            <div className="mt-2 flex flex-wrap gap-1">
              {props.localAgentRun.activities.slice(-4).map((activity, index) => (
                <span
                  key={`${index}-${activity.label}`}
                  className="rounded-full border border-bolt-elements-borderColor px-2 py-0.5 text-[10px]"
                >
                  {activity.label}
                  {activity.detail ? ` · ${activity.detail}` : ''}
                </span>
              ))}
            </div>
          ) : null}
          {props.localAgentRun.output ? (
            <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap rounded bg-bolt-elements-background-depth-1 p-2 font-mono text-[10px] leading-relaxed text-bolt-elements-textSecondary">
              {props.localAgentRun.output.slice(-2000)}
            </pre>
          ) : null}
        </div>
      ) : null}
      <div
        className={classNames('relative shadow-xs border border-bolt-elements-borderColor backdrop-blur rounded-lg')}
      >
        <textarea
          ref={props.textareaRef}
          className={classNames(
            'w-full pl-4 pt-4 pr-16 outline-none resize-none text-bolt-elements-textPrimary placeholder-bolt-elements-textTertiary bg-transparent text-sm',
            'transition-all duration-200',
            'hover:border-bolt-elements-focus',
          )}
          onDragEnter={(e) => {
            e.preventDefault();
            e.currentTarget.style.border = '2px solid #1488fc';
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.currentTarget.style.border = '2px solid #1488fc';
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.currentTarget.style.border = '1px solid var(--bolt-elements-borderColor)';
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.currentTarget.style.border = '1px solid var(--bolt-elements-borderColor)';

            const files = Array.from(e.dataTransfer.files);
            files.forEach((file) => {
              if (file.type.startsWith('image/')) {
                const reader = new FileReader();

                reader.onload = (e) => {
                  const base64Image = e.target?.result as string;
                  props.setUploadedFiles?.([...props.uploadedFiles, file]);
                  props.setImageDataList?.([...props.imageDataList, base64Image]);
                };
                reader.readAsDataURL(file);
              }
            });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              if (event.shiftKey) {
                return;
              }

              event.preventDefault();

              if (props.isStreaming) {
                props.handleStop?.();
                return;
              }

              // ignore if using input method engine
              if (event.nativeEvent.isComposing) {
                return;
              }

              props.handleSendMessage?.(event);
            }
          }}
          value={props.input}
          onChange={(event) => {
            props.handleInputChange?.(event);
          }}
          onPaste={props.handlePaste}
          style={{
            minHeight: props.TEXTAREA_MIN_HEIGHT,
            maxHeight: props.TEXTAREA_MAX_HEIGHT,
          }}
          placeholder={
            props.chatMode === 'build' ? 'Hello! How can Apex help today?' : 'What would you like to discuss?'
          }
          translate="no"
        />
        <ClientOnly>
          {() => (
            <SendButton
              show={
                props.input.length > 0 ||
                props.isStreaming ||
                props.uploadedFiles.length > 0 ||
                attachedTerminalContexts.length > 0
              }
              isStreaming={props.isStreaming}
              disabled={!props.providerList || props.providerList.length === 0 || props.localAgentBusy}
              onClick={(event) => {
                if (props.isStreaming) {
                  props.handleStop?.();
                  return;
                }

                if (props.input.length > 0 || props.uploadedFiles.length > 0 || attachedTerminalContexts.length > 0) {
                  props.handleSendMessage?.(event);
                }
              }}
            />
          )}
        </ClientOnly>
        <div className="flex justify-between items-center text-sm p-4 pt-2">
          <div className="flex gap-1 items-center">
            <ClientOnly>
              {() => (
                <AttachmentMenu
                  onAttachFile={() => props.handleFileUpload()} // Opens image file picker (image/* only)
                  onOpenDesignDialog={() => {
                    /*
                     * Trigger the design dialog by programmatically clicking the hidden button
                     * This is a workaround since ColorSchemeDialog manages its own state
                     */
                    const designButton = document.querySelector('[title="Design Palette"]') as HTMLButtonElement;
                    designButton?.click();
                  }}
                  onEnhancePrompt={() => {
                    props.enhancePrompt?.();
                  }}
                  connectors={connectors}
                  onConnectorEnabledChange={setConnectorEnabled}
                  onOpenMcpTools={() => setIsMcpToolsOpen(true)}
                  mcpToolsInitialized={mcpToolsInitialized}
                  webSearchEnabled={mcpSettings.webSearchEnabled}
                  onWebSearchEnabledChange={setWebSearchEnabled}
                  enhancingPrompt={props.enhancingPrompt}
                  isEnhanceDisabled={props.input.length === 0 || props.enhancingPrompt}
                />
              )}
            </ClientOnly>
            <SpeechRecognitionButton
              isListening={props.isListening}
              onStart={props.startListening}
              onStop={props.stopListening}
              disabled={props.isStreaming}
            />
            <ClientOnly>{() => <ToolAccessMenu />}</ClientOnly>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  title="Choose chat engine — switch between Apex models and Codex, Claude Code, or Gemini CLI"
                  className={classNames(
                    'transition-all flex items-center gap-1 rounded-md px-1.5 py-1 text-xs',
                    props.selectedLocalAgent
                      ? 'bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent'
                      : 'bg-bolt-elements-item-backgroundDefault text-bolt-elements-item-contentDefault hover:bg-bolt-elements-item-backgroundActive',
                  )}
                >
                  {SelectedLocalAgentIcon ? (
                    <SelectedLocalAgentIcon className="text-sm" />
                  ) : (
                    <span className="i-ph:cpu text-sm" />
                  )}
                  <span>Engine: {selectedLocalAgentStatus?.shortLabel ?? 'Apex models'}</span>
                  {props.selectedLocalAgent && selectedLocalAgentStatus?.authenticated !== false ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-green-500" title="Connected" />
                  ) : null}
                  <div className="i-ph:caret-down text-sm" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className={classNames(
                    'min-w-[240px] rounded-lg p-1',
                    'bg-bolt-elements-background-depth-2',
                    'border border-bolt-elements-borderColor',
                    'shadow-lg',
                    'z-50',
                  )}
                  sideOffset={5}
                  align="start"
                >
                  <DropdownMenu.Label className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-bolt-elements-textTertiary">
                    Chat engine
                  </DropdownMenu.Label>
                  <DropdownMenu.Item
                    className={classNames(
                      'flex items-center gap-2 rounded-md px-3 py-2 text-sm cursor-pointer',
                      'text-bolt-elements-textPrimary hover:bg-bolt-elements-item-backgroundActive',
                      'focus:outline-none',
                      !props.selectedLocalAgent && 'bg-bolt-elements-item-backgroundAccent',
                    )}
                    onSelect={() => props.setSelectedLocalAgent?.(null)}
                  >
                    <span className="i-ph:cpu text-base" />
                    <span className="flex flex-col">
                      <span>Apex models</span>
                      <span className="text-xs text-bolt-elements-textSecondary">
                        Free NVIDIA and your configured APIs
                      </span>
                    </span>
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator className="my-1 h-px bg-bolt-elements-borderColor" />
                  {(props.localAgents ?? APEX_LOCAL_AGENT_PLACEHOLDERS).map((agent) => {
                    const AgentIcon = LOCAL_AGENT_ICONS[agent.id];
                    const checking = agent.detail === 'Checking local agent...';
                    const connected = agent.available && agent.authenticated !== false;
                    const isSelected = props.selectedLocalAgent === agent.id;

                    return (
                      <DropdownMenu.Item
                        key={agent.id}
                        disabled={!connected && !checking}
                        className={classNames(
                          'flex items-center gap-2 rounded-md px-3 py-2 text-sm',
                          'text-bolt-elements-textPrimary hover:bg-bolt-elements-item-backgroundActive',
                          'focus:outline-none data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed',
                          isSelected && 'bg-bolt-elements-item-backgroundAccent',
                        )}
                        onSelect={() => {
                          props.setSelectedLocalAgent?.(agent.id);
                          props.setChatMode?.('build');
                          props.setAgentMode?.(true);
                        }}
                      >
                        <AgentIcon className="text-base text-purple-500" />
                        <span className="flex flex-col">
                          <span>{agent.shortLabel}</span>
                          <span className="text-xs text-bolt-elements-textSecondary">
                            {checking
                              ? 'Checking status — select to try'
                              : !agent.available
                                ? agent.detail
                                : connected
                                  ? 'Connected — uses your sign-in, no API key'
                                  : 'Connect in Apex API Keys'}
                          </span>
                        </span>
                      </DropdownMenu.Item>
                    );
                  })}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            {/* Hidden components for programmatic access from menu */}
            <div className="hidden">
              <ColorSchemeDialog designScheme={props.designScheme} setDesignScheme={props.setDesignScheme} />
              <SupabaseConnection />
            </div>
            <McpTools open={isMcpToolsOpen} onOpenChange={setIsMcpToolsOpen} />
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  title={props.chatMode === 'discuss' ? 'Discuss Mode' : 'Apex Agent Mode'}
                  className={classNames(
                    'transition-all flex items-center gap-1 rounded-md px-1.5 py-1 text-xs',
                    props.chatMode === 'discuss'
                      ? 'bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent'
                      : props.agentMode
                        ? 'bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent'
                        : 'bg-bolt-elements-item-backgroundDefault text-bolt-elements-item-contentDefault hover:bg-bolt-elements-item-backgroundActive',
                  )}
                >
                  {props.chatMode === 'discuss' ? (
                    <>
                      <div className="i-ph:chats text-lg" />
                      <span>Discuss</span>
                    </>
                  ) : (
                    <>
                      <div className="i-ph:robot text-lg" />
                      <span>Apex Agent</span>
                    </>
                  )}
                  <div className="i-ph:caret-down text-sm" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className={classNames(
                    'min-w-[160px] rounded-lg p-1',
                    'bg-bolt-elements-background-depth-2',
                    'border border-bolt-elements-borderColor',
                    'shadow-lg',
                    'z-50',
                  )}
                  sideOffset={5}
                  align="start"
                >
                  <DropdownMenu.Item
                    className={classNames(
                      'flex items-center gap-2 px-3 py-2 rounded-md text-sm cursor-pointer',
                      'text-bolt-elements-textPrimary',
                      'hover:bg-bolt-elements-item-backgroundActive',
                      'focus:outline-none',
                      props.chatMode === 'build' && props.agentMode && 'bg-bolt-elements-item-backgroundAccent',
                    )}
                    onSelect={() => {
                      props.setChatMode?.('build');
                      props.setAgentMode?.(true);
                    }}
                  >
                    <div className="i-ph:robot text-lg" />
                    <div className="flex flex-col">
                      <span>Apex Agent</span>
                      <span className="text-xs text-bolt-elements-textSecondary">Apex's own planner and tools</span>
                    </div>
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className={classNames(
                      'flex items-center gap-2 px-3 py-2 rounded-md text-sm cursor-pointer',
                      'text-bolt-elements-textPrimary hover:bg-bolt-elements-item-backgroundActive',
                      'focus:outline-none',
                      props.chatMode === 'discuss' && 'bg-bolt-elements-item-backgroundAccent',
                    )}
                    onSelect={() => {
                      props.setChatMode?.('discuss');
                      props.setAgentMode?.(false);
                    }}
                  >
                    <div className="i-ph:chats text-lg" />
                    <div className="flex flex-col">
                      <span>Discuss</span>
                      <span className="text-xs text-bolt-elements-textSecondary">Chat without tools</span>
                    </div>
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            {props.selectedLocalAgent ? (
              <div
                className="flex items-center gap-1 rounded-md bg-bolt-elements-item-backgroundAccent px-2 py-1 text-xs text-bolt-elements-item-contentAccent"
                title={`${selectedLocalAgentStatus?.shortLabel ?? 'This agent'} uses your own sign-in — no model needed`}
              >
                <span className="i-ph:sparkle text-sm" />
                No model needed
              </div>
            ) : (
              <IconButton
                title="Model Settings"
                className={classNames('transition-all flex items-center gap-1', {
                  'bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent':
                    props.isModelSettingsCollapsed,
                  'bg-bolt-elements-item-backgroundDefault text-bolt-elements-item-contentDefault':
                    !props.isModelSettingsCollapsed,
                })}
                onClick={() => props.setIsModelSettingsCollapsed(!props.isModelSettingsCollapsed)}
                disabled={!props.providerList || props.providerList.length === 0}
              >
                {props.isModelSettingsCollapsed ? (
                  <span className="text-xs" title={props.model}>
                    {props.model && props.model.length > 25 ? `${props.model.slice(0, 22)}...` : props.model}
                  </span>
                ) : (
                  <span className="text-xs">Model Settings</span>
                )}
                <div className={`i-ph:caret-${props.isModelSettingsCollapsed ? 'right' : 'down'} text-lg`} />
              </IconButton>
            )}
          </div>
          {expoUrl && (
            <IconButton icon="i-ph:qr-code" onClick={() => props.setQrModalOpen(true)} title="Show Expo Go QR" />
          )}
          {databaseViewerAvailable && (
            <IconButton
              icon="i-ph:database"
              onClick={() => openDatabaseViewer(workbenchStore.previews.get())}
              title="Open Apex database viewer"
            />
          )}
          <ApexEffortControl value={agentEffort} onChange={(value) => props.setAgentEffort?.(value)} />
          <ApexActivityMonitor activities={props.agentActivities ?? []} isStreaming={props.isStreaming} />
          <IconButton
            icon="i-ph:shield-check"
            onClick={() => useSpiderStore.getState().openPanel()}
            title={spiderEnabled ? 'Apex Spider — security scan' : 'Apex Spider — activate in Extensions'}
          />

          <ExpoQrModal open={props.qrModalOpen} onClose={() => props.setQrModalOpen(false)} />
          <SpiderPanel />
          <SpiderIntroModal
            open={spiderIntroOpen}
            busy={spiderIntroBusy}
            error={spiderIntroError}
            onDismiss={dismissSpiderIntro}
            onTryNow={() => void trySpiderFromIntro()}
          />
        </div>
      </div>
    </div>
  );
};
