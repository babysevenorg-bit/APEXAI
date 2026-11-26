import { pluginManifestSchema, type PluginManifest } from './schema';

export const SPIDER_PLUGIN_ID = 'apex.spider';
export const SPIDER_SCAN_TOOL = 'scan';

/**
 * Spider is a first-class Apex extension, not marketplace plugin code. It is
 * seeded into the same plugin store so users get the familiar enable/disable,
 * logging, and tool-permission surface without allowing arbitrary plugins to
 * declare network or project-file capabilities.
 */
export const SPIDER_BUILTIN_MANIFEST: PluginManifest = pluginManifestSchema.parse({
  schemaVersion: 1,
  pluginApiVersion: 1,
  id: SPIDER_PLUGIN_ID,
  name: 'Spider',
  description:
    'Apex security scanner for the active project and its local preview. Maps routes, reviews auth and data access, masks secrets, and writes a Markdown report for Apex to fix.',
  publisher: 'Spyro Companies',
  license: 'Proprietary — Apex',
  category: 'Security',
  version: '1.0.0',
  contribution: { type: 'host-tool', adapter: 'spider' },
  capabilities: [],
  tools: [SPIDER_SCAN_TOOL],
  settings: [
    {
      key: 'includePreviewChecks',
      label: 'Check local preview',
      type: 'toggle',
      description: 'Send safe GET probes only to the active Apex preview.',
      default: true,
    },
    {
      key: 'maxFiles',
      label: 'Maximum source files',
      type: 'number',
      description: 'Caps source review so scans stay fast on 4 GB machines.',
      default: 400,
    },
  ],
});

export function isSpiderPlugin(plugin: { id: string }): boolean {
  return plugin.id === SPIDER_PLUGIN_ID;
}
