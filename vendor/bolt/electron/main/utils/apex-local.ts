/*
 * Apex local patch: serve the Apex provider, model, and key APIs directly from
 * Electron main. The packaged desktop app therefore behaves as one application:
 * no Next.js child process, no localhost:3001 dashboard, and no raw key in the
 * renderer. BYO keys are encrypted with AES-256-GCM before touching disk.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, promises as fs, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import path from 'node:path';
import { app, safeStorage, shell } from 'electron';
import * as git from 'isomorphic-git';
import gitHttp from 'isomorphic-git/http/web';
import {
  APEX_DATABASE_ROUTES,
  DATABASE_LIMITS,
  assertDatabaseWriteAllowed,
  databaseMetadataFromInput,
  isDatabaseConnectorId,
  isDatabaseOperation,
  isDatabaseProvider,
  maskConnectionString,
  maskSecret,
  redactDatabaseError,
  toPublicDatabaseStatus,
  validateDatabaseCredentialInput,
  type DatabaseConnectorId,
  type DatabaseCredentialInput,
  type DatabaseOperation,
} from '../../../app/lib/common/databaseConnectors';
import {
  APEX_GIT_ROUTES,
  GIT_FILE_LIMITS,
  GIT_PROVIDERS,
  isGitProviderId,
  isImportableGitFile,
  parseGitRepoUrl,
  type GitProviderId,
  type GitRepoRef,
} from '../../../app/lib/common/gitProviders';
import {
  APEX_SECRET_ENV_KEYS,
  LOCAL_AGENT_DEFINITIONS,
  LOCAL_AGENT_IDS,
  isLocalAgentId,
  type LocalAgentId,
  type LocalAgentLoginResult,
  type LocalAgentRunEvent,
  type LocalAgentRunResult,
  type LocalAgentStatus,
  type LocalAgentWorkspaceResult,
} from '../../../app/lib/common/apexLocalAgents';
import {
  GEMINI_CLI_AGENT_SETTINGS,
  buildLocalAgentInvocation,
} from '../../../app/lib/common/apexLocalAgentInvocation';
import { startApexProjectMcpServer, type ApexProjectMcpServer } from './apexAgentMcp';
import {
  apexCorsHeaders,
  DEFAULT_APEX_MODEL,
  DEFAULT_NVIDIA_BASE_URL,
  KNOWN_NVIDIA_CHAT_MODELS,
  PROVIDER_DEFINITIONS,
  PROVIDER_IDS,
  inferProfile,
  isAllowedApexOrigin,
  isProviderId,
  maskApiKey,
  rankAutoCandidates,
  redactSecret,
  withApexCors,
  resolveChatCompletionModel,
  validateAgentLoginInput,
  validateAgentRunInput,
  validateAgentWorkspaceInput,
  validateProviderCredentialInput,
  type ModelProfileView,
  type ProviderId,
  type RawModel,
} from './apex-local-contract';
import {
  PROVIDER_CORS_HEADERS as CORS_HEADERS,
  chatWithProvider,
  fetchProviderModels,
  providerProbeText,
} from './apexProviderAdapters';
import { store } from './store';

type CredentialSource = 'user' | 'apex';

interface StoredCredential {
  /** API key for most providers; the AWS secret access key for Bedrock. */
  apiKey: string;
  baseUrl: string;
  credentialKind?: 'apiKey' | 'aws';
  region?: string;
  accessKeyId?: string;
  sessionToken?: string;
  roleModelIds?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

interface ResolvedCredential {
  provider: ProviderId;
  apiKey: string;
  baseUrl: string;
  credentialKind: 'apiKey' | 'aws';
  region?: string;
  accessKeyId?: string;
  sessionToken?: string;
  source: CredentialSource;
  maskedApiKey: string;
  updatedAt?: string;
}

interface ActiveConfig {
  provider: ProviderId;
  model: string;
  tested?: boolean;
  credentialSource?: CredentialSource;
  updatedAt: string;
}

type ActiveRuntime =
  | { status: 'none' }
  | { status: 'invalid'; provider: ProviderId }
  | {
      status: 'ready';
      provider: ProviderId;
      model: string;
      apiKey: string;
      baseUrl: string;
      credentialKind: 'apiKey' | 'aws';
      region?: string;
      accessKeyId?: string;
      sessionToken?: string;
      label: string;
      source: CredentialSource;
    };

interface EncryptedRecord {
  iv: string;
  tag: string;
  payload: string;
}

type VaultFile = Record<string, EncryptedRecord>;

const API_PREFIX = '/apex-api';
const SHARED_KEY_FIELD = 'apexBridgeEncryptedKey';
const APP_SECRET_FIELD = 'apexLocalAppSecretEncrypted';
const APP_SECRET_FALLBACK_FIELD = 'apexLocalAppSecret';
const PROBE_MESSAGE = 'Reply with exactly OK.';
const MAX_AUTO_CANDIDATES = 6;
/* A real build can take much longer than a quick Q&A. Stream progress instead
 * of cutting the agent off at three minutes. */
const LOCAL_AGENT_TIMEOUT_MS = 1_200_000;
const LOCAL_AGENT_OUTPUT_LIMIT = 24_000;
const AGENT_WORKSPACE_BODY_LIMIT = 24 * 1024 * 1024;
const AGENT_WORKSPACE_MAX_FILES = 500;
const AGENT_WORKSPACE_FILE_LIMIT = 512_000;
const AGENT_WORKSPACE_IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.expo',
  '.apex',
  '.gemini',
  'coverage',
]);

let cachedAppSecret: string | null = null;

function dataDirectory(): string {
  return app.getPath('userData');
}

function credentialsFile(): string {
  return path.join(dataDirectory(), 'apex-local-credentials.json');
}

function activeProviderFile(): string {
  return path.join(dataDirectory(), 'apex-local-active-provider.json');
}

function nvidiaBaseUrl(): string {
  return (process.env.NVIDIA_BASE_URL?.trim() || DEFAULT_NVIDIA_BASE_URL).replace(/\/+$/, '');
}

function verifiedChatModelIds(): string[] {
  const configured = process.env.NVIDIA_CHAT_MODELS?.split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  return configured?.length ? configured : [...KNOWN_NVIDIA_CHAT_MODELS];
}

function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function resolveAppSecret(): string {
  if (cachedAppSecret) {
    return cachedAppSecret;
  }

  const fromEnvironment = process.env.APP_KEY_SECRET?.trim();

  if (fromEnvironment) {
    cachedAppSecret = fromEnvironment;
    return cachedAppSecret;
  }

  if (encryptionAvailable()) {
    const encrypted = store.get(APP_SECRET_FIELD);

    if (typeof encrypted === 'string' && encrypted.length > 0) {
      try {
        const decrypted = safeStorage.decryptString(Buffer.from(encrypted, 'base64'));

        if (decrypted) {
          cachedAppSecret = decrypted;
          return decrypted;
        }
      } catch {
        // Fall through and rotate to a fresh secret below.
      }
    }

    const generated = randomBytes(32).toString('hex');
    store.set(APP_SECRET_FIELD, safeStorage.encryptString(generated).toString('base64'));
    cachedAppSecret = generated;

    return generated;
  }

  const existing = store.get(APP_SECRET_FALLBACK_FIELD);

  if (typeof existing === 'string' && existing.length > 0) {
    cachedAppSecret = existing;
    return existing;
  }

  const generated = randomBytes(32).toString('hex');
  store.set(APP_SECRET_FALLBACK_FIELD, generated);
  cachedAppSecret = generated;

  return generated;
}

function vaultKey(): Buffer {
  return createHash('sha256').update(resolveAppSecret()).digest();
}

function readVault(): VaultFile {
  if (!existsSync(credentialsFile())) {
    return {};
  }

  try {
    const parsed = JSON.parse(readFileSync(credentialsFile(), 'utf8')) as VaultFile;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeVault(vault: VaultFile): void {
  const file = credentialsFile();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(vault, null, 2), { mode: 0o600 });
}

function encryptRecord(value: StoredCredential): EncryptedRecord {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', vaultKey(), iv);
  const payload = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);

  return {
    iv: iv.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
    payload: payload.toString('base64url'),
  };
}

