import { SpiderConsole } from '~/components/workbench/SpiderConsole';

export default function SpiderTab() {
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-purple-400">Extensions</p>
        <h2 className="mt-1 text-2xl font-semibold text-bolt-elements-textPrimary">Spider</h2>
        <p className="mt-1 max-w-2xl text-sm text-bolt-elements-textSecondary">
          Activate, run, and manage Apex's built-in passive web security scanner.
        </p>
      </header>
      <SpiderConsole />
    </div>
  );
}
