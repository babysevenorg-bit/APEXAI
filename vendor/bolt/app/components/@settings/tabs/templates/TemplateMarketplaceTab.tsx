import { ArrowRight, ExternalLink, PackageCheck, Search, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  APEX_EXPO_MARKETPLACE,
  APEX_EXPO_MARKETPLACE_CATEGORIES,
  filterApexExpoMarketplace,
  getApexExpoMarketplaceHref,
  type ApexExpoTemplateCategory,
} from '~/utils/apexExpoMarketplaceTemplates';
import { classNames } from '~/utils/classNames';

type CategoryFilter = ApexExpoTemplateCategory | 'All';

const CATEGORY_FILTERS: CategoryFilter[] = ['All', ...APEX_EXPO_MARKETPLACE_CATEGORIES];

const CATEGORY_STYLES: Record<CategoryFilter, string> = {
  All: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
  Basics: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  Design: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/30',
  Auth: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  Product: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  AI: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  'Full stack': 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
};

const CARD_ACCENTS: Record<CategoryFilter, string> = {
  All: 'from-purple-500/25 to-sky-500/10',
  Basics: 'from-sky-500/30 to-cyan-500/10',
  Design: 'from-fuchsia-500/30 to-purple-500/10',
  Auth: 'from-emerald-500/30 to-teal-500/10',
  Product: 'from-amber-500/30 to-orange-500/10',
  AI: 'from-indigo-500/30 to-violet-500/10',
  'Full stack': 'from-teal-500/30 to-blue-500/10',
};