function decryptRecord(record: EncryptedRecord): StoredCredential | null {
  try {
    const decipher = createDecipheriv('aes-256-gcm', vaultKey(), Buffer.from(record.iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(record.tag, 'base64url'));

    const decoded = Buffer.concat([
      decipher.update(Buffer.from(record.payload, 'base64url')),
      decipher.final(),
    ]).toString('utf8');

    const parsed = JSON.parse(decoded) as StoredCredential;

    return parsed &&
      typeof parsed.apiKey === 'string' &&
      typeof parsed.baseUrl === 'string' &&
      (parsed.credentialKind !== 'aws' ||
        (typeof parsed.accessKeyId === 'string' && typeof parsed.region === 'string'))
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function recordId(provider: ProviderId): string {
  return `provider:${provider}`;
}

function storedCredential(provider: ProviderId): StoredCredential | null {
  const encrypted = readVault()[recordId(provider)];
  return encrypted ? decryptRecord(encrypted) : null;
}

function saveCredential(
  provider: ProviderId,
  value: Pick<StoredCredential, 'apiKey' | 'baseUrl'> &
    Partial<Pick<StoredCredential, 'credentialKind' | 'region' | 'accessKeyId' | 'sessionToken'>>,
): StoredCredential {
  const now = new Date().toISOString();
  const previous = storedCredential(provider);

  const record: StoredCredential = {
    ...value,
    credentialKind: value.credentialKind ?? 'apiKey',
    ...(previous?.roleModelIds ? { roleModelIds: previous.roleModelIds } : {}),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };

  const vault = readVault();
  vault[recordId(provider)] = encryptRecord(record);
  writeVault(vault);

  return record;
}

function removeCredential(provider: ProviderId): void {
  const vault = readVault();
  delete vault[recordId(provider)];
  writeVault(vault);
}

function legacySharedKey(): string | null {
  const encrypted = store.get(SHARED_KEY_FIELD);

  if (typeof encrypted !== 'string' || !encrypted || !encryptionAvailable()) {
    return null;
  }

  try {
    return safeStorage.decryptString(Buffer.from(encrypted, 'base64')).trim() || null;
  } catch {
    return null;
  }
}

function sharedCredential(): ResolvedCredential | null {
  const apiKey = process.env.NVIDIA_API_KEY?.trim() || legacySharedKey();

  if (!apiKey) {
    return null;
  }

  return {
    provider: 'nvidia',
    apiKey,
    baseUrl: nvidiaBaseUrl(),
    credentialKind: 'apiKey',
    source: 'apex',
    maskedApiKey: maskApiKey(apiKey),
  };
}

function resolveCredential(provider: ProviderId): ResolvedCredential | null {
  const stored = storedCredential(provider);

  if (stored) {
    const credentialKind = stored.credentialKind ?? 'apiKey';

    return {
      provider,
      apiKey: stored.apiKey,
      baseUrl: stored.baseUrl || PROVIDER_DEFINITIONS[provider].defaultBaseUrl,
      credentialKind,
      region: stored.region,
      accessKeyId: stored.accessKeyId,
      sessionToken: stored.sessionToken,
      source: 'user',
      maskedApiKey:
        credentialKind === 'aws' && stored.accessKeyId
          ? maskApiKey(stored.accessKeyId)
          : maskApiKey(stored.apiKey),
      updatedAt: stored.updatedAt,
    };
  }

  return provider === 'nvidia' ? sharedCredential() : null;
}

function activeConfig(): ActiveConfig | null {
  if (!existsSync(activeProviderFile())) {
    return null;
  }

  try {
    const parsed = JSON.parse(readFileSync(activeProviderFile(), 'utf8')) as ActiveConfig;

    if (!parsed || !isProviderId(parsed.provider) || typeof parsed.model !== 'string' || !parsed.model.trim()) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function setActiveConfig(value: Omit<ActiveConfig, 'updatedAt'>): ActiveConfig {
  const config: ActiveConfig = { ...value, updatedAt: new Date().toISOString() };
  const file = activeProviderFile();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(config, null, 2), { mode: 0o600 });

  return config;
}

function clearActiveConfig(): void {
  const file = activeProviderFile();

  if (!existsSync(file)) {
    return;
  }

  try {
    writeFileSync(file, '{}', { mode: 0o600 });
  } catch {
    // The next read will report no active model.
  }
}

function resolveActiveRuntime(): ActiveRuntime {
  const active = activeConfig();

  if (!active) {
    return { status: 'none' };
  }

  const credential =
    active.credentialSource === 'apex' && active.provider === 'nvidia'
      ? sharedCredential()
      : resolveCredential(active.provider);

  if (!credential) {
    return { status: 'invalid', provider: active.provider };
  }

  return {
    status: 'ready',
    provider: active.provider,
    model: active.model,
    apiKey: credential.apiKey,
    baseUrl: credential.baseUrl,
    credentialKind: credential.credentialKind,
    region: credential.region,
    accessKeyId: credential.accessKeyId,
    sessionToken: credential.sessionToken,
    label: PROVIDER_DEFINITIONS[active.provider].shortLabel,
    source: credential.source,
  };
}

function providerPayload() {
  return {
    providers: [...PROVIDER_IDS].map((id) => {
      const credential = resolveCredential(id);
      const stored = storedCredential(id);
      const definition = PROVIDER_DEFINITIONS[id];

      return {
        id,
        label: definition.label,
        shortLabel: definition.shortLabel,
        configured: Boolean(credential),
        source: credential?.source ?? null,
        userConfigured: Boolean(stored),
        sharedKeyAvailable: id === 'nvidia' && Boolean(sharedCredential()),
        maskedApiKey: credential?.maskedApiKey,
        baseUrl: credential?.baseUrl ?? (definition.baseUrlRequired ? '' : definition.defaultBaseUrl),
        credentialKind: definition.credentialKind,
        keyPlaceholder: definition.keyPlaceholder,
        baseUrlRequired: definition.baseUrlRequired === true,
        docsUrl: definition.docsUrl,
        updatedAt: stored?.updatedAt,
      };
    }),
    active: activeConfig(),
  };
}

/** Called once on startup so the workbench has a usable default without a launcher-side API call. */
export function ensureDefaultApexModel(): void {
  if (activeConfig() || !sharedCredential()) {
    return;
  }

  setActiveConfig({
    provider: 'nvidia',
    model: DEFAULT_APEX_MODEL,
    tested: true,
    credentialSource: 'apex',
  });
}

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const value = await request.json();
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function readBoundedJson(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get('content-length'));

  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error('Request body is too large.');
  }

  const text = await request.text();

  if (text.length > maxBytes) {
    throw new Error('Request body is too large.');
  }

  try {
    const value = JSON.parse(text) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    throw new Error('Request body must be a JSON object.');
  }
}

interface DatabaseRecord {
  connectionString?: string;
  apiKey?: string;
  metadata: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

type DatabaseVaultFile = Record<string, EncryptedRecord>;

function databaseCredentialsFile(): string {
  return path.join(dataDirectory(), 'apex-local-database-credentials.json');
}

function readDatabaseVault(): DatabaseVaultFile {
  if (!existsSync(databaseCredentialsFile())) {
    return {};
  }

  try {
    const parsed = JSON.parse(readFileSync(databaseCredentialsFile(), 'utf8')) as DatabaseVaultFile;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeDatabaseVault(vault: DatabaseVaultFile): void {
  const file = databaseCredentialsFile();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(vault, null, 2), { mode: 0o600 });
}

function encryptDatabaseRecord(record: DatabaseRecord): EncryptedRecord {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', vaultKey(), iv);
  const payload = Buffer.concat([cipher.update(JSON.stringify(record), 'utf8'), cipher.final()]);

  return {
    iv: iv.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
    payload: payload.toString('base64url'),
  };
}

function decryptDatabaseRecord(record: EncryptedRecord): DatabaseRecord | null {
  try {
    const decipher = createDecipheriv('aes-256-gcm', vaultKey(), Buffer.from(record.iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(record.tag, 'base64url'));

    const decoded = Buffer.concat([
      decipher.update(Buffer.from(record.payload, 'base64url')),
      decipher.final(),
    ]).toString('utf8');

    const parsed = JSON.parse(decoded) as DatabaseRecord;

    return parsed && typeof parsed.updatedAt === 'string' && parsed.metadata ? parsed : null;
  } catch {
    return null;
  }
}

function databaseRecordId(connector: DatabaseConnectorId): string {
  return `database:${connector}`;
}

function environmentDatabaseRecord(connector: DatabaseConnectorId): DatabaseRecord | null {
  const now = new Date().toISOString();

  const connectionString =
    connector === 'neon'
      ? process.env.NEON_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim()
      : process.env.MONGODB_URI?.trim();
  const apiKey =
    connector === 'neon'
      ? process.env.NEON_API_KEY?.trim()
      : process.env.MONGODB_API_KEY?.trim() || process.env.MONGODB_DATA_API_KEY?.trim();

  if (!connectionString && !apiKey) {
    return null;
  }

  return {
    ...(connectionString ? { connectionString } : {}),
    ...(apiKey ? { apiKey } : {}),
    metadata: databaseMetadataFromInput(connector, {
      ...(connectionString ? { connectionString } : {}),
      ...(apiKey ? { apiKey } : {}),
      ...(connector === 'neon'
        ? { projectId: process.env.NEON_PROJECT_ID, branchId: process.env.NEON_BRANCH_ID }
        : { appId: process.env.MONGODB_DATA_APP_ID, baseUrl: process.env.MONGODB_DATA_API_URL }),
    }),
    createdAt: now,
    updatedAt: now,
  };
}

function resolveDatabaseCredential(
  connector: DatabaseConnectorId,
): { record: DatabaseRecord; source: 'user' | 'apex' } | null {
  const stored = readDatabaseVault()[databaseRecordId(connector)];
  const decrypted = stored ? decryptDatabaseRecord(stored) : null;

  if (decrypted) {
    return { record: decrypted, source: 'user' };
  }

  const environment = environmentDatabaseRecord(connector);

  return environment ? { record: environment, source: 'apex' } : null;
}

function databaseStatus(connector: DatabaseConnectorId) {
  const resolved = resolveDatabaseCredential(connector);

  if (!resolved) {
    return toPublicDatabaseStatus({ configured: false, source: null, metadata: {} });
  }

  const { record, source } = resolved;

  return toPublicDatabaseStatus({
    configured: true,
    source,
    ...(record.connectionString ? { maskedConnectionString: maskConnectionString(record.connectionString) } : {}),
    ...(record.apiKey ? { maskedApiKey: maskSecret(record.apiKey) } : {}),
    metadata: record.metadata,
    updatedAt: record.updatedAt,
  });
}

function allDatabaseStatuses() {
  return Object.fromEntries((['neon', 'mongodb'] as const).map((connector) => [connector, databaseStatus(connector)]));
}

function saveDatabaseCredential(connector: DatabaseConnectorId, input: DatabaseCredentialInput) {
  validateDatabaseCredentialInput(connector, input);

  const vault = readDatabaseVault();
  const previous = resolveDatabaseCredential(connector)?.record;
  const now = new Date().toISOString();

  const record: DatabaseRecord = {
    ...(input.connectionString?.trim() ? { connectionString: input.connectionString.trim() } : {}),
    ...(input.apiKey?.trim() ? { apiKey: input.apiKey.trim() } : {}),
    metadata: databaseMetadataFromInput(connector, input),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };

  vault[databaseRecordId(connector)] = encryptDatabaseRecord(record);
  writeDatabaseVault(vault);

  return databaseStatus(connector);
}

function deleteDatabaseCredential(connector: DatabaseConnectorId) {
  const vault = readDatabaseVault();
  delete vault[databaseRecordId(connector)];
  writeDatabaseVault(vault);

  return databaseStatus(connector);
}

interface ExpoDeviceStatus {
  phase: 'idle' | 'installing' | 'starting' | 'running' | 'error';
  expoUrl: string | null;
  error: string | null;
  logTail: string;
}

interface ExpoDeviceSession extends ExpoDeviceStatus {
  directory?: string;
  processes: ChildProcess[];
}

const ANSI_PATTERN = /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g;
const EXPO_URL_PATTERN = /(exp:\/\/[^\s:/\x1b\x07]+:\d+(?:[^\s\x1b\x07]*))/;
const LOG_TAIL_LIMIT = 12_000;

let expoDeviceSession: ExpoDeviceSession | null = null;

function idleExpoDeviceStatus(): ExpoDeviceStatus {
  return { phase: 'idle', expoUrl: null, error: null, logTail: '' };
}

function expoDevicePublicStatus(session: ExpoDeviceSession | null): ExpoDeviceStatus {
  if (!session) {
    return idleExpoDeviceStatus();
  }

  return {
    phase: session.phase,
    expoUrl: session.expoUrl,
    error: session.error,
    logTail: session.logTail,
  };
}

function appendExpoDeviceLog(session: ExpoDeviceSession, chunk: string) {
  session.logTail = `${session.logTail}${chunk}`.slice(-LOG_TAIL_LIMIT);

  const match = EXPO_URL_PATTERN.exec(session.logTail);

  if (!match) {
    return;
  }

  const candidate = match[1].replace(ANSI_PATTERN, '');

  if (/^exp:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(candidate)) {
    session.error = 'Expo printed a localhost-only URL. Apex needs a LAN or tunnel URL for a phone.';
    return;
  }

  if (/^exp:\/\/[^\s:/]+:\d+/.test(candidate)) {
    session.expoUrl = candidate;
    session.phase = 'running';
    session.error = null;
  }
}

function stopExpoDeviceProcesses(session: ExpoDeviceSession | null) {
  for (const process of session?.processes ?? []) {
    if (process.exitCode === null && !process.killed) {
      try {
        process.kill('SIGTERM');
      } catch {
        /* process already exited */
      }
    }
  }
}

export function stopExpoDeviceSession() {
  const session = expoDeviceSession;
  expoDeviceSession = null;

  stopExpoDeviceProcesses(session);

  const directory = session?.directory;

  if (directory) {
    setTimeout(() => {
      try {
        rmSync(directory, { recursive: true, force: true });
      } catch {
        /* temporary project cleanup is best effort */
      }
    }, 2_000).unref();
  }
}

function preferredLanAddress(): string | undefined {
  const addresses = Object.values(networkInterfaces())
    .flatMap((entries) => entries ?? [])
    .filter((entry) => entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.'))
    .map((entry) => entry.address);

  const score = (address: string) => {
    if (/^192\.168\./.test(address)) {
      return 0;
    }

    if (/^10\./.test(address)) {
      return 1;
    }

    if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) {
      return 2;
    }

    if (/^100\./.test(address)) {
      return 3;
    }

    return 4;
  };

  return addresses.sort((left, right) => score(left) - score(right))[0];
}

function safeExpoEnvironment(): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};

  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) {
      continue;
    }

    if (/(KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|NVAPI|AUTH)/i.test(key)) {
      continue;
    }

    if (/:\/\/[^/\s:@]+:[^/\s@]+@/.test(value)) {
      continue;
    }

    environment[key] = value;
  }

  const safeEnvironment: NodeJS.ProcessEnv = {
    ...environment,
    CI: '0',
    EXPO_NO_TELEMETRY: '1',
    FORCE_COLOR: '0',
  };

  const lanAddress = preferredLanAddress();

  if (lanAddress) {
    safeEnvironment.REACT_NATIVE_PACKAGER_HOSTNAME = lanAddress;
  } else {
    delete safeEnvironment.REACT_NATIVE_PACKAGER_HOSTNAME;
  }

  return safeEnvironment;
}

function runExpoDeviceCommand(session: ExpoDeviceSession, command: string[], cwd: string) {
  return new Promise<number>((resolve) => {
    let child: ChildProcess;

    try {
      child = spawn(command[0], command.slice(1), {
        cwd,
        env: safeExpoEnvironment(),
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      appendExpoDeviceLog(session, `\n${error instanceof Error ? error.message : String(error)}\n`);
      resolve(1);

      return;
    }

    session.processes.push(child);

    const consume = (chunk: Buffer | string) => {
      const text = chunk.toString();
      appendExpoDeviceLog(session, text);
      console.debug('[apex expo device]', text.replace(/\s+/g, ' ').trim());
    };

    child.stdout?.on('data', consume);
    child.stderr?.on('data', consume);

    child.on('error', (error) => {
      appendExpoDeviceLog(session, `\n${error.message}\n`);
      resolve(1);
    });

    child.on('close', (code) => resolve(code ?? 1));
  });
}

const APEX_WORK_DIR_PREFIX = '/home/project/';
const APEX_WORK_DIR_PREFIX_NO_ROOT = APEX_WORK_DIR_PREFIX.replace(/^\/+/, '');

function normalizeExpoDevicePath(filePath: string): string | undefined {
  const normalized = filePath.replace(/\\/g, '/');

  let relativePath: string;

  if (normalized.startsWith(APEX_WORK_DIR_PREFIX)) {
    relativePath = normalized.slice(APEX_WORK_DIR_PREFIX.length);
  } else if (normalized.startsWith(APEX_WORK_DIR_PREFIX_NO_ROOT)) {
    relativePath = normalized.slice(APEX_WORK_DIR_PREFIX_NO_ROOT.length);
  } else if (normalized.startsWith('/')) {
    return undefined;
  } else {
    relativePath = normalized.replace(/^\.\//, '');
  }

  if (
    !relativePath ||
    relativePath.endsWith('/') ||
    relativePath.startsWith('../') ||
    relativePath.includes('/../') ||
    relativePath.includes('/./')
  ) {
    return undefined;
  }

  return relativePath;
}

async function startExpoDevice(files: Record<string, unknown>): Promise<ExpoDeviceStatus> {
  const normalizedFiles = new Map<string, string>();

  for (const [filePath, content] of Object.entries(files)) {
    const relativePath = normalizeExpoDevicePath(filePath);

    if (relativePath && typeof content === 'string') {
      normalizedFiles.set(relativePath, content);
    }
  }

  const packageJson = normalizedFiles.get('package.json');

  if (typeof packageJson !== 'string') {
    throw new Error('The active project has no package.json.');
  }

  let parsed: { dependencies?: Record<string, unknown>; devDependencies?: Record<string, unknown> };

  try {
    parsed = JSON.parse(packageJson) as typeof parsed;
  } catch {
    throw new Error('The active project has an invalid package.json.');
  }

  const hasExpo = Boolean(
    parsed.dependencies?.expo ||
    parsed.devDependencies?.expo ||
    parsed.dependencies?.['expo-router'] ||
    parsed.devDependencies?.['expo-router'],
  );

  if (!hasExpo) {
    throw new Error('The active project is not an Expo React Native project.');
  }

  stopExpoDeviceSession();

  const directory = path.join(app.getPath('temp'), `apex-expo-device-${randomUUID()}`);

  const session: ExpoDeviceSession = {
    ...idleExpoDeviceStatus(),
    phase: 'installing',
    directory,
    processes: [],
  };

  expoDeviceSession = session;
  mkdirSync(directory, { recursive: true });

  try {
    let fileCount = 0;

    for (const [relativePath, content] of normalizedFiles) {
      const target = path.join(directory, relativePath);

      if (!target.startsWith(directory + path.sep)) {
        continue;
      }

      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, content, 'utf8');
      fileCount += 1;
    }

    if (!fileCount) {
      throw new Error('The active project has no text files Apex can run.');
    }
  } catch (error) {
    stopExpoDeviceSession();
    throw error instanceof Error ? error : new Error('Apex could not write the Expo project.');
  }

  void (async () => {
    const installCode = await runExpoDeviceCommand(session, ['npm', 'install'], directory);

    if (expoDeviceSession !== session) {
      return;
    }

    if (installCode !== 0) {
      session.phase = 'error';
      session.error = 'Dependency installation failed. Check Apex Terminal output.';

      return;
    }

    if (session.expoUrl) {
      return;
    }

    session.phase = 'starting';
    appendExpoDeviceLog(session, '\n$ npm start\n');

    const startCommand =
      process.platform === 'win32' || process.platform === 'darwin'
        ? ['npm', 'start']
        : ['script', '-qec', 'npm start', '/dev/null'];

    const startCode = await runExpoDeviceCommand(session, startCommand, directory);

    if (expoDeviceSession !== session || session.expoUrl) {
      return;
    }

    session.phase = 'error';
    session.error =
      startCode === 0
        ? 'Expo exited before printing a scannable device URL.'
        : 'Expo failed to start. Check Apex Terminal output.';
  })().catch((error: unknown) => {
    if (expoDeviceSession !== session) {
      return;
    }

    const message = error instanceof Error ? error.message : String(error);
    session.phase = 'error';
    session.error = message;
    appendExpoDeviceLog(session, `\n${message}\n`);
  });

  return expoDevicePublicStatus(session);
}

async function fetchRawModels(credential: ResolvedCredential): Promise<RawModel[]> {
  return fetchProviderModels(credential, 30_000);
}

async function chatOnce(credential: ResolvedCredential, model: string, timeoutMs = 45_000): Promise<string> {
  return providerProbeText(credential, model, timeoutMs);
}

async function probeCredential(
  credential: ResolvedCredential,
  models: RawModel[],
): Promise<{ model: string; source: CredentialSource; tried: string[]; response: string } | null> {
  const verifiedOnly = credential.provider === 'nvidia' && credential.source === 'apex';
  const candidates = rankAutoCandidates(credential.provider, models, verifiedOnly).slice(0, MAX_AUTO_CANDIDATES);
  const tried: string[] = [];

  for (const model of candidates) {
    tried.push(model);

    try {
      const content = await chatOnce(credential, model, 12_000);

      if (!content) {
        continue;
      }

      setActiveConfig({
        provider: credential.provider,
        model,
        tested: true,
        credentialSource: credential.source,
      });

      return { model, source: credential.source, tried, response: content.slice(0, 120) };
    } catch {
      // A listed model may not support chat; continue with the next candidate.
    }
  }

  return null;
}

function modelProfiles(models: RawModel[], credential: ResolvedCredential): ModelProfileView[] {
  const profiles = models.map(inferProfile);

  if (credential.provider === 'nvidia' && credential.source === 'apex') {
    const verified = new Set(verifiedChatModelIds());

    for (const profile of profiles) {
      if (!verified.has(profile.id)) {
        profile.usable = false;
        profile.rejectReason = 'Chat endpoint unavailable for the shared key.';
      }
    }
  }

  return profiles.sort((a, b) => a.id.localeCompare(b.id));
}

function runtimeCredential(runtime: ActiveRuntime): ResolvedCredential | null {
  if (runtime.status !== 'ready') {
    return null;
  }

  return {
    provider: runtime.provider,
    apiKey: runtime.apiKey,
    baseUrl: runtime.baseUrl,
    credentialKind: runtime.credentialKind,
    region: runtime.region,
    accessKeyId: runtime.accessKeyId,
    sessionToken: runtime.sessionToken,
    source: runtime.source,
    maskedApiKey:
      runtime.credentialKind === 'aws' && runtime.accessKeyId
        ? maskApiKey(runtime.accessKeyId)
        : maskApiKey(runtime.apiKey),
  };
}

async function proxyChatCompletion(_request: Request, body: Record<string, unknown>): Promise<Response> {
  const active = resolveActiveRuntime();

  if (active.status === 'invalid') {
    return jsonResponse(
      {
        error: `The activated ${PROVIDER_DEFINITIONS[active.provider].shortLabel} key is no longer available. Reactivate a model in Apex API Keys.`,
      },
      401,
      CORS_HEADERS,
    );
  }

  const requestedModel = typeof body.model === 'string' ? body.model : '';

  let credential = runtimeCredential(active);

  if (!credential) {
    const shared = sharedCredential();

    if (!shared) {
      return jsonResponse(
        { error: 'No active Apex provider key configured. Add a key in Apex API Keys.' },
        401,
        CORS_HEADERS,
      );
    }

    if (!verifiedChatModelIds().includes(requestedModel)) {
      return jsonResponse(
        { error: `Model '${requestedModel}' is not in the Apex verified chat allowlist.` },
        400,
        CORS_HEADERS,
      );
    }

    body.model = requestedModel;
    credential = shared;
  } else if (active.status === 'ready') {
    body.model = resolveChatCompletionModel({
      activeProvider: active.provider,
      activeSource: active.source,
      activeModel: active.model,
      requestedModel,
      verifiedModelIds:
        active.provider === 'nvidia' && active.source === 'apex' ? verifiedChatModelIds() : [requestedModel],
    });
  }

  try {
    return await chatWithProvider(credential, body, 180_000);
  } catch (error) {
    const secrets = [credential.apiKey, credential.accessKeyId, credential.sessionToken];

    return jsonResponse(
      {
        error: redactSecret(error instanceof Error ? error.message : String(error), secrets),
      },
      502,
      CORS_HEADERS,
    );
  }
}

const NEON_SQL_ENDPOINT = 'https://console.neon.tech/api/v2/projects';
const MONGO_DATA_ENDPOINT = 'https://data.mongodb-api.com';
const MONGO_DATA_ACTIONS = new Set(['findOne', 'insertOne', 'updateOne', 'deleteOne', 'aggregate', 'findMany']);

async function applyDatabaseWrite(
  connector: DatabaseConnectorId,
  body: Record<string, unknown>,
  expectedOperation?: DatabaseOperation,
): Promise<Response> {
  const provider = body.provider ?? connector;

  if (!isDatabaseProvider(provider) || provider !== connector) {
    throw new Error('The action provider does not match the selected connector.');
  }

  const operation = body.operation ?? expectedOperation;

  if (!isDatabaseOperation(operation) || (expectedOperation && operation !== expectedOperation)) {
    throw new Error('Unsupported database operation.');
  }

  assertDatabaseWriteAllowed({
    provider,
    operation,
    payload: typeof body.payload === 'string' ? body.payload : '',
    confirmDestructive: body.confirmDestructive === true,
  });

  const resolved = resolveDatabaseCredential(connector);

  if (!resolved) {
    throw new Error(`Connect ${connector === 'neon' ? 'Neon' : 'MongoDB'} before applying changes.`);
  }

  const { record } = resolved;
  const secrets = [record.connectionString, record.apiKey];

  let upstream: Response;

  if (connector === 'neon') {
    if (!record.apiKey || !record.metadata.projectId || !record.metadata.branchId) {
      throw new Error('Add a Neon API key, project ID and branch ID before applying changes.');
    }

    const project = encodeURIComponent(record.metadata.projectId.slice(0, 256));
    const branch = encodeURIComponent(record.metadata.branchId.slice(0, 256));

    upstream = await fetch(`${NEON_SQL_ENDPOINT}/${project}/branches/${branch}/sql`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${record.apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'ApexBySpyroCompanies/1.0',
      },
      body: JSON.stringify({ query: body.payload }),
      signal: AbortSignal.timeout(30_000),
      cache: 'no-store',
    });
  } else {
    if (!record.apiKey || !record.metadata.appId) {
      throw new Error('Add a MongoDB Data API key and app ID before applying changes.');
    }

    let parsed: Record<string, unknown>;

    try {
      const value = JSON.parse(body.payload as string) as unknown;

      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('MongoDB operations must be a JSON object.');
      }

      parsed = value as Record<string, unknown>;
    } catch (error) {
      throw error instanceof Error ? error : new Error('MongoDB operations must be a JSON object.');
    }

    const action =
      typeof parsed.action === 'string' ? parsed.action : operation === 'collection' ? 'findOne' : 'updateOne';

    if (!MONGO_DATA_ACTIONS.has(action)) {
      throw new Error(`MongoDB Data API action '${action}' is not allowed.`);
    }

    const appId = encodeURIComponent(record.metadata.appId.slice(0, 256));

    const data = {
      dataSource: typeof parsed.dataSource === 'string' ? parsed.dataSource : record.metadata.cluster || 'Cluster0',
      database: parsed.database ?? record.metadata.database,
      collection: parsed.collection,
      ...parsed,
    };

    if (!data.database || !data.collection) {
      throw new Error('MongoDB operations need a database and collection name.');
    }

    upstream = await fetch(
      `${MONGO_DATA_ENDPOINT}/app/${appId}/endpoint/data/v1/action/${encodeURIComponent(action)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Request-Headers': '*',
          'api-key': record.apiKey,
          'User-Agent': 'ApexBySpyroCompanies/1.0',
        },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(30_000),
        cache: 'no-store',
      },
    );
  }

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => '');
    throw new Error(redactDatabaseError(`Database provider returned ${upstream.status}: ${detail}`, secrets));
  }

  return jsonResponse(
    {
      ok: true,
      provider,
      operation,
      applied: true,
      message: `Applied ${operation} to ${provider} using ${resolved.source === 'apex' ? 'shared' : 'your'} credentials.`,
    },
    200,
    CORS_HEADERS,
  );
}

async function handleDatabaseRoute(request: Request, pathname: string, method: string): Promise<Response> {
  const databasePrefix = APEX_DATABASE_ROUTES.status.slice(API_PREFIX.length);

  if (pathname === databasePrefix && method === 'GET') {
    return jsonResponse({ connectors: allDatabaseStatuses() }, 200, CORS_HEADERS);
  }

  const match = /^\/database\/([^/]+)(?:\/(query|migrate))?$/.exec(pathname);

  if (!match || !isDatabaseConnectorId(match[1])) {
    return jsonResponse({ error: 'Choose Neon or MongoDB.' }, 400, CORS_HEADERS);
  }

  const connector = match[1];
  const action = match[2];

  if (action && method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, CORS_HEADERS);
  }

  if (action === 'query' || action === 'migrate') {
    try {
      const body = await readBoundedJson(request, DATABASE_LIMITS.MAX_SQL_CHARS * 2);
      return await applyDatabaseWrite(connector, body, action === 'migrate' ? 'migration' : undefined);
    } catch (error) {
      return jsonResponse({ error: redactDatabaseError(error) }, 400, CORS_HEADERS);
    }
  }

  if (method === 'GET') {
    return jsonResponse({ connector, status: databaseStatus(connector) }, 200, CORS_HEADERS);
  }

  if (method === 'DELETE') {
    return jsonResponse({ connector, status: deleteDatabaseCredential(connector) }, 200, CORS_HEADERS);
  }

  if (method === 'POST') {
    try {
      const body = await readBoundedJson(request, DATABASE_LIMITS.MAX_SECRET_CHARS * 4);

      const status = saveDatabaseCredential(connector, {
        ...(typeof body.connectionString === 'string' ? { connectionString: body.connectionString } : {}),
        ...(typeof body.apiKey === 'string' ? { apiKey: body.apiKey } : {}),
        ...(typeof body.projectId === 'string' ? { projectId: body.projectId } : {}),
        ...(typeof body.branchId === 'string' ? { branchId: body.branchId } : {}),
        ...(typeof body.appId === 'string' ? { appId: body.appId } : {}),
        ...(typeof body.cluster === 'string' ? { cluster: body.cluster } : {}),
      });

      return jsonResponse({ connector, status }, 200, CORS_HEADERS);
    } catch (error) {
      return jsonResponse({ error: redactDatabaseError(error) }, 400, CORS_HEADERS);
    }
  }

  return jsonResponse({ error: 'Method not allowed.' }, 405, CORS_HEADERS);
}

/* -------------------------------------------------------------------------- */
/* Git import credentials and cloning                                          */
/* -------------------------------------------------------------------------- */

interface GitCredentialRecord {
  token: string;
  username?: string;
  provider: GitProviderId;
  host: string;
  createdAt: string;
  updatedAt: string;
}

type GitVaultFile = Record<string, EncryptedRecord>;

function gitCredentialsFile(): string {
  return path.join(dataDirectory(), 'apex-local-git-credentials.json');
}

function readGitVault(): GitVaultFile {
  if (!existsSync(gitCredentialsFile())) {
    return {};
  }

  try {
    const parsed = JSON.parse(readFileSync(gitCredentialsFile(), 'utf8')) as GitVaultFile;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeGitVault(vault: GitVaultFile): void {
  const file = gitCredentialsFile();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(vault, null, 2), { mode: 0o600 });
}

function encryptGitRecord(value: GitCredentialRecord): EncryptedRecord {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', vaultKey(), iv);
  const payload = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);

  return {
    iv: iv.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
    payload: payload.toString('base64url'),
  };
}

function decryptGitRecord(record: EncryptedRecord): GitCredentialRecord | null {
  try {
    const decipher = createDecipheriv('aes-256-gcm', vaultKey(), Buffer.from(record.iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(record.tag, 'base64url'));

    const decoded = Buffer.concat([
      decipher.update(Buffer.from(record.payload, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(decoded) as GitCredentialRecord;

    return parsed && typeof parsed.token === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function gitCredentialId(provider: GitProviderId, host: string): string {
  return `git:${provider}:${host}`;
}

function storedGitCredential(provider: GitProviderId, host: string): GitCredentialRecord | null {
  const encrypted = readGitVault()[gitCredentialId(provider, host)];
  return encrypted ? decryptGitRecord(encrypted) : null;
}

function gitStatusView(provider: GitProviderId) {
  const definition = GIT_PROVIDERS[provider];
  const record = storedGitCredential(provider, definition.host);

  return {
    provider,
    label: definition.label,
    host: definition.host,
    configured: Boolean(record?.token),
    maskedToken: record?.token ? maskApiKey(record.token) : null,
    username: record?.username ?? null,
    updatedAt: record?.updatedAt ?? null,
    tokenScope: definition.tokenScope,
    docsUrl: definition.docsUrl,
  };
}

function allGitStatuses() {
  return Object.keys(GIT_PROVIDERS)
    .filter(isGitProviderId)
    .map((provider) => gitStatusView(provider));
}

function gitCredentialHeaders(provider: GitProviderId, token: string, username?: string): Record<string, string> {
  if (provider === 'gitlab') {
    return { 'PRIVATE-TOKEN': token };
  }

  if (provider === 'bitbucket' && username) {
    return { Authorization: `Basic ${Buffer.from(`${username}:${token}`).toString('base64')}` };
  }

  return { Authorization: `Bearer ${token}` };
}

async function validateGitCredential(
  provider: GitProviderId,
  token: string,
  username: string | undefined,
): Promise<void> {
  const definition = GIT_PROVIDERS[provider];
  const response = await fetch(`${definition.apiBaseUrl}/user`, {
    headers: { ...gitCredentialHeaders(provider, token, username), 'User-Agent': 'ApexBySpyroCompanies/1.0' },
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Apex could not validate that ${definition.label} token (HTTP ${response.status}).`);
  }
}

function gitCloneAuth(record: GitCredentialRecord | null, provider: GitProviderId) {
  if (!record) {
    return undefined;
  }

  const defaultUsername =
    provider === 'bitbucket' ? 'x-token-auth' : provider === 'gitlab' ? 'oauth2' : 'x-access-token';

  return { username: record.username || defaultUsername, password: record.token };
}

function collectGitImportFiles(dir: string) {
  const files: Array<{ path: string; content: string }> = [];
  const skipped: string[] = [];
  let totalBytes = 0;

  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (['.git', 'node_modules', '.github', '.vscode', 'dist', 'build'].includes(entry.name)) {
        continue;
      }

      const absolute = path.join(current, entry.name);

      if (entry.isDirectory()) {
        walk(absolute);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      const relative = path.relative(dir, absolute).split(path.sep).join('/');

      if (!isImportableGitFile(relative)) {
        continue;
      }

      const size = statSync(absolute).size;

      if (size > GIT_FILE_LIMITS.maxFileBytes) {
        skipped.push(`${relative} (too large)`);
        continue;
      }

      if (totalBytes + size > GIT_FILE_LIMITS.maxTotalBytes) {
        skipped.push(`${relative} (would exceed total size limit)`);
        continue;
      }

      const buffer = readFileSync(absolute);

      if (buffer.includes(0)) {
        skipped.push(`${relative} (binary)`);
        continue;
      }

      totalBytes += size;
      files.push({ path: relative, content: buffer.toString('utf8') });
    }
  };

  walk(dir);
  return { files, skipped };
}

