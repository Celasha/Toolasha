import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

describe('asset-manifest skills sprite resolution', () => {
    beforeEach(() => {
        vi.resetModules();
    });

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
        const url = await assetManifest.getSpriteUrl('skills');

        expect(url).toBe('/static/media/skills_sprite.abc123.svg');
    });

    test('returns null for skills when the manifest has no matching entry, not a guessed/hardcoded URL', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({
                ok: true,
                json: async () => ({
                    files: { 'static/media/items_sprite.xyz.svg': '/static/media/items_sprite.xyz.svg' },
                }),
            }))
        );

        const { default: assetManifest } = await import('./asset-manifest.js');

        expect(await assetManifest.getSpriteUrl('skills')).toBeNull();
    });

    test('does not resolve skills from an unrelated sprite name (e.g. combat_monsters_sprite)', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({
                ok: true,
                json: async () => ({
                    files: {
                        'static/media/combat_monsters_sprite.aaa.svg': '/static/media/combat_monsters_sprite.aaa.svg',
                    },
                }),
            }))
        );

        const { default: assetManifest } = await import('./asset-manifest.js');

        expect(await assetManifest.getSpriteUrl('skills')).toBeNull();
    });

    test('a failed manifest fetch degrades to null rather than throwing', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({ ok: false, status: 500 }))
        );

        const { default: assetManifest } = await import('./asset-manifest.js');

        expect(await assetManifest.getSpriteUrl('skills')).toBeNull();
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
