import { afterEach, describe, expect, it, vi } from 'vitest';
import { webImageSearch } from './webTools.server';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('webImageSearch', () => {
  it('returns openly licensed image candidates with attribution metadata', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            query: {
              pages: {
                '123': {
                  title: 'File:Example mountain.jpg',
                  imageinfo: [
                    {
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/example/800px-example.jpg',
                      url: 'https://upload.wikimedia.org/wikipedia/commons/example/example.jpg',
                      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Example_mountain.jpg',
                      extmetadata: {
                        Artist: { value: '<a href="https://example.com">Ada Lovelace</a>' },
                        LicenseShortName: { value: 'CC BY-SA 4.0' },
                        ImageDescription: { value: 'A mountain <b> panorama </b>' },
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );

    vi.stubGlobal('fetch', fetchMock);

    const results = await webImageSearch('mountain panorama', 4);

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(new URL(String(fetchMock.mock.calls[0][0])).origin).toBe('https://commons.wikimedia.org');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: 'Example mountain.jpg',
      imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/example/800px-example.jpg',
      thumbnailUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/example/800px-example.jpg',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Example_mountain.jpg',
      author: 'Ada Lovelace',
      license: 'CC BY-SA 4.0',
      description: 'A mountain panorama',
      source: 'Wikimedia Commons',
    });
  });

  it('skips image candidates with non-public URLs', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            query: {
              pages: {
                '1': {
                  title: 'File:Local.jpg',
                  imageinfo: [
                    {
                      url: 'http://127.0.0.1:8080/local.jpg',
                      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Local.jpg',
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );

    vi.stubGlobal('fetch', fetchMock);

    await expect(webImageSearch('local')).resolves.toEqual([]);
  });
});