async function cloneGitRepository(body: Record<string, unknown>): Promise<Response> {
  const repoUrl = typeof body.repoUrl === 'string' ? body.repoUrl : '';
  const branch = typeof body.branch === 'string' && body.branch.trim() ? body.branch.trim() : undefined;
  const parsed = parseGitRepoUrl(repoUrl);

  if (!parsed) {
    return jsonResponse(
      { error: 'Use an HTTPS GitHub, GitLab, or Bitbucket repository URL.' },
      400,
      CORS_HEADERS,
    );
  }

  if (branch && !/^[A-Za-z0-9][A-Za-z0-9._~\/-]*$/.test(branch)) {
    return jsonResponse({ error: 'That branch name is not valid.' }, 400, CORS_HEADERS);
  }

  const credential = storedGitCredential(parsed.provider, parsed.host);
  const dir = mkdtempSync(path.join(tmpdir(), 'apex-git-'));

  try {
    await git.clone({
      fs,
      http: gitHttp,
      dir,
      url: parsed.cloneUrl,
      ...(branch ? { ref: branch } : {}),
      singleBranch: true,
      depth: 1,
      onAuth: () => gitCloneAuth(credential, parsed.provider),
      onAuthFailure: () => {
        throw new Error('Repository access was denied. Add a user-owned token in Apex, then retry.');
      },
    });

    const commit = await git.resolveRef({ fs, dir, ref: 'HEAD' });
    const { files, skipped } = collectGitImportFiles(dir);

    return jsonResponse(
      {
        ...parsed,
        commit,
        files,
        skipped,
        credentialSource: credential ? 'user' : 'public',
      },
      200,
      CORS_HEADERS,
    );
  } catch (error) {
    const message = redactSecret(error instanceof Error ? error.message : String(error), [credential?.token]);
    return jsonResponse({ error: message }, 400, CORS_HEADERS);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function handleGitRoute(request: Request, pathname: string, method: string): Promise<Response> {
  if (pathname === APEX_GIT_ROUTES.status && method === 'GET') {
    return jsonResponse({ providers: allGitStatuses() }, 200, CORS_HEADERS);
  }

  if (pathname === APEX_GIT_ROUTES.credentials) {
    if (method === 'DELETE') {
      const url = new URL(request.url);
      const provider = url.searchParams.get('provider');

      if (!isGitProviderId(provider)) {
        return jsonResponse({ error: 'Choose GitHub, GitLab, or Bitbucket.' }, 400, CORS_HEADERS);
      }

      const vault = readGitVault();
      delete vault[gitCredentialId(provider, GIT_PROVIDERS[provider].host)];
      writeGitVault(vault);

      return jsonResponse({ status: gitStatusView(provider) }, 200, CORS_HEADERS);
    }

    if (method === 'POST') {
      const body = await readBoundedJson(request, 2048);
      const provider = body.provider;

      if (!isGitProviderId(provider)) {
        return jsonResponse({ error: 'Choose GitHub, GitLab, or Bitbucket.' }, 400, CORS_HEADERS);
      }

      const token = typeof body.token === 'string' ? body.token.trim() : '';

      if (token.length < 8 || token.length > 512 || /\s/.test(token)) {
        return jsonResponse({ error: 'Enter a valid user-owned access token.' }, 400, CORS_HEADERS);
      }

      const username = typeof body.username === 'string' ? body.username.trim() : undefined;

      if (username && !/^[A-Za-z0-9._-]{1,100}$/.test(username)) {
        return jsonResponse({ error: 'Enter a valid Bitbucket username.' }, 400, CORS_HEADERS);
      }

      try {
        await validateGitCredential(provider, token, username);
      } catch (error) {
        return jsonResponse(
          { error: redactSecret(error instanceof Error ? error.message : String(error), [token]) },
          400,
          CORS_HEADERS,
        );
      }

      const now = new Date().toISOString();
      const previous = storedGitCredential(provider, GIT_PROVIDERS[provider].host);
      const record: GitCredentialRecord = {
        token,
        ...(username ? { username } : {}),
        provider,
        host: GIT_PROVIDERS[provider].host,
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
      };
      const vault = readGitVault();
      vault[gitCredentialId(provider, GIT_PROVIDERS[provider].host)] = encryptGitRecord(record);
      writeGitVault(vault);

      return jsonResponse({ status: gitStatusView(provider) }, 200, CORS_HEADERS);
    }

    return jsonResponse({ error: 'Method not allowed.' }, 405, CORS_HEADERS);
  }

  if (pathname === APEX_GIT_ROUTES.clone && method === 'POST') {
    const body = await readBoundedJson(request, 16_384);
    return cloneGitRepository(body);
  }

  return jsonResponse({ error: 'Unknown Apex git route.' }, 404, CORS_HEADERS);
}

async function handleProvidersRoute(request: Request, pathname: string, url: URL, method: string): Promise<Response> {
  if (pathname === '/providers' && method === 'GET') {
    return jsonResponse(providerPayload());
  }

  if (pathname === '/providers' && method === 'POST') {
    const body = await readJson(request);
    const validation = validateProviderCredentialInput(body);

    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, 400);
    }

    const { provider, secrets, maskedApiKey, ...credentialFields } = validation.value;
    const definition = PROVIDER_DEFINITIONS[provider];
    const storedValue = {
      apiKey: credentialFields.apiKey,
      baseUrl: credentialFields.baseUrl,
      credentialKind: credentialFields.credentialKind,
      ...(credentialFields.region ? { region: credentialFields.region } : {}),
      ...(credentialFields.accessKeyId ? { accessKeyId: credentialFields.accessKeyId } : {}),
      ...(credentialFields.sessionToken ? { sessionToken: credentialFields.sessionToken } : {}),
    };
    const candidate: ResolvedCredential = {
      provider,
      ...credentialFields,
      source: 'user',
      maskedApiKey,
    };

    try {
      const models = await fetchRawModels(candidate);

      if (!models.length) {
        return jsonResponse(
          { error: `${definition.shortLabel} returned no models. Check the key and endpoint.` },
          401,
        );
      }

      saveCredential(provider, storedValue);

      return jsonResponse({ ...providerPayload(), modelCount: models.length });
    } catch (error) {
      return jsonResponse(
        {
          error: `Could not verify that key: ${redactSecret(error instanceof Error ? error.message : String(error), secrets)}`,
        },
        401,
      );
    }
  }

  if (pathname === '/providers' && method === 'DELETE') {
    const body = await readJson(request);

    if (!isProviderId(body.provider)) {
      return jsonResponse({ error: 'Choose a supported Apex provider to remove.' }, 400);
    }

    removeCredential(body.provider);

    const active = activeConfig();

    if (active?.provider === body.provider && !(body.provider === 'nvidia' && sharedCredential())) {
      clearActiveConfig();
    }

    return jsonResponse(providerPayload());
  }

  if (pathname === '/providers/models' && method === 'GET') {
    const providerParam = url.searchParams.get('provider');

    if (!isProviderId(providerParam)) {
      return jsonResponse({ error: 'Choose a supported Apex provider.' }, 400);
    }

    const credential = resolveCredential(providerParam);

    if (!credential) {
      return jsonResponse({ error: `Add ${PROVIDER_DEFINITIONS[providerParam].shortLabel} credentials first.` }, 401);
    }

    try {
      const models = modelProfiles(await fetchRawModels(credential), credential);
      const active = activeConfig();

      return jsonResponse({
        provider: providerParam,
        source: credential.source,
        models,
        activeModelId: active?.provider === providerParam ? active.model : null,
        total: models.length,
        usable: models.filter((model) => model.usable).length,
      });
    } catch (error) {
      return jsonResponse(
        { error: redactSecret(error instanceof Error ? error.message : String(error), [credential.apiKey]) },
        502,
      );
    }
  }

  if (pathname === '/providers/test' && method === 'POST') {
    const body = await readJson(request);

    if (!isProviderId(body.provider)) {
      return jsonResponse({ error: 'Choose a supported Apex provider.' }, 400);
    }

    const model = typeof body.model === 'string' ? body.model.trim() : '';

    if (!model) {
      return jsonResponse({ error: 'Choose a model to test.' }, 400);
    }

    const credential = resolveCredential(body.provider);

    if (!credential) {
      return jsonResponse({ error: 'Save a provider key first.' }, 401);
    }

    const started = Date.now();

    try {
      const content = await chatOnce(credential, model);
      return jsonResponse({
        ok: true,
        provider: credential.provider,
        model,
        content: content.slice(0, 240),
        latencyMs: Date.now() - started,
      });
    } catch (error) {
      return jsonResponse(
        {
          ok: false,
          provider: credential.provider,
          model,
          error: redactSecret(error instanceof Error ? error.message : String(error), [credential.apiKey]),
        },
        502,
      );
    }
  }

  if (pathname === '/providers/auto' && method === 'POST') {
    const body = await readJson(request);

    if (!isProviderId(body.provider)) {
      return jsonResponse({ error: 'Choose a supported Apex provider.' }, 400);
    }

    const credential = resolveCredential(body.provider);

    if (!credential) {
      return jsonResponse({ error: 'Save a provider key first.' }, 401);
    }

    try {
      const models = await fetchRawModels(credential);
      const result = await probeCredential(credential, models);

      if (result) {
        return jsonResponse({ ok: true, provider: credential.provider, ...result });
      }

      if (credential.provider === 'nvidia' && credential.source === 'user') {
        const shared = sharedCredential();

        if (shared) {
          const fallback = await probeCredential(shared, await fetchRawModels(shared));

          if (fallback) {
            return jsonResponse({ ok: true, provider: 'nvidia', ...fallback });
          }
        }
      }

      return jsonResponse(
        { ok: false, error: 'No responsive model found. Try another key or pull models again.' },
        502,
      );
    } catch (error) {
      return jsonResponse(
        {
          ok: false,
          error: redactSecret(error instanceof Error ? error.message : String(error), [
            credential.apiKey,
            sharedCredential()?.apiKey,
          ]),
        },
        502,
      );
    }
  }

  if (pathname === '/providers/active' && method === 'GET') {
    return jsonResponse({ active: activeConfig() });
  }

  if (pathname === '/providers/active' && method === 'POST') {
    const body = await readJson(request);

    if (!isProviderId(body.provider)) {
      return jsonResponse({ error: 'Choose a supported Apex provider.' }, 400);
    }

    const model = typeof body.model === 'string' ? body.model.trim() : '';

    if (!model) {
      return jsonResponse({ error: 'Choose a model to activate.' }, 400);
    }

    const credential = resolveCredential(body.provider);

    if (!credential) {
      return jsonResponse({ error: 'Save a provider key first.' }, 401);
    }

    try {
      const models = await fetchRawModels(credential);

      if (!models.some((candidate) => candidate.id === model)) {
        return jsonResponse(
          {
            error: `${model} is not in the ${PROVIDER_DEFINITIONS[body.provider].shortLabel} catalog. Pull models and try again.`,
          },
          400,
        );
      }
    } catch (error) {
      return jsonResponse(
        { error: redactSecret(error instanceof Error ? error.message : String(error), [credential.apiKey]) },
        502,
      );
    }

    const active = setActiveConfig({
      provider: body.provider,
      model,
      tested: body.tested === true,
      credentialSource: credential.source,
    });

    return jsonResponse({ active });
  }

  if (pathname === '/providers/active' && method === 'DELETE') {
    clearActiveConfig();
    return jsonResponse({ active: null });
  }

  return jsonResponse({ error: 'Unknown Apex provider route.' }, 404);
}

