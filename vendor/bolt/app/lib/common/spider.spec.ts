import { describe, expect, it } from 'vitest';
import {
  containsSecret,
  isAllowedSpiderTarget,
  redactedEvidence,
  redactSecrets,
  resolveSpiderProbeUrl,
} from './spider';

describe('Spider shared safety helpers', () => {
  it('masks known secret formats before they can be displayed', () => {
    const nvidiaToken = `nvapi-${'TEST'.repeat(5)}`;
    const openaiToken = `sk-${'TEST'.repeat(5)}`;
    const source = `Authorization: Bearer ${nvidiaToken}; other: Bearer ${openaiToken}`;

    expect(containsSecret(source)).toBe(true);
    expect(redactSecrets(source)).not.toContain(nvidiaToken);
    expect(redactSecrets(source)).not.toContain(openaiToken);
    expect(redactSecrets(source)).toContain('[redacted:nvidia-key]');
    expect(redactSecrets(source)).toContain('[redacted:openai-key]');
  });

  it('masks generic secret assignments and keeps evidence single-line', () => {
    const openaiToken = `sk-${'TEST'.repeat(5)}`;

    expect(redactSecrets('password: "hunter2supersecret"')).toBe('password=[redacted]');
    expect(redactedEvidence(`${openaiToken}\nnext line`)).toBe('[redacted:openai-key] next line');
  });

  it('only allows local preview targets', () => {
    expect(isAllowedSpiderTarget('http://localhost:5173')).toBe(true);
    expect(isAllowedSpiderTarget('https://127.0.0.1:3000/app')).toBe(true);
    expect(isAllowedSpiderTarget('https://abc.local-credentialless.webcontainer-api.io')).toBe(true);
    expect(isAllowedSpiderTarget('https://example.com')).toBe(false);
    expect(isAllowedSpiderTarget('http://user:pass@localhost:5173')).toBe(false);
    expect(isAllowedSpiderTarget('ftp://localhost:5173')).toBe(false);
  });

  it('resolves probe paths inside one allowed origin only', () => {
    expect(resolveSpiderProbeUrl('http://localhost:5173', '/api/health')?.toString()).toBe(
      'http://localhost:5173/api/health',
    );
    expect(resolveSpiderProbeUrl('http://localhost:5173', '//evil.example/collect')).toBeUndefined();
    expect(resolveSpiderProbeUrl('http://localhost:5173', '/\\evil.example')).toBeUndefined();
    expect(resolveSpiderProbeUrl('https://example.com', '/api/health')).toBeUndefined();
  });
});
