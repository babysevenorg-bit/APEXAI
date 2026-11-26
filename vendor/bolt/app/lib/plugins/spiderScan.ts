import {
  redactedEvidence,
  severityRank,
  SPIDER_REPORT_PATH,
  type SpiderCategory,
  type SpiderFinding,
  type SpiderScanFocus,
  type SpiderSeverity,
} from '~/lib/common/spider';
import type { FileMap } from '~/lib/stores/files';
import { workbenchStore } from '~/lib/stores/workbench';
import { WORK_DIR } from '~/utils/constants';

export const SPIDER_STAGES = [
  { id: 'routes', label: 'Mapping pages and routes' },
  { id: 'auth', label: 'Checking auth boundaries' },
  { id: 'database', label: 'Inspecting database access' },
  { id: 'secrets', label: 'Scanning secrets and configuration' },
  { id: 'preview', label: 'Probing the local preview' },
  { id: 'report', label: 'Writing SPIDER_REPORT.md' },
] as const;

export type SpiderStageId = (typeof SPIDER_STAGES)[number]['id'];
export type SpiderStageStatus = 'pending' | 'active' | 'done' | 'skipped';

export type SpiderStage = {
  id: SpiderStageId;
  label: string;
  status: SpiderStageStatus;
  detail?: string;
};

export type SpiderReport = {
  generatedAt: string;
  target: string;
  scope: string;
  focus: SpiderScanFocus;
  summary: {
    scannedFiles: number;
    probeRequests: number;
    findings: number;
    bySeverity: Record<SpiderSeverity, number>;
  };
  findings: SpiderFinding[];
  markdown: string;
  reportPath: string;
};

type RunOptions = {
  focus?: SpiderScanFocus;
  maxFiles?: number;
  includePreviewChecks?: boolean;
  onStage?: (stage: SpiderStage) => void;
};

type SourceFile = { path: string; content: string };

type ProbeResponse = {
  ok?: boolean;
  error?: string;
  status?: number;
  contentType?: string;
  headers?: Record<string, string>;
  cookies?: Array<{ name: string; flags: string[] }>;
  body?: string;
  reflection?: { found?: boolean; snippet?: string | null };
};

const WORK_DIR_PREFIX = `${WORK_DIR.replace(/\/+$/u, '')}/`;
const WORK_DIR_PREFIX_NO_ROOT = WORK_DIR_PREFIX.replace(/^\/+/u, '');

const SKIPPED_PATH =
  /(^|\/)(node_modules|dist|build|\.git|\.expo|coverage)(\/|$)|\.(png|jpe?g|gif|webp|svg|ico|woff2?|ttf|map|zip|pdf|lock)$/i;

