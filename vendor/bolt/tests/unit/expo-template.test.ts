import { describe, expect, it, vi } from 'vitest';
import { APEX_EXPO_ROUTER, APEX_EXPO_SDK, APEX_EXPO_TEMPLATE_FILES } from '../../app/utils/expoTemplate';
import { getTemplates } from '../../app/utils/selectStarterTemplate';

describe('Apex Expo starter template', () => {
  it('ships a current Expo SDK and Expo Router pair', () => {
    const packageJson = JSON.parse(
      APEX_EXPO_TEMPLATE_FILES.find((file) => file.path === 'package.json')?.content ?? '{}',
    );

    expect(APEX_EXPO_SDK).toBe('58.0.26');
    expect(APEX_EXPO_ROUTER).toBe('58.0.32');
    expect(packageJson.dependencies.expo).toBe(`~${APEX_EXPO_SDK}`);
    expect(packageJson.dependencies['expo-router']).toBe(`~${APEX_EXPO_ROUTER}`);
    expect(packageJson.dependencies['react-native']).toBe('0.88.1');
    expect(packageJson.scripts.start).toContain('CI=0');
  });

  it('includes the required Expo Router routes without binary assets', () => {
    const paths = APEX_EXPO_TEMPLATE_FILES.map((file) => file.path);

    expect(paths).toContain('app/_layout.tsx');
    expect(paths).toContain('app/(tabs)/index.tsx');
    expect(paths).toContain('app/+not-found.tsx');
    expect(paths.some((path) => /\.(png|jpe?g|gif|webp|ttf|woff2?)$/i.test(path))).toBe(false);
  });

  it('uses the local template without fetching a remote repository', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    try {
      const template = await getTemplates('Expo App', 'Build an Expo app');

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(template?.files.some((file) => file.path === 'package.json')).toBe(true);
      expect(template?.userMessage).toContain('Expo SDK 58');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
