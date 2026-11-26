import type { SpiderReport } from './spiderScan';

export const APEX_SPIDER_SEND_TO_APEX_EVENT = 'apex-spider-send-to-apex';
export const APEX_SPIDER_INTRO_SEEN_KEY = 'apex:spider-intro-seen';

export const APEX_SPIDER_TRY_PROMPT = [
  'Introduce yourself as Apex, then use Apex Spider to run a passive security review of the active project and its local preview.',
  'Check auth, database access, exposed secrets, and preview headers. Write SPIDER_REPORT.md, summarize the findings, and fix the important issues.',
  'Keep all evidence redacted, preserve existing behavior, and do not contact arbitrary sites.',
].join('\n');

export function hasSeenSpiderIntro(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }

  try {
    return window.localStorage.getItem(APEX_SPIDER_INTRO_SEEN_KEY) === 'true';
  } catch {
    return true;
  }
}

export function markSpiderIntroSeen(): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.localStorage.setItem(APEX_SPIDER_INTRO_SEEN_KEY, 'true');
  } catch {
    // Storage may be disabled; the intro can still be dismissed for this session.
  }
}

export type ApexSpiderSendDetail = {
  prompt: string;
  reportPath: string;
};

export function requestApexFixForSpiderReport(report: SpiderReport): void {
  if (typeof window === 'undefined') {
    return;
  }

  const topFindings = report.findings
    .slice(0, 12)
    .map(
      (finding, index) =>
        `${index + 1}. [${finding.severity.toUpperCase()}] ${finding.title} — ${finding.location}${finding.line ? `:${finding.line}` : ''}. Fix: ${finding.recommendation}`,
    )
    .join('\n');

  const prompt = [
    'Apex Spider finished a passive security review of the active project.',
    `Report: \`${report.reportPath}\` (open it in the workbench for full details).`,
    `Summary: ${report.summary.findings} finding(s), ${report.summary.scannedFiles} source file(s), ${report.summary.probeRequests} local preview probe(s).`,
    '',
    topFindings || 'No issues were flagged by the passive checks.',
    '',
    'Please fix the findings in the active project. Use the report file as the source of truth, preserve existing behavior, and do not invent or expose any secrets. Then run the relevant checks.',
  ].join('\n');

  window.dispatchEvent(
    new CustomEvent<ApexSpiderSendDetail>(APEX_SPIDER_SEND_TO_APEX_EVENT, {
      detail: { prompt, reportPath: report.reportPath },
    }),
  );
}