function relativeProjectPath(filePath: string): string | undefined {
  const normalized = filePath.replace(/\\/gu, '/');

  let relativePath: string;

  if (normalized.startsWith(WORK_DIR_PREFIX)) {
    relativePath = normalized.slice(WORK_DIR_PREFIX.length);
  } else if (normalized.startsWith(WORK_DIR_PREFIX_NO_ROOT)) {
    relativePath = normalized.slice(WORK_DIR_PREFIX_NO_ROOT.length);
  } else if (normalized.startsWith('/')) {
    return undefined;
  } else {
    relativePath = normalized.replace(/^\.\//u, '');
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

export function projectSourceFiles(fileMap: FileMap, maxFiles = 400): SourceFile[] {
  const files: SourceFile[] = [];

  for (const [filePath, entry] of Object.entries(fileMap)) {
    if (files.length >= maxFiles || entry?.type !== 'file' || entry.isBinary) {
      continue;
    }

    const path = relativeProjectPath(filePath);

    if (!path || SKIPPED_PATH.test(path)) {
      continue;
    }

    files.push({ path, content: entry.content });
  }

  return files.sort((left, right) => left.path.localeCompare(right.path));
}

function findingId(category: SpiderCategory, path: string, line: number | undefined, rule: string): string {
  const clean = `${category}-${path}-${line ?? 0}-${rule}`
    .replace(/[^a-zA-Z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '')
    .toLowerCase();

  return `spider-${clean.slice(0, 96)}`;
}

function collectRoutes(files: SourceFile[]): string[] {
  const routes = new Set<string>(['/']);

  for (const file of files.slice(0, 250)) {
    for (const match of file.content.matchAll(/['"`](\/(?:api\/)?[a-zA-Z0-9_$[\]().?=&/+-]{1,80})['"`]/gu)) {
      const route = match[1];

      if (!route.startsWith('//') && !/\.(?:js|css|png|jpe?g|svg|ico|map|json)$/i.test(route) && route.length > 1) {
        routes.add(route.split(/[?=]/u)[0] || route);
      }
    }
  }

  return [...routes]
    .sort((left, right) => (left === '/' ? -1 : right === '/' ? 1 : left.localeCompare(right)))
    .slice(0, 10);
}

function focusAllows(focus: SpiderScanFocus, category: SpiderCategory): boolean {
  if (focus === 'all') {
    return true;
  }

  if (focus === 'headers') {
    return category === 'headers' || category === 'input';
  }

  return category === focus;
}

export function analyzeSourceFiles(files: SourceFile[], focus: SpiderScanFocus = 'all'): SpiderFinding[] {
  const findings: SpiderFinding[] = [];

  function add(
    category: SpiderCategory,
    severity: SpiderSeverity,
    rule: string,
    title: string,
    file: SourceFile,
    line: number,
    evidence: string,
    recommendation: string,
  ) {
    if (!focusAllows(focus, category)) {
      return;
    }

    findings.push({
      id: findingId(category, file.path, line, rule),
      category,
      severity,
      title,
      location: file.path,
      line,
      evidence: redactedEvidence(evidence),
      recommendation,
    });
  }

  for (const file of files) {
    const lines = file.content.split(/\r?\n/u).slice(0, 500);

    for (const [index, rawLine] of lines.entries()) {
      const line = index + 1;
      const text = rawLine.trim();

      if (!text || text.length > 2000) {
        continue;
      }

      if (
        /nvapi-|sk-[A-Za-z0-9_-]{12,}|gh[pousr]_|AKIA[0-9A-Z]{10,}|BEGIN .*PRIVATE KEY|\b(?:api[_-]?key|secret|token|password|database_url)\b\s*[:=]\s*["'`]/i.test(
          text,
        )
      ) {
        add(
          'secrets',
          'high',
          'hardcoded-secret',
          'Possible hardcoded credential or secret',
          file,
          line,
          text,
          'Move the value to a server-side environment variable, rotate it, and load it only in trusted server code.',
        );
      }

      if (
        /\b(?:auth|authentication|requireAuth|authorization)\b\s*[:=]\s*false\b|\bskipAuth\b|\bauthDisabled\b/i.test(
          text,
        )
      ) {
        add(
          'auth',
          'high',
          'auth-disabled',
          'Authentication appears disabled or skipped',
          file,
          line,
          text,
          'Require authentication on the server for this route and remove client-only bypasses.',
        );
      }

      if (/\brole\s*===\s*['"]admin['"]|\bisAdmin\s*[:=]\s*true\b|\badminOnly\s*[:=]\s*false\b/i.test(text)) {
        add(
          'auth',
          'high',
          'client-admin-check',
          'Privileged access appears to be decided in client code',
          file,
          line,
          text,
          'Enforce role checks in server middleware or database policies before returning privileged data.',
        );
      }

      if (/localStorage\.setItem\(\s*['"`](?:token|auth|jwt|session|access_token)/i.test(text)) {
        add(
          'auth',
          'medium',
          'localstorage-session',
          'Session credential stored in localStorage',
          file,
          line,
          text,
          'Prefer HttpOnly, Secure, SameSite cookies for sessions so scripts cannot read the token.',
        );
      }

      if (
        /\b(?:SELECT|UPDATE|DELETE|INSERT)\b.{0,160}\$\{|\b(?:query|execute|run)\s*\(\s*[`'"][^`'"]*\$\{/i.test(text)
      ) {
        add(
          'database',
          'critical',
          'sql-interpolation',
          'Possible SQL built from interpolated values',
          file,
          line,
          text,
          'Use parameterized queries or an ORM query builder and never interpolate user-controlled values.',
        );
      }

      if (/\b(?:query|execute|run)\s*\([^)]*\b(?:req\.|params\.|body\.|searchParams|formData)\b/i.test(text)) {
        add(
          'database',
          'high',
          'query-user-input',
          'Database call may use request data directly',
          file,
          line,
          text,
          'Validate request input and pass it as bound parameters instead of composing query text.',
        );
      }

      if (/\beval\s*\(|\bnew Function\s*\(/i.test(text)) {
        add(
          'configuration',
          'high',
          'dynamic-code',
          'Dynamic code execution found',
          file,
          line,
          text,
          'Remove eval/new Function and use a declarative parser or safe lookup table.',
        );
      }

      if (/dangerouslySetInnerHTML/i.test(text)) {
        add(
          'configuration',
          'medium',
          'raw-html',
          'Raw HTML injection sink found',
          file,
          line,
          text,
          'Sanitize untrusted HTML with a maintained sanitizer before rendering, or render plain text.',
        );
      }

      if (/Access-Control-Allow-Origin\s*['":=]\s*['"]\*|cors\s*\(\s*\{[^}]*origin\s*:\s*['"]\*/i.test(text)) {
        add(
          'configuration',
          'medium',
          'wildcard-cors',
          'Wildcard CORS origin found',
          file,
          line,
          text,
          'Restrict CORS to the exact origins that need access and avoid credentialed wildcard origins.',
        );
      }
    }
  }

  return findings.sort((left, right) => severityRank(left.severity) - severityRank(right.severity));
}

export function analyzeProbe(
  path: string,
  response: ProbeResponse,
  probeToken: string | undefined,
  focus: SpiderScanFocus,
): SpiderFinding[] {
  const findings: SpiderFinding[] = [];
  const location = `local preview ${path}`;

  function add(
    category: SpiderCategory,
    severity: SpiderSeverity,
    rule: string,
    title: string,
    evidence: string,
    recommendation: string,
  ) {
    if (!focusAllows(focus, category)) {
      return;
    }

    findings.push({
      id: findingId(category, location, undefined, rule),
      category,
      severity,
      title,
      location,
      evidence: redactedEvidence(evidence || 'No evidence captured.'),
      recommendation,
    });
  }

  if (response.error) {
    add(
      'headers',
      'info',
      'probe-error',
      'Local preview probe could not complete',
      response.error,
      'Start the Apex preview and run Spider again.',
    );
    return findings;
  }

  const headers = Object.fromEntries(
    Object.entries(response.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]),
  );

  const contentType = (response.contentType ?? headers['content-type'] ?? '').toLowerCase();
  const isHtml = contentType.includes('html');

  const hasFraming =
    Boolean(headers['content-security-policy']?.includes('frame-ancestors')) || Boolean(headers['x-frame-options']);

  if (!headers['content-security-policy']) {
    add(
      'headers',
      'medium',
      'missing-csp',
      'No Content-Security-Policy header',
      'Header absent',
      'Define a restrictive CSP that disallows inline scripts and unexpected origins.',
    );
  }

  if (!headers['x-content-type-options']?.includes('nosniff')) {
    add(
      'headers',
      'low',
      'missing-nosniff',
      'Missing X-Content-Type-Options: nosniff',
      headers['x-content-type-options'] ?? 'Header absent',
      'Send `X-Content-Type-Options: nosniff` to prevent MIME confusion.',
    );
  }

  if (!hasFraming) {
    add(
      'headers',
      'low',
      'missing-frame-protection',
      'No clickjacking protection header',
      'No frame-ancestors or X-Frame-Options',
      'Add `Content-Security-Policy: frame-ancestors none` or `X-Frame-Options: DENY`.',
    );
  }

  if (!headers['referrer-policy']) {
    add(
      'headers',
      'low',
      'missing-referrer-policy',
      'No Referrer-Policy header',
      'Header absent',
      'Use `Referrer-Policy: strict-origin-when-cross-origin` or stricter.',
    );
  }

  for (const cookie of response.cookies ?? []) {
    const flags = new Set(cookie.flags.map((flag) => flag.toLowerCase()));
    const hasSameSite = [...flags].some((flag) => flag === 'samesite' || flag.startsWith('samesite='));

    if (!flags.has('httponly')) {
      add(
        'auth',
        'medium',
        `cookie-${cookie.name}-httponly`,
        `Cookie ${cookie.name} is not HttpOnly`,
        cookie.flags.join('; '),
        'Add HttpOnly so client scripts cannot read the session cookie.',
      );
    }

    if (!hasSameSite) {
      add(
        'auth',
        'medium',
        `cookie-${cookie.name}-samesite`,
        `Cookie ${cookie.name} has no SameSite policy`,
        cookie.flags.join('; '),
        'Add SameSite=Lax or Strict to reduce CSRF exposure.',
      );
    }
  }

  if (isHtml && probeToken && response.reflection?.found) {
    add(
      'input',
      'medium',
      'inert-reflection',
      'Inert Spider marker was reflected in HTML',
      response.reflection.snippet ?? probeToken,
      'Confirm the value is HTML-encoded and validated at the server boundary.',
    );
  }

  if ((response.status ?? 200) >= 500) {
    add(
      'configuration',
      'info',
      'preview-error-status',
      'Preview returned a server error',
      `HTTP ${response.status}`,
      'Check Apex Terminal output and resolve the runtime error before rescanning.',
    );
  }

  return findings;
}

export function buildSpiderMarkdown(report: Omit<SpiderReport, 'markdown'>): string {
  const { summary, findings, generatedAt, target, scope, focus, reportPath } = report;

  const counts = Object.entries(summary.bySeverity)
    .map(([severity, count]) => `| ${severity} | ${count} |`)
    .join('\n');

  const details = findings.length
    ? findings
        .map(
          (finding, index) =>
            `### ${index + 1}. [${finding.severity.toUpperCase()}] ${finding.title}\n\n` +
            `- **Category:** ${finding.category}\n` +
            `- **Location:** \`${finding.location}${finding.line ? `:${finding.line}` : ''}\`\n\n` +
            `**Evidence (redacted):**\n\n\`\`\`text\n${finding.evidence.replace(/```/gu, '\\`\\`\\`')}\n\`\`\`\n\n` +
            `**Apex fix:** ${finding.recommendation}\n`,
        )
        .join('\n')
    : 'No issues were flagged by the passive checks. Manual review is still recommended.';

  return [
    '# Apex Spider Security Report',
    '',
    `- **Generated:** ${generatedAt}`,
    `- **Target:** ${target}`,
    `- **Scope:** ${scope}`,
    `- **Focus:** ${focus}`,
    `- **Report path:** \`${reportPath}\``,
    '',
    '## Summary',
    '',
    `Spider reviewed ${summary.scannedFiles} source files and sent ${summary.probeRequests} safe GET probes to the local preview. It found ${summary.findings} item(s) for review.`,
    '',
    '| Severity | Count |',
    '| --- | ---: |',
    counts,
    '',
    '## Findings',
    '',
    details,
    '',
    '## Method and limits',
    '',
    'Apex Spider uses passive source review, security-header checks, and inert reflection markers only. It does not exploit vulnerabilities, change data, brute-force credentials, or scan arbitrary websites. Values that look like secrets are redacted before they reach this report.',
    '',
    'Conceptual influences: OWASP ZAP MCP integration, hackbrowser-mcp, and the open-source pentest-MCP ecosystem. Apex implements its own local, scope-bound adapter.',
    '',
  ].join('\n');
}

function stageUpdate(
  onStage: RunOptions['onStage'],
  stages: SpiderStage[],
  id: SpiderStageId,
  status: SpiderStageStatus,
  detail?: string,
) {
  const stage = stages.find((candidate) => candidate.id === id);

  if (!stage) {
    return;
  }

  stage.status = status;
  stage.detail = detail;
  onStage?.({ ...stage });
}

async function probePreview(
  baseUrl: string,
  paths: string[],
  token: string,
): Promise<{ responses: Array<{ path: string; response: ProbeResponse }>; failed: boolean }> {
  const responses: Array<{ path: string; response: ProbeResponse }> = [];

  let failed = false;

  for (const path of paths) {
    try {
      const result = await fetch('/api/spider/probe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: baseUrl, path, probeToken: token }),
      });

      const response = (await result.json()) as ProbeResponse;
      responses.push({ path, response });
    } catch (error) {
      failed = true;
      responses.push({
        path,
        response: { error: error instanceof Error ? error.message : 'Probe failed.' },
      });
    }
  }

  return { responses, failed };
}

export async function runSpiderScan(options: RunOptions = {}): Promise<SpiderReport> {
  const focus = options.focus ?? 'all';
  const maxFiles = Math.min(Math.max(options.maxFiles ?? 400, 1), 800);
  const stages: SpiderStage[] = SPIDER_STAGES.map((stage) => ({ ...stage, status: 'pending' }));
  const reportPath = `${WORK_DIR.replace(/\/+$/u, '')}/${SPIDER_REPORT_PATH}`;
  const files = projectSourceFiles(workbenchStore.files.get(), maxFiles);

  stageUpdate(options.onStage, stages, 'routes', 'active', `${files.length} source file(s)`);

  const routes = collectRoutes(files);
  stageUpdate(options.onStage, stages, 'routes', 'done', `${routes.length} candidate route(s)`);

  stageUpdate(options.onStage, stages, 'auth', 'active');
  stageUpdate(options.onStage, stages, 'database', 'active');
  stageUpdate(options.onStage, stages, 'secrets', 'active');

  const sourceFindings = analyzeSourceFiles(files, focus);

  stageUpdate(options.onStage, stages, 'auth', 'done');
  stageUpdate(options.onStage, stages, 'database', 'done');
  stageUpdate(options.onStage, stages, 'secrets', 'done');

  let probeResponses: Array<{ path: string; response: ProbeResponse }> = [];
  let previewUrl = 'No active preview found';
  let probeToken: string | undefined;

  if (options.includePreviewChecks ?? true) {
    const preview = workbenchStore.previews.get().find((candidate) => candidate.ready && candidate.baseUrl);

    if (preview) {
      previewUrl = preview.baseUrl;
      stageUpdate(options.onStage, stages, 'preview', 'active', `${routes.length} safe GET probe(s)`);

      probeToken = `apexspider${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`.replace(
        /[^A-Za-z0-9]/gu,
        '',
      );

      const result = await probePreview(preview.baseUrl, focus === 'all' ? routes : routes.slice(0, 4), probeToken);
      probeResponses = result.responses;
      stageUpdate(
        options.onStage,
        stages,
        'preview',
        result.failed ? 'skipped' : 'done',
        `${result.responses.length} probe(s)`,
      );
    } else {
      stageUpdate(options.onStage, stages, 'preview', 'skipped', 'Start the Apex preview to enable HTTP checks');
    }
  } else {
    stageUpdate(options.onStage, stages, 'preview', 'skipped', 'Preview checks disabled in Spider settings');
  }

  const previewFindings = probeResponses.flatMap(({ path, response }) =>
    analyzeProbe(path, response, probeToken, focus),
  );

  const findings = [...sourceFindings, ...previewFindings].sort(
    (left, right) => severityRank(left.severity) - severityRank(right.severity),
  );

  const bySeverity: Record<SpiderSeverity, number> = {
    critical: findings.filter((finding) => finding.severity === 'critical').length,
    high: findings.filter((finding) => finding.severity === 'high').length,
    medium: findings.filter((finding) => finding.severity === 'medium').length,
    low: findings.filter((finding) => finding.severity === 'low').length,
    info: findings.filter((finding) => finding.severity === 'info').length,
  };

  stageUpdate(options.onStage, stages, 'report', 'active', SPIDER_REPORT_PATH);

  const baseReport: Omit<SpiderReport, 'markdown'> = {
    generatedAt: new Date().toISOString(),
    target: previewUrl,
    scope: 'Active Apex project source and its local preview only',
    focus,
    summary: {
      scannedFiles: files.length,
      probeRequests: probeResponses.length,
      findings: findings.length,
      bySeverity,
    },
    findings,
    reportPath,
  };

  const report: SpiderReport = { ...baseReport, markdown: buildSpiderMarkdown(baseReport) };

  await workbenchStore.saveFileContent(reportPath, report.markdown);
  workbenchStore.setSelectedFile(reportPath);
  stageUpdate(options.onStage, stages, 'report', 'done', 'Saved to the active project');

  return report;
}
