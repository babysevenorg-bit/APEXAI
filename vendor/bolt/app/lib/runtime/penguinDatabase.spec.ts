import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PENGUIN_CONFIG,
  formatPenguinConfig,
  mergePenguinConfig,
  parsePenguinConfig,
  parsePenguinSetup,
  readPenguinConfig,
} from './penguinDatabase';
import { WORK_DIR } from '~/utils/constants';
import { path } from '~/utils/path';

describe('penguinDatabase', () => {
  it('falls back to a safe default for malformed config', () => {
    expect(parsePenguinConfig('{not json')).toEqual(DEFAULT_PENGUIN_CONFIG);
    expect(
      parsePenguinConfig(JSON.stringify({ name: '../bad', mode: 'evil', buckets: [{ name: '../../etc' }] })),
    ).toEqual(DEFAULT_PENGUIN_CONFIG);
  });

  it('accepts only valid local setup fields', () => {
    expect(
      parsePenguinSetup({
        name: 'Penguin Classroom',
        mode: 'serverless',
        location: 'local-project',
        permissions: { rowOwnership: true, privateBucketsByDefault: true, allowAnonymousRead: false },
        buckets: [{ name: 'uploads', private: true }],
      }),
    ).toEqual({
      name: 'Penguin Classroom',
      mode: 'serverless',
      location: 'local-project',
      permissions: { rowOwnership: true, privateBucketsByDefault: true, allowAnonymousRead: false },
      buckets: [{ name: 'uploads', private: true }],
    });

    expect(
      parsePenguinSetup({
        name: 'Bad',
        mode: 'serverless',
        location: 'https://example.com',
        permissions: {},
        buckets: [],
      }),
    ).toBeUndefined();
  });

  it('merges partial changes without adding secrets', () => {
    const merged = mergePenguinConfig(DEFAULT_PENGUIN_CONFIG, {
      mode: 'serverless',
      permissions: { allowAnonymousRead: true },
    });

    expect(merged.mode).toBe('serverless');
    expect(merged.permissions.allowAnonymousRead).toBe(true);
    expect(merged.permissions.rowOwnership).toBe(true);
    expect(merged.buckets).toEqual(DEFAULT_PENGUIN_CONFIG.buckets);
    expect(formatPenguinConfig(merged)).not.toMatch(/nvapi-/);
  });

  it('reads config from project files', () => {
    const config = readPenguinConfig({
      [path.join(WORK_DIR, 'penguin.config.json')]: {
        type: 'file',
        isBinary: false,
        content: JSON.stringify({ ...DEFAULT_PENGUIN_CONFIG, name: 'Project Penguin' }),
      },
    });

    expect(config.name).toBe('Project Penguin');
  });
});