async function handleModelsRoute(pathname: string, method: string): Promise<Response> {
  if (pathname === '/models' && method === 'GET') {
    const active = resolveActiveRuntime();
    const credential = runtimeCredential(active) ?? sharedCredential();

    if (!credential) {
      return jsonResponse({ error: 'No Apex provider key configured.' }, 401);
    }

    try {
      const models = modelProfiles(await fetchRawModels(credential), credential);

      return jsonResponse({
        models,
        total: models.length,
        usable: models.filter((model) => model.usable).length,
      });
    } catch (error) {
      return jsonResponse(
        { error: redactSecret(error instanceof Error ? error.message : String(error), [credential.apiKey]) },
        502,
      );
    }
  }

  return jsonResponse({ error: 'Unknown Apex model route.' }, 404);
}

async function handleNvidiaRoute(request: Request, pathname: string, method: string): Promise<Response> {
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (pathname === '/nvidia/v1/active' && method === 'GET') {
    const active = resolveActiveRuntime();

    const body =
      active.status === 'ready'
        ? {
            active: true,
            provider: active.provider,
            model: active.model,
            label: active.label,
            source: active.source,
          }
        : { active: false, provider: null, model: null, label: null, source: null };

    return jsonResponse(body, 200, CORS_HEADERS);
  }

  if (pathname === '/nvidia/v1/models' && method === 'GET') {
    const active = resolveActiveRuntime();

    if (active.status === 'invalid') {
      return jsonResponse(
        { error: `The activated ${PROVIDER_DEFINITIONS[active.provider].shortLabel} key is no longer available.` },
        401,
        CORS_HEADERS,
      );
    }

    const credential = runtimeCredential(active) ?? sharedCredential();

    if (!credential) {
      return jsonResponse({ error: 'No active Apex provider key configured.' }, 401, CORS_HEADERS);
    }

    try {
      const rawModels = await fetchRawModels(credential);
      const allowed = new Set(verifiedChatModelIds());
      const sharedNvidia = credential.provider === 'nvidia' && credential.source === 'apex';

      const data = rawModels
        .filter((model) => !sharedNvidia || allowed.has(model.id))
        .map((model) => ({
          ...model,
          object: 'model',
          owned_by: model.owned_by ?? PROVIDER_DEFINITIONS[credential.provider].shortLabel,
        }));

      return jsonResponse({ object: 'list', data }, 200, CORS_HEADERS);
    } catch (error) {
      return jsonResponse(
        { error: redactSecret(error instanceof Error ? error.message : String(error), [credential.apiKey]) },
        502,
        CORS_HEADERS,
      );
    }
  }

  if (pathname === '/nvidia/v1/chat/completions' && method === 'POST') {
    return proxyChatCompletion(request, await readJson(request));
  }

  return jsonResponse({ error: 'Unknown Apex adapter route.' }, 404, CORS_HEADERS);
}

