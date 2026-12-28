/**
 * Tests for Storage write-durability fixes (TLA-007)
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

// ── Fake IndexedDB plumbing ──────────────────────────────────────────────────

function makeFakeDb(shouldFail = false) {
    const store = {};
    return {
        _store: store,
        _shouldFail: shouldFail,
        close() {},
        transaction(_stores, _mode) {
            const db = this;
            return {
                objectStore() {
                    return {
                        put(value, key) {
                            const req = {};
                            Promise.resolve().then(() => {
                                if (db._shouldFail) {
                                    req.error = new Error('fake IDB failure');
                                    req.onerror?.();
                                } else {
                                    store[key] = value;
                                    req.onsuccess?.();
                                }
                            });
                            return req;
                        },
                    };
                },
            };
        },
    };
}

// ── Fresh Storage instance per test ─────────────────────────────────────────

async function makeStorage({ devStandalone = false } = {}) {
    vi.resetModules();
    if (devStandalone) {
        globalThis.__TOOLASHA_BUILD_CHANNEL__ = 'dev-standalone';
    } else {
        delete globalThis.__TOOLASHA_BUILD_CHANNEL__;
    }
    return (await import('./storage.js')).default;
}

describe('Storage write durability (TLA-007)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        delete globalThis.__TOOLASHA_BUILD_CHANNEL__;
    });

    test('DB closes before debounce fires: value is requeued and survives', async () => {
        const s = await makeStorage();
        const goodDb = makeFakeDb(false);
        s.db = goodDb;

        const settled = vi.fn();
        const writePromise = s.set('myKey', 'hello', 'settings').finally(settled);

        // DB goes away before timer fires
        s.db = null;

        // Advance timer — save attempt will fail (db is null, _saveToIndexedDB throws / returns false)
        await vi.runAllTimersAsync();

        // Value must still be in pendingWrites for reconnect to retry
        expect(s.pendingWrites.has('settings:myKey')).toBe(true);
        expect(settled).not.toHaveBeenCalled();

        // Now reconnect and flush
        s.db = goodDb;
        await s.flushAll();

        expect(await writePromise).toBe(true);
        expect(settled).toHaveBeenCalledTimes(1);
        expect(goodDb._store['myKey']).toBe('hello');
    });

    test('transaction throws after timer fires: value is requeued', async () => {
        const s = await makeStorage();
        s.db = {
            transaction() {
                throw new Error('closed');
            },
        };

        s.set('k', 42, 'settings');

        await vi.runAllTimersAsync();

        // After failure the entry must still be owned
        expect(s.pendingWrites.size).toBe(1);
        expect(s.pendingWrites.get('settings:k').value).toBe(42);
    });

    test('DB closes during flushAll: failed entries remain pending', async () => {
        const s = await makeStorage();
        s.db = makeFakeDb();
        const first = s.set('a', 1);
        const second = s.set('b', 2);
        const flush = s.flushAll();
        s.db = null;
        await flush;

        expect(await Promise.all([first, second])).toEqual([true, false]);
        expect(s.pendingWrites.has('settings:a')).toBe(false);
        expect(s.pendingWrites.get('settings:b').value).toBe(2);
    });

    test('three writes to one key during failure: only newest value persists', async () => {
        const s = await makeStorage();
        s.db = makeFakeDb(true);
        const first = s.set('x', 'first');
        await vi.runAllTimersAsync();
        expect(s.pendingWrites.has('settings:x')).toBe(true);
        const second = s.set('x', 'second');
        const third = s.set('x', 'third');
        s.db._shouldFail = false;
        await vi.runAllTimersAsync();
        expect(await Promise.all([first, second, third])).toEqual([true, true, true]);
        expect(s.db._store.x).toBe('third');
    });

    test('an older in-flight failure cannot overwrite a newer immediate write on retry', async () => {
        const s = await makeStorage();
        s.db = makeFakeDb();
        let fail;
        vi.spyOn(s, '_saveToIndexedDB').mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    fail = () => resolve(false);
                })
        );

        const older = s.set('z', 'old');
        vi.advanceTimersByTime(s.SAVE_DEBOUNCE_DELAY);
        expect(await s.set('z', 'new', 'settings', true)).toBe(true);
        fail();
        expect(await older).toBe(false);
        await s.flushAll();

        expect(s.db._store.z).toBe('new');
        expect(s.pendingWrites.size).toBe(0);
        expect(s._inFlightWrites.size).toBe(0);
    });

    test('a continuous burst shares one completion promise, one timer and one write', async () => {
        const s = await makeStorage();
        s.db = makeFakeDb();
        const write = vi.spyOn(s, '_saveToIndexedDB');
        const promises = new Set();
        for (let i = 0; i < 1000; i++) {
            promises.add(i % 2 ? s.set('burst', i) : s.setJSON('burst', i));
        }
        expect(promises.size).toBe(1);
        expect(vi.getTimerCount()).toBe(1);
        expect(write).not.toHaveBeenCalled();
        await vi.runAllTimersAsync();
        expect(await Promise.all(promises)).toEqual([true]);
        expect(write).toHaveBeenCalledTimes(1);
        expect(s.db._store.burst).toBe(999);
        expect(s._inFlightWrites.size).toBe(0);
    });

    test('a write during a flush has its own completion and preserves numeric IndexedDB keys', async () => {
        const s = await makeStorage();
        s.db = makeFakeDb();
        const write = vi.spyOn(s, '_saveToIndexedDB');
        const first = s.set(42, 'previous', 'actionProgress');
        const flush = s.flushAll();
        const next = s.set(42, 'current', 'actionProgress');
        expect(next).not.toBe(first);
        await flush;
        expect(await first).toBe(true);
        expect(write).toHaveBeenCalledWith(42, 'previous', 'actionProgress');
        expect(s.pendingWrites.get('actionProgress:42').value).toBe('current');
        s.cleanupPendingWrites();
        expect(await next).toBe(false);
    });

    test('a failed flush does not leave a settled promise attached to the next batch', async () => {
        const s = await makeStorage();
        s.db = makeFakeDb(true);
        const first = s.set('k', 'previous');
        await s.flushAll();
        expect(await first).toBe(false);
        s.db._shouldFail = false;
        const next = s.set('k', 'current');
        expect(next).not.toBe(first);
        await vi.runAllTimersAsync();
        expect(await next).toBe(true);
        expect(s.db._store.k).toBe('current');
    });

    test('TLA-025: an immediate write supersedes an older still-pending debounced write to the same key', async () => {
        const s = await makeStorage();
        const goodDb = makeFakeDb(false);
        s.db = goodDb;

        const debouncedPromise = s.set('shared', 'A', 'settings'); // pending, timer not fired yet
        const immediatePromise = s.set('shared', 'B', 'settings', true); // supersedes it right away

        expect(await immediatePromise).toBe(true);
        expect(goodDb._store['shared']).toBe('B');

        // Let the old debounce timer's opportunity pass - it must be a no-op, not overwrite B with A.
        await vi.runAllTimersAsync();
        expect(goodDb._store['shared']).toBe('B');

        // The superseded debounced caller must still resolve rather than hang forever.
        expect(await debouncedPromise).toBe(true);
        expect(s.pendingWrites.has('settings:shared')).toBe(false);
    });

    test('cleanupPendingWrites resolves all pending promises with false', async () => {
        const s = await makeStorage();
        s.db = makeFakeDb(false);

        const p1 = s.set('p', 1, 'settings');
        const p2 = s.set('q', 2, 'settings');

        s.cleanupPendingWrites();

        const [r1, r2] = await Promise.all([p1, p2]);
        expect(r1).toBe(false);
        expect(r2).toBe(false);
        expect(s.pendingWrites.size).toBe(0);
        expect(s._inFlightWrites.size).toBe(0);
    });

    test('coalesced promises all resolve consistently after successful flush', async () => {
        const s = await makeStorage();
        const goodDb = makeFakeDb(false);
        s.db = goodDb;

        const p1 = s.set('c', 'v1', 'settings');
        const p2 = s.set('c', 'v2', 'settings');
        const p3 = s.set('c', 'v3', 'settings');

        const write = vi.spyOn(s, '_saveToIndexedDB');
        await s.flushAll();
        expect(await Promise.all([p1, p2, p3])).toEqual([true, true, true]);
        await vi.runAllTimersAsync();
        expect(write).toHaveBeenCalledTimes(1);
        expect(goodDb._store['c']).toBe('v3');
    });
});

describe('Storage database identity and VersionError safety (TLA-022)', () => {
    afterEach(() => {
        delete globalThis.__TOOLASHA_BUILD_CHANNEL__;
        vi.unstubAllGlobals();
    });

    test.each([false, true])('a blocked open resumes the same request (failure=%s)', async (fails) => {
        const s = await makeStorage();
        const stale = { close: vi.fn() };
        s.db = stale;
        const request = {};
        const open = vi.fn(() => request);
        vi.stubGlobal('indexedDB', { open });
        const pending = s.openDatabase();
        request.onblocked();
        expect(stale.close).toHaveBeenCalledTimes(1);
        expect(open).toHaveBeenCalledTimes(1);
        if (fails) {
            request.error = new Error('open failed');
            request.onerror();
            await expect(pending).rejects.toBe(request.error);
            expect(s.db).toBeNull();
        } else {
            request.result = {};
            request.onsuccess();
            await pending;
            expect(s.db).toBe(request.result);
        }
    });

    test.each([{ existing: [] }, { existing: ['settings', 'actionProgress'] }])(
        'upgrade creates missing stores alongside $existing',
        async ({ existing }) => {
            const s = await makeStorage();
            const request = {};
            vi.stubGlobal('indexedDB', { open: () => request });
            const expected = [
                'settings',
                'rerollSpending',
                'dungeonRuns',
                'teamRuns',
                'combatExport',
                'unifiedRuns',
                'marketListings',
                'combatStats',
                'xpHistory',
                'alchemyHistory',
                'labyrinth',
                'guildHistory',
                'networthHistory',
                'collections',
                'queueSnapshots',
                'lootLogHistory',
                'leaderboardHistory',
                'actionProgress',
                'characterActivityStatus',
                'openableAnalytics',
            ];
            const added = [];
            request.result = {
                objectStoreNames: { contains: (name) => existing.includes(name) },
                createObjectStore: (name) => added.push(name),
            };
            const pending = s.openDatabase();
            request.onupgradeneeded({ target: request });
            request.onsuccess();
            await pending;
            expect(added).toEqual(expected.filter((name) => !existing.includes(name)));
        }
    );

    test('has allows the old sentinel string as stored data', async () => {
        const s = await makeStorage();
        s.db = makeFakeDb();
        vi.spyOn(s, 'get')
            .mockResolvedValueOnce('__STORAGE_CHECK__')
            .mockImplementation(async (_key, _store, missing) => missing);
        expect(await s.has('value')).toBe(true);
        expect(await s.has('absent')).toBe(false);
    });

    test('STORAGE-DEV-1: production storage keeps the released ToolashaDB namespace', async () => {
        const s = await makeStorage();
        expect(s.dbName).toBe('ToolashaDB');
    });

    test('STORAGE-DEV-2/3: standalone dev storage is isolated and schema-scoped', async () => {
        const s = await makeStorage({ devStandalone: true });
        expect(s.dbName).toBe(`ToolashaDB-dev-v${s.dbVersion}`);
    });

    test('STORAGE-DEV-5: removing the dev build marker returns to the production database identity', async () => {
        const dev = await makeStorage({ devStandalone: true });
        expect(dev.dbName).not.toBe('ToolashaDB');

        const stable = await makeStorage();
        expect(stable.dbName).toBe('ToolashaDB');
    });

    test('STORAGE-DEV-7/8: VersionError preserves the database and reports a newer-schema diagnostic', async () => {
        const s = await makeStorage();
        const request = {};
        const deleteDatabase = vi.fn();
        const versionError = new Error('requested version is lower than existing version');
        versionError.name = 'VersionError';

        vi.stubGlobal('indexedDB', {
            open: vi.fn(() => {
                queueMicrotask(() => {
                    request.error = versionError;
                    request.onerror?.();
                });
                return request;
            }),
            deleteDatabase,
        });

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await expect(s.openDatabase()).rejects.toMatchObject({ name: 'VersionError' });
        expect(deleteDatabase).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('newer Toolasha schema'), versionError);
    });
});
