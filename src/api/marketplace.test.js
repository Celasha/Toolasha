import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest';

const createMocks = (isConnected) => {
    vi.doMock('../core/connection-state.js', () => ({
        default: {
            isConnected: vi.fn(() => isConnected),
        },
    }));

    const getJSON = vi.fn();
    const set = vi.fn(async () => true);
    vi.doMock('../core/storage.js', () => ({
        default: {
            getJSON,
            get: vi.fn(async () => 0),
            set,
            setJSON: vi.fn(),
        },
    }));

    vi.doMock('../features/market/network-alert.js', () => ({
        default: {
            hide: vi.fn(),
            show: vi.fn(),
        },
    }));

    return { getJSON, set };
};

describe('MarketAPI fetch', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.stubGlobal('fetch', vi.fn());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    test('first startup clears patches immediately before marking the migration complete', async () => {
        const { set } = createMocks(true);
        const { default: marketAPI } = await import('./marketplace.js');
        let cleared;
        let migrated;
        set.mockReturnValueOnce(
            new Promise((resolve) => {
                cleared = resolve;
            })
        ).mockReturnValueOnce(
            new Promise((resolve) => {
                migrated = resolve;
            })
        );
        const complete = vi.fn();
        const startup = marketAPI.loadPatches().then(complete);
        await Promise.resolve();
        expect(set.mock.calls).toEqual([[marketAPI.CACHE_KEY_PATCHES, {}, 'settings', true]]);
        cleared(true);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(complete).not.toHaveBeenCalled();
        expect(set.mock.calls).toEqual([
            [marketAPI.CACHE_KEY_PATCHES, {}, 'settings', true],
            [marketAPI.CACHE_KEY_MIGRATION, marketAPI.CURRENT_MIGRATION_VERSION, 'settings', true],
        ]);
        migrated(true);
        await startup;
        expect(complete).toHaveBeenCalledOnce();
    });

    test('returns cached data when disconnected', async () => {
        const cachedPayload = {
            marketData: { items: [] },
            timestamp: 123,
        };
        const { getJSON } = createMocks(false);
        getJSON.mockResolvedValue(cachedPayload);

        const { default: marketAPI } = await import('./marketplace.js');

        const result = await marketAPI.fetch(true);

        expect(result).toEqual(cachedPayload.marketData);
        expect(getJSON).toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    test('returns null when disconnected without cache', async () => {
        const { getJSON } = createMocks(false);
        getJSON.mockResolvedValue(null);

        const { default: marketAPI } = await import('./marketplace.js');

        const result = await marketAPI.fetch(true);

        expect(result).toBeNull();
        expect(fetch).not.toHaveBeenCalled();
    });
});

describe('Market API auto-refresh', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
        createMocks(false);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    test.each([
        ['marketplace', () => import('./marketplace.js'), 15],
        ['market values', () => import('./market-values.js'), 60],
    ])('%s refreshes once each interval and supports stop and restart', async (_, load, minutes) => {
        const { default: api } = await load();
        const fetchSpy = vi.spyOn(api, 'fetch').mockResolvedValue(null);
        const interval = minutes * 60 * 1000;
        api.startAutoRefresh();
        api.startAutoRefresh();
        await vi.advanceTimersByTimeAsync(interval - 1);
        expect(fetchSpy).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(interval);
        expect(fetchSpy).toHaveBeenCalledTimes(2);

        api.stopAutoRefresh();
        await vi.advanceTimersByTimeAsync(interval * 2);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
        api.startAutoRefresh();
        await vi.advanceTimersByTimeAsync(interval);
        expect(fetchSpy).toHaveBeenCalledTimes(3);
        api.stopAutoRefresh();
    });
});