function agentWorkspace(agent: LocalAgentId): string {
  // Keep agent CWDs outside the Apex data directory that holds encrypted vaults.
  const root = path.join(tmpdir(), 'apex-by-spyro-companies', 'agent-workspaces', agent);
  mkdirSync(root, { recursive: true });
  return root;
}

function isAgentWorkspaceFile(relativePath: string): boolean {
  const segments = relativePath.split('/');

  if (segments.some((segment) => AGENT_WORKSPACE_IGNORED_DIRS.has(segment))) {
    return false;
  }

  return !segments.some((segment) => segment.startsWith('.apex-'));
}

/**
 * Copy the visible Apex project into the agent's isolated CWD. The agent sees
 * the same files the user sees, but never the encrypted Apex vault directory.
 */
function prepareAgentWorkspace(agent: LocalAgentId, files: Record<string, string>): LocalAgentWorkspaceResult {
  const root = agentWorkspace(agent);

  for (const entry of readdirSync(root, { withFileTypes: true })) {
    rmSync(path.join(root, entry.name), { recursive: true, force: true });
  }

  let fileCount = 0;
  let skipped = 0;

  for (const [rawPath, content] of Object.entries(files)) {
    if (fileCount >= AGENT_WORKSPACE_MAX_FILES || Buffer.byteLength(content, 'utf8') > AGENT_WORKSPACE_FILE_LIMIT) {
      skipped += 1;
      continue;
    }

    const relativePath = normalizeExpoDevicePath(rawPath);

    if (!relativePath || !isAgentWorkspaceFile(relativePath) || relativePath.includes('\0')) {
      skipped += 1;
      continue;
    }

    const target = path.join(root, relativePath);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content, 'utf8');
    fileCount += 1;
  }

  return { ok: true, fileCount, skipped };
}

