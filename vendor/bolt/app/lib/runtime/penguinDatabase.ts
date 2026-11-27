/*
 * Penguin DB setup contract.
 *
 * Penguin is Apex's local-first database product built on the deterministic
 * PGlite kit. This module owns the user-facing setup fields and keeps the
 * generated config secret-free: names, modes, locations, permissions and
 * bucket metadata only. Cloud/serverless hosting stays explicitly deferred.
 */

import type { ProjectFileMap } from './localDatabaseKit';
import { WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

export const PENGUIN_CONFIG_PATH = 'penguin.config.json';
export const PENGUIN_SERVERLESS_PATH = 'server/penguin-serverless.mjs';

export type PenguinMode = 'server' | 'serverless';
export type PenguinLocation = 'local-project';

export interface PenguinPermissions {
  rowOwnership: boolean;
  privateBucketsByDefault: boolean;
  allowAnonymousRead: boolean;
}

export interface PenguinBucketConfig {
  name: string;
  private: boolean;
}

export interface PenguinDatabaseConfig {
  version: 1;
  name: string;
  mode: PenguinMode;
  location: PenguinLocation;
  permissions: PenguinPermissions;
  buckets: PenguinBucketConfig[];
}

export type PenguinSetup = Omit<PenguinDatabaseConfig, 'version'>;
export type PenguinConfigPatch = Partial<Omit<PenguinSetup, 'permissions'>> & {
  permissions?: Partial<PenguinPermissions>;
};

export const DEFAULT_PENGUIN_CONFIG: PenguinDatabaseConfig = {
  version: 1,
  name: 'Penguin DB',
  mode: 'server',
  location: 'local-project',
  permissions: {
    rowOwnership: true,
    privateBucketsByDefault: true,
    allowAnonymousRead: false,
  },
  buckets: [{ name: 'uploads', private: true }],
};

export const PENGUIN_MODE_DETAILS: Record<PenguinMode, { label: string; detail: string }> = {
  server: {
    label: 'Local server',
    detail: 'Apex runs a real PGlite sidecar on port 5544 and opens it in a native Apex tab.',
  },
  serverless: {
    label: 'Serverless-ready',
    detail:
      'Apex writes a deployable handler, but hosting is Connectable until you configure a provider. Local preview still uses the sidecar.',
  },
};

const SAFE_NAME = /^[A-Za-z][A-Za-z0-9 _-]{1,47}$/;
const SAFE_BUCKET = /^[a-z][a-z0-9-]{1,47}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') {
    return fallback;
  }

  const trimmed = value.trim();

  return SAFE_NAME.test(trimmed) ? trimmed : fallback;
}

function sanitizeBucket(value: unknown): PenguinBucketConfig | undefined {
  if (!isRecord(value) || typeof value.name !== 'string' || !SAFE_BUCKET.test(value.name.trim())) {
    return undefined;
  }

  return { name: value.name.trim(), private: value.private !== false };
}

/** Parse a config without ever surfacing or trusting unknown fields. */
export function parsePenguinConfig(content: string | undefined): PenguinDatabaseConfig {
  if (!content) {
    return structuredClone(DEFAULT_PENGUIN_CONFIG);
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(content);
  } catch {
    return structuredClone(DEFAULT_PENGUIN_CONFIG);
  }

  if (!isRecord(parsed)) {
    return structuredClone(DEFAULT_PENGUIN_CONFIG);
  }

  const permissions = isRecord(parsed.permissions) ? parsed.permissions : {};

  const buckets = Array.isArray(parsed.buckets)
    ? parsed.buckets.map(sanitizeBucket).filter((bucket): bucket is PenguinBucketConfig => !!bucket)
    : [];

  return {
    version: 1,
    name: sanitizeName(parsed.name, DEFAULT_PENGUIN_CONFIG.name),
    mode: parsed.mode === 'serverless' ? 'serverless' : 'server',
    location: 'local-project',
    permissions: {
      rowOwnership: permissions.rowOwnership !== false,
      privateBucketsByDefault: permissions.privateBucketsByDefault !== false,
      allowAnonymousRead: permissions.allowAnonymousRead === true,
    },
    buckets: buckets.length ? buckets : structuredClone(DEFAULT_PENGUIN_CONFIG.buckets),
  };
}

/** Validate and normalize a user-entered setup object. Returns undefined when invalid. */
export function parsePenguinSetup(value: unknown): PenguinSetup | undefined {
  if (!isRecord(value) || !isRecord(value.permissions) || !Array.isArray(value.buckets)) {
    return undefined;
  }

  if (typeof value.name !== 'string' || !SAFE_NAME.test(value.name.trim())) {
    return undefined;
  }

  if (value.mode !== 'server' && value.mode !== 'serverless') {
    return undefined;
  }

  if (value.location !== 'local-project') {
    return undefined;
  }

  const buckets = value.buckets.map(sanitizeBucket).filter((bucket): bucket is PenguinBucketConfig => !!bucket);
  const unique = new Map(buckets.map((bucket) => [bucket.name, bucket]));

  if (unique.size === 0 || unique.size > 10) {
    return undefined;
  }

  return {
    name: value.name.trim(),
    mode: value.mode,
    location: 'local-project',
    permissions: {
      rowOwnership: value.permissions.rowOwnership !== false,
      privateBucketsByDefault: value.permissions.privateBucketsByDefault !== false,
      allowAnonymousRead: value.permissions.allowAnonymousRead === true,
    },
    buckets: [...unique.values()],
  };
}

export function mergePenguinConfig(current: PenguinDatabaseConfig, patch: PenguinConfigPatch): PenguinDatabaseConfig {
  const merged = {
    ...current,
    ...patch,
    permissions: { ...current.permissions, ...(patch.permissions || {}) },
    buckets: patch.buckets ? patch.buckets : current.buckets,
  };

  return parsePenguinConfig(JSON.stringify({ ...merged, version: 1 }));
}

export function formatPenguinConfig(config: PenguinDatabaseConfig): string {
  return `${JSON.stringify(parsePenguinConfig(JSON.stringify(config)), null, 2)}\n`;
}

export function readPenguinConfig(files: ProjectFileMap, root = WORK_DIR): PenguinDatabaseConfig {
  const entry = files[path.join(root, PENGUIN_CONFIG_PATH)];

  return parsePenguinConfig(entry?.type === 'file' && !entry.isBinary ? entry.content : undefined);
}

export function hasPenguinConfig(files: ProjectFileMap, root = WORK_DIR): boolean {
  return files[path.join(root, PENGUIN_CONFIG_PATH)]?.type === 'file';
}
