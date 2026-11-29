import { describe, expect, it } from 'vitest';
import {
  APEX_EXPO_MARKETPLACE,
  APEX_EXPO_MARKETPLACE_CATEGORIES,
  filterApexExpoMarketplace,
  getApexExpoMarketplaceHref,
} from './apexExpoMarketplaceTemplates';
import { APEX_LOCAL_TEMPLATES } from './apexTemplates';
import { STARTER_TEMPLATES } from './constants';

const REQUIRED_FILES = ['package.json', 'app.json', 'tsconfig.json', 'app/_layout.tsx', 'app/(tabs)/index.tsx'];

describe('Apex Expo Go template marketplace', () => {
  it('has unique, bundled, locally resolvable entries', () => {
    expect(APEX_EXPO_MARKETPLACE.length).toBeGreaterThanOrEqual(8);

    const ids = APEX_EXPO_MARKETPLACE.map((entry) => entry.id);
    const names = APEX_EXPO_MARKETPLACE.map((entry) => entry.starterName);

    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);

    for (const entry of APEX_EXPO_MARKETPLACE) {
      expect(entry.id, `${entry.label} must be local`).toMatch(/^local:/);
      expect(entry.bundled).toBe(true);
      expect(entry.sourceUrl).toMatch(/^https:\/\//);
      expect(entry.license).toMatch(/MIT|Apex-owned/);
      expect(APEX_LOCAL_TEMPLATES[entry.id], `${entry.label} has no files`).toBeDefined();
      expect(
        STARTER_TEMPLATES.some((template) => template.name === entry.starterName && template.githubRepo === entry.id),
        `${entry.label} starter link is not registered`,
      ).toBe(true);
    }
  });

  it('keeps every scaffold safe, Expo Go compatible, and complete', () => {
    for (const entry of APEX_EXPO_MARKETPLACE) {
      const files = APEX_LOCAL_TEMPLATES[entry.id];
      const paths = files.map((file) => file.path);

      for (const path of paths) {
        expect(path.startsWith('/'), `${path} must be relative`).toBe(false);
        expect(path.includes('..'), `${path} must not traverse`).toBe(false);
      }

      for (const required of REQUIRED_FILES) {
        expect(paths, `${entry.label} is missing ${required}`).toContain(required);
      }

      expect(new Set(paths).size, `${entry.label} has duplicate file paths`).toBe(paths.length);

      const pkg = JSON.parse(files.find((file) => file.path === 'package.json')!.content) as {
        name: string;
        dependencies: Record<string, string>;
      };

      expect(pkg.name).toBeTruthy();
      expect(pkg.dependencies.expo, `${entry.label} must keep Expo installed`).toBeTruthy();
      expect(pkg.dependencies['expo-router'], `${entry.label} must keep Expo Router installed`).toBeTruthy();
      expect(
        paths.some((path) => path.endsWith('.tsx')),
        `${entry.label} should include TypeScript screen files`,
      ).toBe(true);
    }
  });

  it('filters by query, tags, and category', () => {
    expect(filterApexExpoMarketplace('', 'All')).toHaveLength(APEX_EXPO_MARKETPLACE.length);
    expect(filterApexExpoMarketplace('otp', 'All').map((entry) => entry.id)).toContain('local:apex-market-otp');
    expect(filterApexExpoMarketplace('chart', 'All').map((entry) => entry.id)).toContain('local:apex-market-dashboard');
    expect(filterApexExpoMarketplace('glass', 'Design').map((entry) => entry.id)).toEqual([
      'local:apex-market-glass-launch',
    ]);
    expect(filterApexExpoMarketplace('glass', 'Auth')).toHaveLength(0);
    expect(filterApexExpoMarketplace('nothing-matches-this', 'All')).toHaveLength(0);

    for (const category of APEX_EXPO_MARKETPLACE_CATEGORIES) {
      const results = filterApexExpoMarketplace('', category);

      expect(results.length, `${category} should have a template`).toBeGreaterThan(0);
      expect(results.every((entry) => entry.category === category)).toBe(true);
    }
  });

  it('builds encoded starter links that the import route can resolve', () => {
    for (const entry of APEX_EXPO_MARKETPLACE) {
      const href = getApexExpoMarketplaceHref(entry);

      expect(href).toBe(`/starter?template=${encodeURIComponent(entry.starterName)}`);
      expect(decodeURIComponent(href.split('template=')[1])).toBe(entry.starterName);
    }
  });
});