function agentWorkspaceFiles(root: string): Record<string, string> {
  const files: Record<string, string> = {};

  const walk = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.apex-')) {
        continue;
      }

      const fullPath = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        if (isAgentWorkspaceFile(path.relative(root, fullPath).split(path.sep).join('/'))) {
          walk(fullPath);
        }
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      const relativePath = path.relative(root, fullPath).split(path.sep).join('/');

      if (!isAgentWorkspaceFile(relativePath) || Buffer.byteLength(relativePath, 'utf8') > 4096) {
        continue;
      }

      try {
        const content = readFileSync(fullPath, 'utf8');

        if (content.includes('\0') || Buffer.byteLength(content, 'utf8') > AGENT_WORKSPACE_FILE_LIMIT) {
          continue;
        }

        files[relativePath] = content;
      } catch {
        // Unreadable agent scratch files are not project changes.
      }
    }
  };

  walk(root);
  return files;
}

/** Only changes to the copied project are sent back for review-first apply. */
function collectAgentWorkspaceChanges(
  agent: LocalAgentId,
  before: Record<string, string>,
): { files: Record<string, string>; deleted: string[] } {
  const after = agentWorkspaceFiles(agentWorkspace(agent));
  const files: Record<string, string> = {};
  const deleted: string[] = [];

  for (const [relativePath, content] of Object.entries(after)) {
    if (before[relativePath] !== content) {
      files[`${APEX_WORK_DIR_PREFIX}${relativePath}`] = content;
    }
  }

  for (const relativePath of Object.keys(before)) {
    if (!(relativePath in after)) {
      deleted.push(`${APEX_WORK_DIR_PREFIX}${relativePath}`);
    }
  }

  return { files, deleted };
}

// Keep interactive login children alive after the route returns the device code.
const agentLoginProcesses = new Map<LocalAgentId, ChildProcess>();
const agentRunProcesses = new Map<LocalAgentId, ChildProcess>();

function agentEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };

  for (const key of APEX_SECRET_ENV_KEYS) {
    delete env[key];
  }

  return env;
}

function internalSecretValues(): string[] {
  return [...APEX_SECRET_ENV_KEYS]
    .map((key) => process.env[key])
    .filter((value): value is string => typeof value === 'string' && value.length >= 6);
}

