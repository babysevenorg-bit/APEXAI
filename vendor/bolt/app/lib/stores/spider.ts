import { create } from 'zustand';
import { usePluginStore } from './plugins';
import type { SpiderScanFocus } from '~/lib/common/spider';
import { SPIDER_PLUGIN_ID } from '~/lib/plugins/spider';
import { requestApexFixForSpiderReport } from '~/lib/plugins/spiderEvents';
import { runSpiderScan, SPIDER_STAGES, type SpiderReport, type SpiderStage } from '~/lib/plugins/spiderScan';

function initialStages(): SpiderStage[] {
  return SPIDER_STAGES.map((stage) => ({ ...stage, status: 'pending' }));
}

type SpiderStore = {
  open: boolean;
  busy: boolean;
  stages: SpiderStage[];
  report: SpiderReport | null;
  error: string | null;
  lastRunAt: string | null;
  openPanel: () => void;
  closePanel: () => void;
  updateStage: (stage: SpiderStage) => void;
  run: (focus?: SpiderScanFocus) => Promise<SpiderReport | null>;
  sendToApex: () => void;
  clear: () => void;
};

function spiderConfiguration() {
  const plugin = usePluginStore.getState().plugins.find((candidate) => candidate.id === SPIDER_PLUGIN_ID);

  if (!plugin?.enabled || plugin.configuration['toolDisabled:scan'] === true) {
    return undefined;
  }

  return plugin.configuration;
}

export const useSpiderStore = create<SpiderStore>((set, get) => ({
  open: false,
  busy: false,
  stages: initialStages(),
  report: null,
  error: null,
  lastRunAt: null,
  openPanel: () => set({ open: true }),
  closePanel: () => set({ open: false }),
  updateStage: (stage) =>
    set((state) => ({
      stages: state.stages.map((candidate) => (candidate.id === stage.id ? stage : candidate)),
    })),
  run: async (focus = 'all') => {
    if (get().busy) {
      return null;
    }

    const configuration = spiderConfiguration();

    if (!configuration) {
      set({ error: 'Activate Spider in Apex Settings → Extensions → Spider first.', open: true });
      return null;
    }

    set({
      busy: true,
      error: null,
      stages: initialStages(),
      report: null,
      open: true,
    });

    try {
      const report = await runSpiderScan({
        focus,
        includePreviewChecks: configuration.includePreviewChecks !== false,
        maxFiles: Number(configuration.maxFiles ?? 400),
        onStage: (stage) => get().updateStage(stage),
      });

      set({ report, lastRunAt: new Date().toISOString(), busy: false });

      return report;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Spider could not finish the scan.', busy: false });
      return null;
    }
  },
  sendToApex: () => {
    const report = get().report;

    if (report) {
      requestApexFixForSpiderReport(report);
    }
  },
  clear: () => set({ report: null, error: null, stages: initialStages() }),
}));
