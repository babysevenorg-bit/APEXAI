/**
 * Shared, dependency-free helpers for Apex Spider.
 *
 * Spider is intentionally scope-bound to the active Apex project and its own
 * local preview. These helpers are used by both the client scanner and the
 * local preview probe route, so they must stay browser-safe.
 */

export type SpiderSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type SpiderCategory = 'auth' | 'database' | 'secrets' | 'headers' | 'configuration' | 'input';

export type SpiderFinding = {
  id: string;
  title: string;
  severity: SpiderSeverity;
  category: SpiderCategory;
  location: string;
  line?: number;
  evidence: string;
  recommendation: string;
};

export type SpiderScanFocus = 'all' | 'auth' | 'database' | 'secrets' | 'headers';

type SecretRule = { slug: string; pattern: RegExp };

const SECRET_RULES: SecretRule[] = [
  { slug: 'nvidia-key', pattern: /nvapi-[A-Za-z0-9_-]{12,}/gi },
  { slug: 'openai-key', pattern: /\bsk-[A-Za-z0-9_-]{16,}/gi },
  { slug: 'github-token', pattern: /\bgh[pousr]_[A-Za-z0-9_]{16,}/gi },
  { slug: 'aws-access-key', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
  {
    slug: 'private-key',
    pattern: /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z ]+ )?PRIVATE KEY-----/g,
  },
];

const SECRET_ASSIGNMENT =
  /\b(api[_-]?key|secret|token|password|passwd|database_url|db_url)\b\s*[:=]\s*(["'`])([^"'`\n]{6,})\2/gi;

/** Replace secret-looking values before anything can reach UI, reports, or logs. */
export function redactSecrets(value: string): string {
  let redacted = value;

  for (const rule of SECRET_RULES) {
    redacted = redacted.replace(rule.pattern, `[redacted:${rule.slug}]`);
  }

  redacted = redacted.replace(SECRET_ASSIGNMENT, (_match, key: string) => `${key}=[redacted]`);

  return redacted;
}

export function containsSecret(value: string): boolean {
  return redactSecrets(value) !== value;
}

export function redactedEvidence(value: string, maxLength = 240): string {
  const singleLine = redactSecrets(value).replace(/\s+/gu, ' ').trim();
  return singleLine.length > maxLength ? `${singleLine.slice(0, maxLength)}…` : singleLine;
}

const WEBCONTAINER_PREVIEW_HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local-credentialless\.webcontainer-api\.io$/i;

function isAllowedSpiderHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/gu, '');

  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    WEBCONTAINER_PREVIEW_HOST.test(normalized)
  );
}

export function isAllowedSpiderTarget(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username &&
      !url.password &&
      isAllowedSpiderHost(url.hostname)
    );
  } catch {
    return false;
  }
}

/** Resolve a same-origin probe path without allowing redirects out of scope. */
export function resolveSpiderProbeUrl(baseUrl: string, path: string): URL | undefined {
  if (!isAllowedSpiderTarget(baseUrl) || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    return undefined;
  }

  try {
    const base = new URL(baseUrl);
    const resolved = new URL(path, base);

    if (resolved.origin !== base.origin || !isAllowedSpiderTarget(resolved.toString())) {
      return undefined;
    }

    return resolved;
  } catch {
    return undefined;
  }
}

export const SPIDER_REPORT_PATH = 'SPIDER_REPORT.md';

export function severityRank(severity: SpiderSeverity): number {
  return { critical: 0, high: 1, medium: 2, low: 3, info: 4 }[severity];
}
