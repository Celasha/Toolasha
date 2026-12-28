import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

describe('asset-manifest skills sprite resolution', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => vi.unstubAllGlobals());
    test('resolves a skills_sprite entry from the manifest', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({
                ok: true,
                json: async () => ({
                    files: {
                        'static/media/skills_sprite.abc123.svg': '/static/media/skills_sprite.abc123.svg',
                    },
                }),
            }))
        );

        const { default: assetManifest } = await import('./asset-manifest.js');
        const urls = await Promise.all([assetManifest.getSpriteUrl('skills'), assetManifest.getSpriteUrl('skills')]);
        expect(urls).toEqual(['/static/media/skills_sprite.abc123.svg', '/static/media/skills_sprite.abc123.svg']);
        expect(await assetManifest.getSpriteUrl('skills')).toBe(urls[0]);
        expect(fetch).toHaveBeenCalledExactlyOnceWith('https://www.milkywayidle.com/asset-manifest.json');
    });

    test('unrelated item and monster sprites do not resolve a skills URL', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({
                ok: true,
                json: async () => ({
                    files: {
                        'static/media/items_sprite.xyz.svg': '/static/media/items_sprite.xyz.svg',
                        'static/media/combat_monsters_sprite.aaa.svg': '/static/media/combat_monsters_sprite.aaa.svg',
                    },
                }),
            }))
        );
        const { default: assetManifest } = await import('./asset-manifest.js');
        expect(await assetManifest.getSpriteUrl('skills')).toBeNull();
        expect(fetch).toHaveBeenCalledWith('https://www.milkywayidle.com/asset-manifest.json');
    });

    test('a failed fetch returns null and the next lookup retries', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({ ok: false, status: 500 }))
        );

        const { default: assetManifest } = await import('./asset-manifest.js');

        expect(await assetManifest.getSpriteUrl('skills')).toBeNull();
        fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ 'skills_sprite.abc.svg': '/retry.svg' }) });
        expect(await assetManifest.getSpriteUrl('skills')).toBe('/retry.svg');
    });
});

describe('asset-manifest sprite resolution from the game bundle', () => {
    const NAMES = ['actions', 'items', 'combat_monsters', 'misc', 'abilities', 'skills'];
    const manifest = {
        files: Object.fromEntries(
            NAMES.map((n) => [`static/media/${n}_sprite.0ld.svg`, `/static/media/${n}_sprite.0ld.svg`])
        ),
    };

    function stubFetch(bundle) {
        const fetchMock = vi.fn(async (url) => ({
            ok: true,
            text: async () => bundle,
            json: async () => (url.endsWith('asset-manifest.json') ? manifest : {}),
        }));
        vi.stubGlobal('fetch', fetchMock);
        return fetchMock;
    }

    beforeEach(() => {
        vi.resetModules();
        vi.stubGlobal('document', {
            querySelector: () => ({ src: 'https://example.test/static/js/main.abc.chunk.js' }),
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    test('prefers the files the running bundle names over a stale manifest', async () => {
        const fetchMock = stubFetch(NAMES.map((n) => `a.p+"static/media/${n}_sprite.cf5.svg"`).join(','));

        const { default: assetManifest } = await import('./asset-manifest.js');

        expect(await assetManifest.getSpriteUrl('monsters')).toBe('/static/media/combat_monsters_sprite.cf5.svg');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    test('falls back to the manifest for a sprite the bundle does not name', async () => {
        stubFetch('a.p+"static/media/items_sprite.cf5.svg"');

        const { default: assetManifest } = await import('./asset-manifest.js');

        expect(await assetManifest.getSpriteUrl('items')).toBe('/static/media/items_sprite.cf5.svg');
        expect(await assetManifest.getSpriteUrl('monsters')).toBe('/static/media/combat_monsters_sprite.0ld.svg');
    });
});