/** Curated, bundled Expo Go templates. No network install: "Use template" seeds the live workbench. */
export default function TemplateMarketplaceTab() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('All');

  const results = useMemo(() => filterApexExpoMarketplace(query, category), [query, category]);

  return (
    <div className="h-full overflow-y-auto modern-scrollbar px-6 py-6 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <header className="relative overflow-hidden rounded-3xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-6 shadow-xl lg:p-8">
          <div className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full bg-purple-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-sky-500/10 blur-3xl" />

          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-purple-600 dark:text-purple-300">
                <Sparkles className="h-4 w-4" />
                Apex Template Marketplace
              </div>
              <h1 className="text-3xl font-bold tracking-tight text-bolt-elements-textPrimary lg:text-4xl">
                Start professional. Let Apex make it yours.
              </h1>
              <p className="mt-3 text-sm leading-6 text-bolt-elements-textSecondary lg:text-base">
                Curated Expo Go scaffolds for launch screens, auth, dashboards, chat, UI systems, and full-stack apps.
                Every template ships locally with the workbench. Open one, then ask Apex to adapt it in review-first
                changes.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-bolt-elements-textTertiary">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-3 py-1.5">
                  <PackageCheck className="h-3.5 w-3.5" />
                  {APEX_EXPO_MARKETPLACE.length} bundled templates
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-3 py-1.5">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Reviewed patterns · source credited
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-3 py-1.5">
                  Expo Go safe · no custom native modules
                </span>
              </div>
            </div>

            <div className="w-full max-w-xl">
              <label htmlFor="apex-template-search" className="sr-only">
                Search templates
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-bolt-elements-textTertiary" />
                <input
                  id="apex-template-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search glass, OTP, dashboard, chatbot…"
                  className="w-full rounded-2xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 py-3.5 pl-11 pr-11 text-sm text-bolt-elements-textPrimary shadow-lg outline-none transition-theme placeholder:text-bolt-elements-textTertiary focus:border-purple-500/60 focus:ring-2 focus:ring-purple-500/20"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-bolt-elements-textTertiary hover:bg-bolt-elements-background-depth-3 hover:text-bolt-elements-textPrimary"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <nav aria-label="Template categories" className="mt-6 flex flex-wrap gap-2">
          {CATEGORY_FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              aria-pressed={category === item}
              className={classNames(
                'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all',
                category === item
                  ? CATEGORY_STYLES[item]
                  : 'border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 text-bolt-elements-textSecondary hover:border-purple-500/40 hover:text-bolt-elements-textPrimary',
              )}
            >
              {item}
            </button>
          ))}
        </nav>

        <div className="mb-4 mt-6 flex items-center justify-between gap-3">
          <p className="text-sm text-bolt-elements-textSecondary">
            {results.length} {results.length === 1 ? 'template' : 'templates'}
            {category !== 'All' ? ` in ${category}` : ''}
            {query ? ` matching “${query}”` : ''}
          </p>
          <p className="hidden text-xs text-bolt-elements-textTertiary sm:block">
            “Use template” replaces the visible project with a review-ready scaffold.
          </p>
        </div>

        {results.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {results.map((entry) => (
              <article
                key={entry.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 shadow-lg transition-all duration-200 hover:-translate-y-0.5 hover:border-purple-500/50 hover:shadow-2xl"
              >
                <div className={classNames('relative h-28 bg-gradient-to-br p-4', CARD_ACCENTS[entry.category])}>
                  <div className="absolute inset-0 opacity-30 [background-image:linear-gradient(rgba(255,255,255,.12)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.12)_1px,transparent_1px)] [background-size:24px_24px]" />
                  <div className="relative flex items-start justify-between">
                    <span
                      className={classNames(
                        'rounded-full border px-2.5 py-1 text-[10px] font-bold',
                        CATEGORY_STYLES[entry.category],
                      )}
                    >
                      {entry.category}
                    </span>
                    <span
                      className={classNames(`${entry.icon} text-2xl text-bolt-elements-textPrimary`)}
                      aria-hidden="true"
                    />
                  </div>
                  <p className="relative mt-6 text-[11px] font-semibold uppercase tracking-[0.16em] text-bolt-elements-textSecondary">
                    Expo Go · bundled
                  </p>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h2 className="text-base font-semibold text-bolt-elements-textPrimary">{entry.label}</h2>
                  <p className="mt-2 flex-1 text-sm leading-6 text-bolt-elements-textSecondary">{entry.description}</p>

                  <ul className="mt-4 space-y-1.5">
                    {entry.highlights.map((highlight) => (
                      <li key={highlight} className="flex items-center gap-2 text-xs text-bolt-elements-textTertiary">
                        <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
                        {highlight}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-5 flex flex-wrap gap-1.5 border-t border-bolt-elements-borderColor pt-4">
                    {entry.tags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md bg-bolt-elements-background-depth-1 px-2 py-1 text-[10px] text-bolt-elements-textTertiary"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3">
                    <a
                      href={entry.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      title={`Pattern source: ${entry.sourceName} (${entry.license})`}
                      className="min-w-0 truncate text-[11px] text-bolt-elements-textTertiary underline decoration-dotted underline-offset-2 hover:text-purple-500"
                    >
                      {entry.license}
                    </a>
                    <a
                      href={entry.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`View source inspiration for ${entry.label}`}
                      className="shrink-0 rounded-md p-1.5 text-bolt-elements-textTertiary hover:bg-bolt-elements-background-depth-3 hover:text-bolt-elements-textPrimary"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>

                  <p className="mt-2 truncate text-[10px] text-bolt-elements-textTertiary" title={entry.sourceName}>
                    Inspired by {entry.sourceName}
                  </p>

                  <a
                    href={getApexExpoMarketplaceHref(entry)}
                    className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-purple-600/20 transition-colors hover:bg-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-400"
                  >
                    Use template
                    <ArrowRight className="h-4 w-4" />
                  </a>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-6 py-16 text-center">
            <Search className="mx-auto h-8 w-8 text-bolt-elements-textTertiary" />
            <h2 className="mt-4 text-base font-semibold text-bolt-elements-textPrimary">
              No template matches that search
            </h2>
            <p className="mt-2 text-sm text-bolt-elements-textSecondary">
              Try “glass”, “login”, “chat”, or clear the category filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategory('All');
              }}
              className="mt-5 rounded-xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-4 py-2 text-sm font-medium text-bolt-elements-textPrimary hover:border-purple-500/50"
            >
              Reset filters
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
