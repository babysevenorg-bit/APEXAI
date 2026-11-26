import { describe, expect, it } from 'vitest';
import {
  executeTextUtility,
  getPluginToolName,
  getPluginTools,
  isSupportedAdapter,
  parseSpiderScanInput,
} from './adapters';
import { SPIDER_BUILTIN_MANIFEST, SPIDER_PLUGIN_ID } from './spider';

const plugin = {
  id: 'apex.text-utilities',
  adapter: 'text-utils' as const,
  tools: ['count', 'transform'] as Array<'count' | 'transform'>,
};

describe('reviewed text utility plugin adapter', () => {
  it('does not expose tools unless the plugin is enabled', () => {
    expect(Object.keys(getPluginTools([]))).toEqual([]);
  });

  it('namespaces tools for each installed plugin', () => {
    const names = Object.keys(getPluginTools([plugin]));

    expect(names).toEqual([getPluginToolName(plugin.id, 'count'), getPluginToolName(plugin.id, 'transform')]);
    expect(names.every((name) => name.length <= 64)).toBe(true);
  });

  it('applies the existing per-tool disabled list', () => {
    expect(Object.keys(getPluginTools([plugin], [getPluginToolName(plugin.id, 'count')]))).toEqual([
      getPluginToolName(plugin.id, 'transform'),
    ]);
  });

  it('exposes tool schemas without server-side execution handlers', () => {
    const tools = getPluginTools([plugin]);

    expect(tools[getPluginToolName(plugin.id, 'count')].execute).toBeUndefined();
    expect(tools[getPluginToolName(plugin.id, 'transform')].execute).toBeUndefined();
  });

  it('executes only validated deterministic inputs in the local adapter', () => {
    expect(executeTextUtility('count', { text: 'one two', includeSpaces: false })).toEqual({
      characters: 6,
      words: 2,
      lines: 1,
    });
    expect(executeTextUtility('transform', { text: 'b\na\na', operation: 'unique-lines' })).toEqual({
      text: 'b\na',
    });
    expect(() => executeTextUtility('count', { text: 'x', unexpected: true })).toThrow();
  });
});

describe('built-in Spider adapter', () => {
  const spider = {
    id: SPIDER_PLUGIN_ID,
    adapter: 'spider' as const,
    tools: ['scan'] as Array<'scan'>,
  };

  it('only accepts the first-party Spider manifest as a supported spider adapter', () => {
    expect(isSupportedAdapter(SPIDER_BUILTIN_MANIFEST)).toBe(true);
    expect(isSupportedAdapter({ ...SPIDER_BUILTIN_MANIFEST, id: 'marketplace.fake-spider' })).toBe(false);
  });

  it('exposes a schema-only scan tool without a server-side execute handler', () => {
    const tools = getPluginTools([spider]);
    const toolName = getPluginToolName(spider.id, 'scan');

    expect(Object.keys(tools)).toEqual([toolName]);
    expect(tools[toolName].execute).toBeUndefined();
  });

  it('honors the per-tool disabled list for Spider', () => {
    expect(Object.keys(getPluginTools([spider], [getPluginToolName(spider.id, 'scan')]))).toEqual([]);
  });

  it('validates the inert scan input', () => {
    expect(parseSpiderScanInput(undefined)).toEqual({});
    expect(parseSpiderScanInput({ focus: 'auth' })).toEqual({ focus: 'auth' });
    expect(() => parseSpiderScanInput({ focus: 'arbitrary-domain' })).toThrow();
  });
});
