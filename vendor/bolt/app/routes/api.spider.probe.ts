import type { ActionFunctionArgs } from 'react-router';
import { z } from 'zod';
import { redactSecrets, resolveSpiderProbeUrl } from '~/lib/common/spider';

/**
 * Apex Spider's local-preview probe.
 *
 * Scope is deliberately narrow: same-origin WebContainer previews and loopback
 * URLs only, GET only, no redirects, no credentials, small response cap. This
 * is not a general-purpose web requester.
 */

const probeSchema = z
  .object({
    url: z.string().min(1).max(2048),
    path: z.string().max(512).optional(),
    probeToken: z
      .string()
      .regex(/^[A-Za-z0-9]{8,64}$/)
      .optional(),
  })
  .strict();

const HEADER_ALLOWLIST = [
  'content-type',
  'content-security-policy',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'strict-transport-security',
  'cache-control',
  'permissions-policy',
  'server',
] as const;

const MAX_BODY_CHARS = 12_000;
const PROBE_TIMEOUT_MS = 6_000;

async function readLimitedBody(body: ReadableStream<Uint8Array> | null): Promise<string> {
  if (!body) {
    return '';
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];

  let total = 0;

  try {
    while (total < MAX_BODY_CHARS) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      if (!value) {
        continue;
      }

      const remaining = MAX_BODY_CHARS - total;
      chunks.push(value.slice(0, remaining));
      total += Math.min(value.byteLength, remaining);

      if (total >= MAX_BODY_CHARS) {
        await reader.cancel();
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);

  let offset = 0;

  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder('utf8', { fatal: false }).decode(merged);
}

function cookieHeaders(headers: Headers): string[] {
  const withSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  return withSetCookie.getSetCookie?.() ?? (headers.get('set-cookie') ? [headers.get('set-cookie') as string] : []);
}

function describeCookie(header: string) {
  const [pair, ...parts] = header.split(';').map((part) => part.trim());
  const name = pair?.split('=')[0] || 'cookie';

  return { name, flags: parts.map((part) => part.toLowerCase()) };
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  }

  const parsed = probeSchema.safeParse(await request.json().catch(() => undefined));

  if (!parsed.success) {
    return Response.json({ error: 'Invalid Spider probe request.' }, { status: 400 });
  }

  const target = resolveSpiderProbeUrl(parsed.data.url, parsed.data.path ?? '/');

  if (!target) {
    return Response.json({ error: 'Spider may only probe the active Apex preview or loopback.' }, { status: 403 });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const response = await fetch(target, {
      method: 'GET',
      redirect: 'manual',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5',
        'user-agent': 'ApexSpider/1.0 (local preview security review)',
      },
    });

    const rawBody = await readLimitedBody(response.body);
    const headers: Record<string, string> = {};

    for (const name of HEADER_ALLOWLIST) {
      const value = response.headers.get(name);

      if (value) {
        headers[name] = redactSecrets(value).slice(0, 500);
      }
    }

    const probeToken = parsed.data.probeToken;
    const reflectionIndex = probeToken ? rawBody.indexOf(probeToken) : -1;

    const reflection = probeToken
      ? {
          found: reflectionIndex >= 0,
          snippet:
            reflectionIndex >= 0
              ? redactSecrets(
                  rawBody.slice(Math.max(0, reflectionIndex - 80), reflectionIndex + probeToken.length + 80),
                )
              : null,
        }
      : { found: false, snippet: null };

    return Response.json({
      ok: response.ok,
      status: response.status,
      finalUrl: target.toString(),
      contentType: response.headers.get('content-type') ?? '',
      truncated: rawBody.length >= MAX_BODY_CHARS,
      headers,
      cookies: cookieHeaders(response.headers).map(describeCookie),
      body: redactSecrets(rawBody),
      reflection,
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error && error.name === 'AbortError'
            ? 'Probe timed out.'
            : 'Probe could not reach the local preview.',
      },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
}
