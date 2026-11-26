import type { SpiderReport } from './spiderScan';

export const APEX_SPIDER_SEND_TO_APEX_EVENT = 'apex-spider-send-to-apex';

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
