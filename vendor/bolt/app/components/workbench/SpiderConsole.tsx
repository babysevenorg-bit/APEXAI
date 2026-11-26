import { AlertTriangle, Download, Play, Send, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { severityRank, SPIDER_REPORT_PATH, type SpiderSeverity } from '~/lib/common/spider';
import type { SpiderScanFocus } from '~/lib/common/spider';
import { SPIDER_PLUGIN_ID } from '~/lib/plugins/spider';
import { usePluginStore } from '~/lib/stores/plugins';
import { useSpiderStore } from '~/lib/stores/spider';
import { workbenchStore } from '~/lib/stores/workbench';
import { WORK_DIR } from '~/utils/constants';

const buttonClass =
  'inline-flex appearance-none items-center justify-center gap-2 rounded-lg border border-bolt-elements-borderColor bg-transparent px-3 py-2 text-sm font-medium text-bolt-elements-textPrimary transition-colors hover:bg-bolt-elements-background-depth-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 disabled:cursor-not-allowed disabled:opacity-50';
const primaryButtonClass =
  'inline-flex appearance-none items-center justify-center gap-2 rounded-lg border border-purple-500 bg-purple-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-purple-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 disabled:cursor-not-allowed disabled:opacity-50';

const severityClass: Record<SpiderSeverity, string> = {
  critical: 'border-red-500/40 bg-red-500/15 text-red-400',
  high: 'border-orange-500/40 bg-orange-500/15 text-orange-400',
  medium: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  low: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  info: 'border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 text-bolt-elements-textSecondary',
};

export function SpiderGlyph({ active }: { active: boolean }) {
  return (
    <div className={`apex-spider-wrap ${active ? 'is-active' : ''}`} aria-hidden="true">
      <style>{`
        .apex-spider-wrap { position: relative; width: 108px; height: 84px; margin: 0 auto; }
        .apex-spider-web { position: absolute; inset: 0; opacity: .28; stroke: currentColor; fill: none; }
        .apex-spider-body {
          position: absolute; left: 42px; top: 34px; width: 24px; height: 22px; border-radius: 48% 48% 42% 42%;
          background: linear-gradient(160deg, #c4b5fd, #7c3aed); box-shadow: 0 0 18px rgba(124,58,237,.45);
        }
        .apex-spider-head {
          position: absolute; left: 48px; top: 24px; width: 12px; height: 11px; border-radius: 50%;
          background: #a78bfa; border: 1px solid rgba(255,255,255,.45);
        }
        .apex-spider-eye { position: absolute; top: 27px; width: 3px; height: 3px; border-radius: 50%; background: #fff; }
        .apex-spider-eye.left { left: 50px; }
        .apex-spider-eye.right { left: 55px; }
        .apex-spider-leg {
          position: absolute; left: 53px; top: 44px; width: 24px; height: 2px; border-radius: 2px;
          background: #a78bfa; transform-origin: 0 50%; opacity: .9;
        }
        .apex-spider-leg.l { transform: scaleX(-1); }
        .apex-spider-wrap.is-active .apex-spider-body { animation: apex-spider-bob .9s ease-in-out infinite alternate; }
        .apex-spider-wrap.is-active .apex-spider-leg:nth-of-type(odd) { animation: apex-spider-step .55s ease-in-out infinite alternate; }
        .apex-spider-wrap.is-active .apex-spider-leg:nth-of-type(even) { animation: apex-spider-step .55s ease-in-out infinite alternate-reverse; }
        @keyframes apex-spider-bob { from { transform: translateY(0) } to { transform: translateY(3px) } }
        @keyframes apex-spider-step { from { rotate: -12deg } to { rotate: 14deg } }
      `}</style>
      <svg className="apex-spider-web" viewBox="0 0 108 84">
        <circle cx="54" cy="44" r="34" />
        <circle cx="54" cy="44" r="23" />
        <circle cx="54" cy="44" r="12" />
        <path d="M54 10V78M20 44H88M30 20L78 68M78 20L30 68" />
      </svg>
      <div className="apex-spider-leg l" style={{ rotate: '-34deg' }} />
      <div className="apex-spider-leg l" style={{ rotate: '-8deg' }} />
      <div className="apex-spider-leg l" style={{ rotate: '18deg' }} />
      <div className="apex-spider-leg l" style={{ rotate: '42deg' }} />
      <div className="apex-spider-leg" style={{ rotate: '-34deg' }} />
      <div className="apex-spider-leg" style={{ rotate: '-8deg' }} />
      <div className="apex-spider-leg" style={{ rotate: '18deg' }} />
      <div className="apex-spider-leg" style={{ rotate: '42deg' }} />
      <div className="apex-spider-body" />
      <div className="apex-spider-head" />
      <div className="apex-spider-eye left" />
      <div className="apex-spider-eye right" />
    </div>
  );
}

export function SpiderConsole() {
  const [focus, setFocus] = useState<SpiderScanFocus>('all');
  const stages = useSpiderStore((state) => state.stages);
  const busy = useSpiderStore((state) => state.busy);
  const report = useSpiderStore((state) => state.report);
  const error = useSpiderStore((state) => state.error);
  const lastRunAt = useSpiderStore((state) => state.lastRunAt);
  const run = useSpiderStore((state) => state.run);
  const sendToApex = useSpiderStore((state) => state.sendToApex);

  const enabled = usePluginStore(
    (state) => state.plugins.some((plugin) => plugin.id === SPIDER_PLUGIN_ID && plugin.enabled) ?? false,
  );

  const setEnabled = usePluginStore((state) => state.setEnabled);

  const findings = useMemo(
    () =>
      [...(report?.findings ?? [])].sort((left, right) => severityRank(left.severity) - severityRank(right.severity)),
    [report],
  );

  function downloadReport() {
    if (!report) {
      return;
    }

    const url = URL.createObjectURL(new Blob([report.markdown], { type: 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = SPIDER_REPORT_PATH;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function openReport() {
    const reportPath = `${WORK_DIR.replace(/\/+$/u, '')}/${SPIDER_REPORT_PATH}`;
    workbenchStore.currentView.set('code');
    workbenchStore.setSelectedFile(reportPath);
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-5">
        <SpiderGlyph active={busy} />
        <div className="mt-2 text-center">
          <h3 className="text-lg font-semibold text-bolt-elements-textPrimary">Apex Spider</h3>
          <p className="mx-auto mt-1 max-w-xl text-sm text-bolt-elements-textSecondary">
            Spider checks the active Apex project and its local preview only. It maps routes, reviews auth and data
            access, masks secrets, checks preview headers, then writes a Markdown report for Apex to fix.
          </p>
          <p className="mt-2 text-xs text-bolt-elements-textTertiary">
            Passive checks and inert markers only · no exploitation · no arbitrary websites
          </p>
        </div>
      </div>

      {!enabled && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <span>Spider is installed but inactive. Activate it to add its scan tool to Apex.</span>
          <button
            type="button"
            className={primaryButtonClass}
            disabled={usePluginStore.getState().busy}
            onClick={() => void setEnabled(SPIDER_PLUGIN_ID, true)}
          >
            Activate Spider
          </button>
        </div>
      )}

      <div className="rounded-xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-semibold text-bolt-elements-textPrimary">Run a scan</h4>
            <p className="text-xs text-bolt-elements-textSecondary">
              {lastRunAt ? `Last run ${new Date(lastRunAt).toLocaleString()}` : 'No scan yet in this session'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-bolt-elements-textSecondary" htmlFor="spider-focus">
              Focus
            </label>
            <select
              id="spider-focus"
              className="rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-2 py-1.5 text-sm text-bolt-elements-textPrimary"
              value={focus}
              onChange={(event) => setFocus(event.target.value as SpiderScanFocus)}
              disabled={busy}
            >
              <option value="all">Everything</option>
              <option value="auth">Auth</option>
              <option value="database">Database</option>
              <option value="secrets">Secrets</option>
              <option value="headers">Preview headers</option>
            </select>
            <button
              type="button"
              className={primaryButtonClass}
              disabled={!enabled || busy}
              onClick={() => void run(focus)}
            >
              {busy ? <ShieldCheck className="h-4 w-4 animate-pulse" /> : <Play className="h-4 w-4" />}
              {busy ? 'Spider is working…' : report ? 'Scan again' : 'Start scan'}
            </button>
          </div>
        </div>

        <ol className="mt-4 grid gap-2 sm:grid-cols-2">
          {stages.map((stage) => (
            <li
              key={stage.id}
              className="flex items-start gap-2 rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-3 py-2 text-sm"
            >
              <span
                className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${
                  stage.status === 'done'
                    ? 'bg-emerald-400'
                    : stage.status === 'active'
                      ? 'animate-pulse bg-purple-400'
                      : stage.status === 'skipped'
                        ? 'bg-amber-400'
                        : 'bg-bolt-elements-textTertiary'
                }`}
              />
              <span className="min-w-0">
                <span className="block text-bolt-elements-textPrimary">{stage.label}</span>
                {stage.detail && <span className="block text-xs text-bolt-elements-textTertiary">{stage.detail}</span>}
              </span>
            </li>
          ))}
        </ol>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {report && (
        <div className="space-y-4 rounded-xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 className="font-semibold text-bolt-elements-textPrimary">Security report</h4>
              <p className="mt-1 text-sm text-bolt-elements-textSecondary">
                {report.summary.findings} finding(s) · {report.summary.scannedFiles} file(s) ·{' '}
                {report.summary.probeRequests} preview probe(s) · saved to <code>{report.reportPath}</code>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={buttonClass} onClick={openReport}>
                Open report
              </button>
              <button type="button" className={buttonClass} onClick={downloadReport}>
                <Download className="h-4 w-4" /> Download .md
              </button>
              <button type="button" className={primaryButtonClass} onClick={sendToApex}>
                <Send className="h-4 w-4" /> Send to Apex to fix
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {findings.length === 0 && (
              <p className="text-sm text-bolt-elements-textSecondary">
                No issues were flagged. Manual review is still recommended.
              </p>
            )}
            {findings.map((finding) => (
              <article
                key={finding.id}
                className="rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${severityClass[finding.severity]}`}
                  >
                    {finding.severity}
                  </span>
                  <span className="text-[10px] uppercase text-bolt-elements-textTertiary">{finding.category}</span>
                </div>
                <h5 className="mt-2 text-sm font-medium text-bolt-elements-textPrimary">{finding.title}</h5>
                <p className="mt-1 break-all text-xs text-bolt-elements-textTertiary">
                  {finding.location}
                  {finding.line ? `:${finding.line}` : ''}
                </p>
                <p className="mt-2 line-clamp-2 text-xs text-bolt-elements-textSecondary">{finding.evidence}</p>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