function stripAnsi(value: string): string {
  return value.replace(/\x1B\[[0-9;]*[A-Za-z]/g, '').slice(0, LOCAL_AGENT_OUTPUT_LIMIT);
}

/** Codex auth is local CLI state; only an explicit "Not logged in" blocks runs. */
function agentAuthenticated(agent: LocalAgentId): Promise<boolean> {
  if (agent !== 'codex') {
    return Promise.resolve(true);
  }

  const definition = LOCAL_AGENT_DEFINITIONS[agent];

  return new Promise((resolve) => {
    let output = '';
    let settled = false;
    let timer: NodeJS.Timeout | undefined;

    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };

    const child = spawn(definition.command, ['login', 'status'], {
      cwd: agentWorkspace(agent),
      env: agentEnvironment(),
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    child.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('error', () => finish(true));
    child.on('close', () => finish(!/not logged in/i.test(stripAnsi(output))));
    timer = setTimeout(() => {
      child.kill();
      finish(true);
    }, 5000);
    timer.unref?.();
  });
}

/** Starts the fixed Codex device-login flow and returns the URL/code to the UI. */
function runAgentLogin(agent: LocalAgentId): Promise<LocalAgentLoginResult> {
  const definition = LOCAL_AGENT_DEFINITIONS[agent];
  const previous = agentLoginProcesses.get(agent);

  if (previous && !previous.killed) {
    previous.kill();
  }

  return new Promise((resolve) => {
    let output = '';
    let settled = false;
    let timer: NodeJS.Timeout | undefined;

    const finish = (result: Omit<LocalAgentLoginResult, 'agent'>) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({ agent, ...result });
    };

    const child = spawn(definition.command, ['login', '--device-auth'], {
      cwd: agentWorkspace(agent),
      env: agentEnvironment(),
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    agentLoginProcesses.set(agent, child);

    const maybeFinish = () => {
      if (settled) return;

      const clean = stripAnsi(output);
      const url = clean.match(/https:\/\/auth\.openai\.com\/codex\/device/)?.[0];
      const code = clean.match(/\b[A-Z0-9]{4,5}-[A-Z0-9]{4,5}\b/)?.[0];

      if (!url || !code) {
        return;
      }

      void shell.openExternal(url).catch(() => undefined);
      finish({
        ok: true,
        url,
        code,
        output: redactSecret(clean.slice(0, LOCAL_AGENT_OUTPUT_LIMIT), internalSecretValues()),
      });
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString().slice(0, LOCAL_AGENT_OUTPUT_LIMIT * 2);
      maybeFinish();
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      output += chunk.toString().slice(0, LOCAL_AGENT_OUTPUT_LIMIT * 2);
      maybeFinish();
    });
    child.on('error', () => {
      agentLoginProcesses.delete(agent);
      finish({ ok: false, error: `${definition.command} could not be started.` });
    });
    child.on('close', () => {
      agentLoginProcesses.delete(agent);
      if (!settled) {
        finish({ ok: false, error: `${definition.command} ended before showing a sign-in link.` });
      }
    });
    timer = setTimeout(() => {
      if (!settled) {
        child.kill();
        agentLoginProcesses.delete(agent);
        finish({ ok: false, error: 'Codex sign-in did not start in time.' });
      }
    }, 15000);
  });
}

function runAgentVersion(agent: LocalAgentId): Promise<{ available: boolean; version?: string; detail: string }> {
  const definition = LOCAL_AGENT_DEFINITIONS[agent];

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const child = spawn(definition.command, ['--version'], {
      cwd: agentWorkspace(agent),
      env: agentEnvironment(),
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const finish = (result: { available: boolean; version?: string; detail: string }) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', () => finish({ available: false, detail: `${definition.command} is not installed or not on PATH.` }));
    child.on('close', (code) => {
      const version = stripAnsi(`${stdout || stderr}`).trim().split('\n')[0]?.trim();
      finish(
        code === 0 && version
          ? { available: true, version: version.slice(0, 120), detail: 'Detected and ready.' }
          : { available: false, detail: 'The CLI is present but did not respond to --version.' },
      );
    });
    timer = setTimeout(() => {
      child.kill();
      finish({ available: false, detail: 'The CLI did not respond in time.' });
    }, 8000);
  });
}

async function localAgentStatuses(): Promise<LocalAgentStatus[]> {
  return Promise.all(
    LOCAL_AGENT_IDS.map(async (id) => {
      const definition = LOCAL_AGENT_DEFINITIONS[id];
      const [status, authenticated] = await Promise.all([runAgentVersion(id), agentAuthenticated(id)]);

      return {
        id,
        label: definition.label,
        shortLabel: definition.shortLabel,
        available: status.available,
        authenticated,
        version: status.version,
        detail: status.detail,
        authLabel: definition.authLabel,
        docsUrl: definition.docsUrl,
        description: definition.description,
      };
    }),
  );
}

interface AgentRunOptions {
  onEvent?: (event: LocalAgentRunEvent) => void;
  useApexTools?: boolean;
}

/** Codex's JSONL events become the same activity labels Apex uses for its own tools. */
function parseCodexEventLine(line: string):
  | { text?: string; kind?: 'message' | 'log'; activity?: { label: string; detail?: string } }
  | undefined {
  const trimmed = line.trim();

  if (!trimmed) {
    return undefined;
  }

  if (!trimmed.startsWith('{')) {
    return { text: line, kind: 'log' };
  }

  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const item = parsed.item && typeof parsed.item === 'object' ? (parsed.item as Record<string, unknown>) : undefined;
    const itemType = typeof item?.type === 'string' ? item.type : undefined;
    const completed = parsed.type === 'item.completed';

    if (itemType === 'agent_message' || itemType === 'assistant_message') {
      return typeof item?.text === 'string' ? { text: item.text, kind: 'message' } : undefined;
    }

    if (itemType === 'reasoning') {
      return {
        activity: {
          label: completed ? 'Finished thinking' : 'Thinking',
          detail: typeof item?.text === 'string' ? item.text.replace(/\s+/g, ' ').slice(0, 140) : undefined,
        },
      };
    }

    if (itemType === 'command_execution') {
      return {
        activity: {
          label: completed ? 'Command finished' : 'Running command',
          detail: typeof item?.command === 'string' ? item.command.replace(/\s+/g, ' ').slice(0, 180) : undefined,
        },
      };
    }

    if (itemType === 'mcp_tool_call' || itemType === 'mcp_tool_use') {
      const tool = item?.tool ?? item?.name;

      return {
        activity: {
          label: completed ? 'Apex tool finished' : 'Using Apex tool',
          detail: typeof tool === 'string' ? tool.slice(0, 120) : undefined,
        },
      };
    }

    if (itemType === 'file_change' || itemType === 'file_edit') {
      const count = Array.isArray(item?.changes) ? item.changes.length : 0;

      return {
        activity: {
          label: completed ? 'Project files updated' : 'Updating project files',
          detail: count ? `${count} change${count === 1 ? '' : 's'}` : undefined,
        },
      };
    }

    if (parsed.type === 'error') {
      return {
        activity: {
          label: 'Agent error',
          detail: typeof parsed.message === 'string' ? parsed.message.replace(/\s+/g, ' ').slice(0, 180) : undefined,
        },
      };
    }

    return undefined;
  } catch {
    return { text: line, kind: 'log' };
  }
}

function redactWorkspaceFiles(files: Record<string, string>): Record<string, string> {
  const secrets = internalSecretValues();
  const result: Record<string, string> = {};

  for (const [filePath, content] of Object.entries(files)) {
    result[filePath] = redactSecret(content, secrets);
  }

  return result;
}

const agentRunCancellers = new Map<LocalAgentId, () => void>();

async function runLocalAgent(
  agent: LocalAgentId,
  prompt: string,
  options: AgentRunOptions = {},
): Promise<LocalAgentRunResult> {
  const definition = LOCAL_AGENT_DEFINITIONS[agent];
  const useApexTools = agent === 'codex' && options.useApexTools === true;
  let cwd = agentWorkspace(agent);
  let scratchDirectory: string | undefined;
  let mcpServer: ApexProjectMcpServer | undefined;
  let before: Record<string, string> = {};

  if (useApexTools) {
    /*
     * Apex tools already edit the visible WebContainer project. Codex gets a
     * disposable cwd only for its own prompt/patch plumbing; nothing written
     * here is copied back into Apex.
     */
    scratchDirectory = mkdtempSync(path.join(tmpdir(), 'apex-codex-apex-'));
    cwd = scratchDirectory;

    try {
      mcpServer = await startApexProjectMcpServer();
    } catch (error) {
      rmSync(scratchDirectory, { recursive: true, force: true });

      return {
        ok: false,
        agent,
        output: '',
        error: error instanceof Error ? error.message : String(error),
        files: {},
        deleted: [],
        durationMs: 0,
      };
    }
  } else {
    if (agent === 'gemini-cli') {
      // Gemini reads its built-in tool allowlist from this ignored workspace file.
      // It is not project content and must never be copied back for review.
      const geminiDirectory = path.join(cwd, '.gemini');
      mkdirSync(geminiDirectory, { recursive: true });
      writeFileSync(path.join(geminiDirectory, 'settings.json'), GEMINI_CLI_AGENT_SETTINGS, 'utf8');
    }

    before = agentWorkspaceFiles(cwd);
  }

  const invocation = useApexTools
    ? buildLocalAgentInvocation(agent, cwd, prompt, undefined, {
        useApexTools: true,
        apexMcpUrl: mcpServer?.url,
      })
    : buildLocalAgentInvocation(
        agent,
        cwd,
        prompt,
        agent === 'codex' ? redactWorkspaceFiles(before) : undefined,
      );
  const { args } = invocation;

  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = '';
    let stderr = '';
    let pendingLine = '';
    let lastActivity = '';
    let settled = false;
    let timedOut = false;
    let cancelled = false;
    let timer: NodeJS.Timeout | undefined;

    const child = spawn(definition.command, args, {
      cwd,
      env: agentEnvironment(),
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    agentRunProcesses.set(agent, child);
    agentRunCancellers.set(agent, () => {
      cancelled = true;
      child.kill();
    });

    const consumeLine = (line: string) => {
      const parsed = agent === 'codex' ? parseCodexEventLine(line) : { text: line };

      if (parsed?.text) {
        // Codex emits several agent messages per turn; only the last is the answer.
        stdout = parsed.kind === 'message' ? parsed.text : `${stdout}${parsed.text}`;

        options.onEvent?.({ type: 'output', text: stripAnsi(parsed.text) });
      }

      if (parsed?.activity) {
        const key = `${parsed.activity.label}:${parsed.activity.detail ?? ''}`;

        if (key !== lastActivity) {
          lastActivity = key;
          options.onEvent?.({ type: 'activity', ...parsed.activity });
        }
      }
    };

    const consumeChunk = (chunk: Buffer, stream: 'stdout' | 'stderr') => {
      const raw = chunk.toString();

      if (stream === 'stderr') {
        stderr += raw.slice(0, LOCAL_AGENT_OUTPUT_LIMIT * 2);
        return;
      }

      pendingLine += raw;
      let newline = pendingLine.indexOf('\n');

      while (newline >= 0) {
        const line = pendingLine.slice(0, newline);
        pendingLine = pendingLine.slice(newline + 1);
        consumeLine(line);
        newline = pendingLine.indexOf('\n');
      }

      if (pendingLine.length > LOCAL_AGENT_OUTPUT_LIMIT * 2) {
        consumeLine(pendingLine);
        pendingLine = '';
      }
    };

    const finish = (result: Omit<LocalAgentRunResult, 'agent' | 'durationMs'>) => {
      if (settled) return;
      settled = true;

      if (timer) clearTimeout(timer);

      agentRunProcesses.delete(agent);
      agentRunCancellers.delete(agent);

      if (pendingLine.trim()) {
        consumeLine(pendingLine);
      }

      const changes = useApexTools ? { files: {}, deleted: [] } : collectAgentWorkspaceChanges(agent, before);
      const output = stdout || result.output;

      if (mcpServer) {
        void mcpServer.close().catch(() => undefined);
      }

      if (scratchDirectory) {
        rmSync(scratchDirectory, { recursive: true, force: true });
      }

      resolve({
        ...result,
        agent,
        output: redactSecret(stripAnsi(output), internalSecretValues()).slice(0, LOCAL_AGENT_OUTPUT_LIMIT),
        error: result.error
          ? redactSecret(stripAnsi(result.error), internalSecretValues()).slice(0, LOCAL_AGENT_OUTPUT_LIMIT)
          : undefined,
        files: redactWorkspaceFiles(changes.files),
        deleted: changes.deleted,
        durationMs: Date.now() - started,
      });
    };

    child.stdout?.on('data', (chunk: Buffer) => consumeChunk(chunk, 'stdout'));
    child.stderr?.on('data', (chunk: Buffer) => consumeChunk(chunk, 'stderr'));
    child.on('error', () => finish({ ok: false, output: '', error: `${definition.command} could not be started.` }));
    child.on('close', (code) => {
      if (cancelled) {
        finish({ ok: false, output: stdout, error: 'Run stopped by you.' });
      } else if (timedOut) {
        finish({
          ok: false,
          output: stdout,
          error: `${definition.command} kept working for ${LOCAL_AGENT_TIMEOUT_MS / 60_000} minutes. Use a smaller task, then run it again. ${
            useApexTools ? 'Apex tool changes remain in the workbench for review.' : 'Any file changes are still shown for review.'
          }`,
        });
      } else {
        finish({
          ok: code === 0,
          output: stdout,
          error: code === 0 ? undefined : stderr || `${definition.command} exited with code ${code ?? 'unknown'}.`,
        });
      }
    });

    timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, LOCAL_AGENT_TIMEOUT_MS);
    timer.unref?.();

    child.stdin?.end(invocation.stdin);
  });
}

