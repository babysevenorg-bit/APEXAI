import { describe, expect, it } from 'vitest';
import { action } from './api.spider.probe';

function probeRequest(body: unknown) {
  return new Request('http://localhost/api/spider/probe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Spider local preview probe route', () => {
  it('rejects non-GET targets outside the local preview allowlist', async () => {
    const response = await action({ request: probeRequest({ url: 'https://example.com', path: '/' }) } as any);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining('active Apex preview') });
  });

  it('rejects credentials and protocol-relative probe paths', async () => {
    const credentials = await action({
      request: probeRequest({ url: 'http://user:pass@localhost:5173', path: '/' }),
    } as any);
    const escape = await action({
      request: probeRequest({ url: 'http://localhost:5173', path: '//evil.example/collect' }),
    } as any);

    expect(credentials.status).toBe(403);
    expect(escape.status).toBe(403);
  });

  it('rejects malformed requests', async () => {
    const response = await action({ request: probeRequest({ url: 42 }) } as any);

    expect(response.status).toBe(400);
  });
});
