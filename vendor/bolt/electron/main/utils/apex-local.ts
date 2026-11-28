/*
 * Apex local patch: serve the Apex provider, model, and key APIs directly from
 * Electron main. The packaged desktop app therefore behaves as one application:
 * no Next.js child process, no localhost:3001 dashboard, and no raw key in the
 * renderer. BYO keys are encrypted with AES-256-GCM before touching disk.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import { networkInterfaces, tmpdir } from 'node:os';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import * as git from 'isomorphic-git';
import gitHttp from 'isomorphic-git/http/node';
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
  DEFAULT_APEX_MODEL,
  DEFAULT_NVIDIA_BASE_URL,
  KNOWN_NVIDIA_CHAT_MODELS,
  PROVIDER_DEFINITIONS,
  PROVIDER_IDS,
  inferProfile,
  isProviderId,
  maskApiKey,
  rankAutoCandidates,
  redactSecret,
  resolveChatCompletionModel,
  type ModelProfileView,
  type ProviderId,
  type RawModel,
} from './apex-local-contract';
import { store } from './store';

type CredentialSource = 'user' | 'apex';

interface StoredCredential {
  apiKey: string;
  baseUrl: string;
  roleModelIds?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

interface ResolvedCredential {
  provider: ProviderId;
  apiKey: string;
  baseUrl: string;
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

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'Content-Type, Authorization',
};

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

    return parsed && typeof parsed.apiKey === 'string' ? parsed : null;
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

function saveCredential(provider: ProviderId, apiKey: string, baseUrl: string): StoredCredential {
  const now = new Date().toISOString();
  const previous = storedCredential(provider);

  const record: StoredCredential = {
    apiKey,
    baseUrl,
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
    source: 'apex',
    maskedApiKey: maskApiKey(apiKey),
  };
}

function resolveCredential(provider: ProviderId): ResolvedCredential | null {
  const stored = storedCredential(provider);

  if (stored) {
    return {
      provider,
      apiKey: stored.apiKey,
      baseUrl: stored.baseUrl || PROVIDER_DEFINITIONS[provider].defaultBaseUrl,
      source: 'user',
      maskedApiKey: maskApiKey(stored.apiKey),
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
        baseUrl: credential?.baseUrl ?? definition.defaultBaseUrl,
        updatedAt: stored?.updatedAt,
        docsUrl: definition.docsUrl,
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

function authHeaders(credential: ResolvedCredential): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${credential.apiKey}`,
  };

  if (credential.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://apex.spyrocompanies.com';
    headers['X-Title'] = 'Apex by Spyro Companies';
  }

  return headers;
}

async function fetchRawModels(credential: ResolvedCredential): Promise<RawModel[]> {
  const baseUrl = credential.baseUrl.replace(/\/+$/, '');

  const response = await fetch(`${baseUrl}/models`, {
    headers: authHeaders(credential),
    signal: AbortSignal.timeout(30_000),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
  }

  const payload = (await response.json()) as { data?: RawModel[] };

  return Array.isArray(payload.data) ? payload.data : [];
}

async function chatOnce(credential: ResolvedCredential, model: string, timeoutMs = 45_000): Promise<string> {
  const baseUrl = credential.baseUrl.replace(/\/+$/, '');

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeaders(credential) },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: PROBE_MESSAGE }],
      temperature: 0,
      max_tokens: 16,
      stream: false,
    }),
    signal: AbortSignal.timeout(timeoutMs),
    cache: 'no-store',
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`HTTP ${response.status}: ${redactSecret(detail, [credential.apiKey])}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };

  return payload.choices?.[0]?.message?.content?.trim() ?? '';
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
    source: runtime.source,
    maskedApiKey: maskApiKey(runtime.apiKey),
  };
}

async function proxyChatCompletion(request: Request, body: Record<string, unknown>): Promise<Response> {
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

  const payload = JSON.stringify({ ...body, stream: body.stream === true });
  const baseUrl = credential.baseUrl.replace(/\/+$/, '');

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const upstream = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(credential) },
        body: payload,
        signal: AbortSignal.timeout(180_000),
        cache: 'no-store',
      });

      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => '');
        const redacted = redactSecret(detail, [credential.apiKey]);

        if ([502, 503, 504].includes(upstream.status) && attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 600));
          continue;
        }

        return jsonResponse(
          {
            error: `${PROVIDER_DEFINITIONS[credential.provider].shortLabel} request failed (${upstream.status}).`,
            detail: redacted,
          },
          upstream.status,
          CORS_HEADERS,
        );
      }

      return new Response(upstream.body, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'content-type': upstream.headers.get('content-type') ?? 'application/json',
          'cache-control': 'no-cache, no-transform',
          'x-apex-model': String(body.model ?? ''),
        },
      });
    } catch (error) {
      const redacted = redactSecret(error instanceof Error ? error.message : String(error), [credential.apiKey]);

      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 600));
        continue;
      }

      return jsonResponse({ error: redacted }, 502, CORS_HEADERS);
    }
  }

  return jsonResponse({ error: 'Apex chat request failed after 3 attempts.' }, 502, CORS_HEADERS);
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

    if (!isProviderId(body.provider)) {
      return jsonResponse({ error: 'Choose NVIDIA or OpenRouter.' }, 400);
    }

    const provider = body.provider;
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

    if (!apiKey) {
      return jsonResponse({ error: `${PROVIDER_DEFINITIONS[provider].shortLabel} API key is required.` }, 400);
    }

    const rawBaseUrl =
      typeof body.baseUrl === 'string' && body.baseUrl.trim()
        ? body.baseUrl.trim()
        : PROVIDER_DEFINITIONS[provider].defaultBaseUrl;

    const baseUrl = rawBaseUrl.replace(/\/+$/, '');

    if (!/^https?:\/\//i.test(baseUrl)) {
      return jsonResponse({ error: 'Base URL must start with http:// or https://.' }, 400);
    }

    const candidate: ResolvedCredential = {
      provider,
      apiKey,
      baseUrl,
      source: 'user',
      maskedApiKey: maskApiKey(apiKey),
    };

    try {
      const models = await fetchRawModels(candidate);

      if (!models.length) {
        return jsonResponse(
          { error: `${PROVIDER_DEFINITIONS[provider].shortLabel} returned no models. Check the key and endpoint.` },
          401,
        );
      }

      saveCredential(provider, apiKey, baseUrl);

      return jsonResponse({ ...providerPayload(), modelCount: models.length });
    } catch (error) {
      return jsonResponse(
        {
          error: `Could not verify that key: ${redactSecret(error instanceof Error ? error.message : String(error), [apiKey])}`,
        },
        401,
      );
    }
  }

  if (pathname === '/providers' && method === 'DELETE') {
    const body = await readJson(request);

    if (!isProviderId(body.provider)) {
      return jsonResponse({ error: 'Choose NVIDIA or OpenRouter to remove.' }, 400);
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
      return jsonResponse({ error: 'Use provider=nvidia or provider=openrouter.' }, 400);
    }

    const credential = resolveCredential(providerParam);

    if (!credential) {
      return jsonResponse({ error: `Add a ${providerParam === 'nvidia' ? 'NVIDIA' : 'OpenRouter'} key first.` }, 401);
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
      return jsonResponse({ error: 'Choose NVIDIA or OpenRouter.' }, 400);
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
      return jsonResponse({ error: 'Choose NVIDIA or OpenRouter.' }, 400);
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
      return jsonResponse({ error: 'Choose NVIDIA or OpenRouter.' }, 400);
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
      credentialSource: body.credentialSource === 'apex' && body.provider === 'nvidia' ? 'apex' : undefined,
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