async function agentRunGate(agent: LocalAgentId): Promise<{ status: number; error: string } | null> {
  const status = (await localAgentStatuses()).find((item) => item.id === agent);

  if (!status?.available) {
    return { status: 400, error: status?.detail ?? `${LOCAL_AGENT_DEFINITIONS[agent].command} is not available.` };
  }

  if (status.authenticated === false) {
    return { status: 401, error: 'Connect this agent to your own account before running a task.' };
  }

  return null;
}

function agentEventStream(agent: LocalAgentId, prompt: string, useApexTools: boolean): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const send = (event: LocalAgentRunEvent) => {
        if (closed) return;

        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };

      send({
        type: 'status',
        phase: 'running',
        message: useApexTools
          ? `${LOCAL_AGENT_DEFINITIONS[agent].shortLabel} is working in your Apex project with Apex tools and terminal…`
          : `${LOCAL_AGENT_DEFINITIONS[agent].shortLabel} is working in your Apex project…`,
      });

      void runLocalAgent(agent, prompt, { onEvent: send, useApexTools })
        .then((result) => {
          send({ type: 'result', result });
          closed = true;
          controller.close();
        })
        .catch((error: unknown) => {
          send({ type: 'error', error: error instanceof Error ? error.message : String(error) });
          closed = true;
          controller.close();
        });
    },
    cancel() {
      agentRunCancellers.get(agent)?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}

async function handleAgentRoute(request: Request, pathname: string, method: string): Promise<Response> {
  if (pathname === '/agents' && method === 'GET') {
    return jsonResponse({ agents: await localAgentStatuses() }, 200, CORS_HEADERS);
  }

  if (pathname === '/agents/login' && method === 'POST') {
    const body = await readBoundedJson(request, 32_768);
    const validation = validateAgentLoginInput(body);

    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, validation.status, CORS_HEADERS);
    }

    return jsonResponse(await runAgentLogin(validation.agent), 200, CORS_HEADERS);
  }

  if (pathname === '/agents/workspace' && method === 'POST') {
    const body = await readBoundedJson(request, AGENT_WORKSPACE_BODY_LIMIT);
    const validation = validateAgentWorkspaceInput(body);

    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, validation.status, CORS_HEADERS);
    }

    const agent = isLocalAgentId(body.agent) ? body.agent : 'codex';

    return jsonResponse(prepareAgentWorkspace(agent, validation.files), 200, CORS_HEADERS);
  }

  if (pathname === '/agents/cancel' && method === 'POST') {
    const body = await readBoundedJson(request, 32_768);
    const agent = isLocalAgentId(body.agent) ? body.agent : undefined;

    if (!agent) {
      return jsonResponse({ error: 'Choose an agent to stop.' }, 400, CORS_HEADERS);
    }

    const cancel = agentRunCancellers.get(agent);

    if (!cancel) {
      return jsonResponse({ error: 'That agent is not running.' }, 409, CORS_HEADERS);
    }

    cancel();
    return jsonResponse({ ok: true }, 200, CORS_HEADERS);
  }

  if ((pathname === '/agents/run' || pathname === '/agents/run-stream') && method === 'POST') {
    const body = await readBoundedJson(request, 32_768);
    const validation = validateAgentRunInput(body);

    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, validation.status, CORS_HEADERS);
    }

    const { agent, prompt, useApexTools } = validation;
    const gate = await agentRunGate(agent);

    if (gate) {
      return jsonResponse({ error: gate.error }, gate.status, CORS_HEADERS);
    }

    if (pathname === '/agents/run-stream') {
      return agentEventStream(agent, prompt, useApexTools);
    }

    return jsonResponse(await runLocalAgent(agent, prompt, { useApexTools }), 200, CORS_HEADERS);
  }

  return jsonResponse({ error: 'Unknown Apex agent route.' }, 404, CORS_HEADERS);
}

const LOCAL_DATABASE_VIEWER_PATH = '/_apex/db';
const LOCAL_DATABASE_PORT = 5544;
const LOCAL_DATABASE_ROUTES = new Set(['/health', '/tables', '/schema', '/rows', '/query', '/dump']);

/**
 * Server-side bridge for the generated PGlite sidecar. The renderer cannot be
 * trusted to reach a WebContainer preview directly (credentialless isolation
 * and private-network rules can block it), so Apex main performs the fetch.
 * Only the real, ready database port and app-owned API paths are accepted.
 */
async function handleLocalDatabaseProxy(request: Request, url: URL, method: string): Promise<Response> {
  if (method !== 'GET' && method !== 'POST') {
    return jsonResponse({ error: 'Apex database API supports GET and POST only.' }, 405, CORS_HEADERS);
  }

  const base = url.searchParams.get('base');
  const route = url.searchParams.get('path');

  if (!base || !route || !LOCAL_DATABASE_ROUTES.has(route)) {
    return jsonResponse({ error: 'Invalid Apex database API request.' }, 400, CORS_HEADERS);
  }

  let targetBase: URL;

  try {
    targetBase = new URL(base);
  } catch {
    return jsonResponse({ error: 'Invalid Apex database preview URL.' }, 400, CORS_HEADERS);
  }

  const host = targetBase.hostname.toLowerCase();
  const isWebContainerPreview = host.endsWith('.local-credentialless.webcontainer-api.io');
  const isLocalPreview = host === 'localhost' || host === '127.0.0.1';

  if (
    (targetBase.protocol !== 'https:' && targetBase.protocol !== 'http:') ||
    (!isWebContainerPreview && !isLocalPreview) ||
    (isLocalPreview && targetBase.port !== String(LOCAL_DATABASE_PORT))
  ) {
    return jsonResponse({ error: 'Apex only proxies the ready local database preview.' }, 400, CORS_HEADERS);
  }

  const upstreamUrl = new URL(`${LOCAL_DATABASE_VIEWER_PATH}/api${route}`, targetBase);
  const init: RequestInit & { signal: AbortSignal } = {
    method,
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(8000),
  };

  if (method === 'POST') {
    const body = await request.text();

    if (body.length > 20000) {
      return jsonResponse({ error: 'Apex database request is too large.' }, 413, CORS_HEADERS);
    }

    init.body = body;
  }

  let upstream: Response;

  try {
    upstream = await fetch(upstreamUrl, init);
  } catch {
    return jsonResponse({ error: 'Could not reach the local database preview.' }, 502, CORS_HEADERS);
  }

  const payload = await upstream.json().catch(() => ({ error: 'Local database returned an invalid response.' }));

  return jsonResponse(payload, upstream.ok ? 200 : upstream.status, CORS_HEADERS);
}

/**
 * Returns a Response when the request belongs to the local Apex API, otherwise
 * null so Electron's normal asset/server-build handling remains untouched.
 */
export async function handleApexApi(request: Request): Promise<Response | null> {
  const url = new URL(request.url);

  if (url.pathname !== API_PREFIX && !url.pathname.startsWith(`${API_PREFIX}/`)) {
    return null;
  }

  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== '5173') {
    return null;
  }

  const origin = request.headers.get('origin');

  if (!isAllowedApexOrigin(origin, process.env.APEX_DESKTOP_ORIGIN)) {
    return jsonResponse({ error: 'Origin is not allowed.' }, 403, { Vary: 'Origin' });
  }

  const response = await dispatchApexApi(request, url);
  return withApexCors(response, origin ?? 'http://localhost:5173');
}

async function dispatchApexApi(request: Request, url: URL): Promise<Response> {
  const pathname = url.pathname.slice(API_PREFIX.length) || '/';
  const method = request.method.toUpperCase();

  try {
    if (pathname === '/health' && method === 'GET') {
      return jsonResponse({
        ok: true,
        service: 'apex-by-spyro-companies',
        phase: 'foundation',
        encryptedCredentialStorage: encryptionAvailable(),
      });
    }

    if (pathname === '/expo/device' && method === 'POST') {
      const body = await readJson(request);

      if (!body.files || typeof body.files !== 'object' || Array.isArray(body.files)) {
        return jsonResponse({ error: 'Apex needs the project files to start Expo.' }, 400);
      }

      return jsonResponse(await startExpoDevice(body.files as Record<string, unknown>));
    }

    if (pathname === '/expo/device/status' && method === 'GET') {
      return jsonResponse(expoDevicePublicStatus(expoDeviceSession));
    }

    if (pathname === '/local-db') {
      return handleLocalDatabaseProxy(request, url, method);
    }

    if (pathname === '/database' || pathname.startsWith('/database/')) {
      return handleDatabaseRoute(request, pathname, method);
    }

    if (pathname === '/git' || pathname.startsWith('/git/')) {
      return handleGitRoute(request, pathname, method);
    }

    if (pathname === '/providers' || pathname.startsWith('/providers/')) {
      return handleProvidersRoute(request, pathname, url, method);
    }

    if (pathname === '/agents' || pathname.startsWith('/agents/')) {
      return handleAgentRoute(request, pathname, method);
    }

    if (pathname === '/models') {
      return handleModelsRoute(pathname, method);
    }

    if (pathname.startsWith('/nvidia/v1/')) {
      return handleNvidiaRoute(request, pathname, method);
    }

    return jsonResponse({ error: 'Unknown Apex API route.' }, 404);
  } catch (error) {
    return jsonResponse({ error: redactSecret(error instanceof Error ? error.message : String(error), []) }, 500);
  }
}
