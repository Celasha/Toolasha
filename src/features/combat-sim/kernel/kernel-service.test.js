import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { makeCatalog, makeGameData, makePlayerDTO } from './kernel-test-fixtures.js';

const state = vi.hoisted(() => ({
    setting: true,
    pin: { repository: 'Owner/Repo', commit: 'c0ffee', file: 'metz-kernel.wasm', sha256: '', bytes: 0 },
    info: null,
}));

vi.mock('../../../core/config.js', () => ({
    default: { getSetting: (key) => (key === 'combatSim_useMetzKernel' ? state.setting : undefined) },
}));
vi.mock('./kernel-pin.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, KERNEL_PIN: state.pin };
});
vi.mock('./kernel-loader.js', () => ({
    KERNEL_ABI: 1,
    instantiateKernel: async () => ({ info: () => state.info }),
}));

const { getKernel, isKernelEnabled, kernelMessageFor, prepareKernelRuns, resetKernelForTests, warmKernel } =
    await import('./kernel-service.js');
const { kernelUrl, KERNEL_PIN } = await import('./kernel-pin.js');

const FILE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 42]);
const MODULE = { compiled: true };

describe('kernel service', () => {
    let fetchMock;
    let gameData;
    let shared;

    beforeEach(() => {
        resetKernelForTests();
        gameData = makeGameData();
        state.setting = true;
        state.pin.sha256 = createHash('sha256').update(FILE).digest('hex');
        state.pin.bytes = FILE.length;
        state.info = { abi: 1, features: { zones: true, labyrinth: true }, catalog: makeCatalog(gameData) };
        shared = { gameData, playerDTOs: [makePlayerDTO()], extraBuffsByPlayer: {}, simulationTimeLimit: 3600e9 };
        fetchMock = vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => FILE.slice().buffer }));
        vi.stubGlobal('fetch', fetchMock);
        vi.stubGlobal('WebAssembly', { compile: vi.fn(async () => MODULE) });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    const zoneRun = { zoneHrid: '/actions/combat/fly', difficultyTier: 0 };

    test('with the setting off nothing is fetched and a worker message gets no kernel field', async () => {
        state.setting = false;

        const prepared = await prepareKernelRuns(shared, [zoneRun, zoneRun]);

        expect(isKernelEnabled()).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(prepared).toEqual({
            module: null,
            runs: [
                { job: null, skip: null },
                { job: null, skip: null },
            ],
        });
        expect(kernelMessageFor(prepared.module, prepared.runs[0])).toBeUndefined();
        expect(await warmKernel()).toBe(false);
    });

    test('the pinned file is fetched once, from jsDelivr at the pinned commit, and nothing is sent', async () => {
        const [first, second] = await Promise.all([
            prepareKernelRuns(shared, [zoneRun]),
            prepareKernelRuns(shared, [zoneRun]),
        ]);
        await prepareKernelRuns(shared, [zoneRun]);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('https://cdn.jsdelivr.net/gh/Owner/Repo@c0ffee/metz-kernel.wasm');
        expect(url).toBe(kernelUrl(KERNEL_PIN));
        expect(options.credentials).toBe('omit');
        expect(options.method).toBeUndefined();
        expect(options.body).toBeUndefined();

        expect(first.module).toBe(MODULE);
        expect(first.runs[0].skip).toBeNull();
        expect(first.runs[0].job.zone).toBe('/actions/combat/fly');
        expect(second.runs[0].job.hours).toBe(1);
        expect(kernelMessageFor(first.module, first.runs[0])).toEqual({ module: MODULE, job: first.runs[0].job });
        expect(await warmKernel()).toBe(true);
    });

    test('a file that is not the pinned one is never compiled, and the run stays on the built-in simulator', async () => {
        state.pin.sha256 = 'f'.repeat(64);

        const prepared = await prepareKernelRuns(shared, [zoneRun]);

        expect(WebAssembly.compile).not.toHaveBeenCalled();
        expect(prepared.module).toBeNull();
        expect(prepared.runs[0].job).toBeNull();
        expect(prepared.runs[0].skip.reason).toBe('unavailable');
        expect(kernelMessageFor(prepared.module, prepared.runs[0])).toEqual({ skip: prepared.runs[0].skip });
    });

    test('a wrong size, an HTTP error and a network error all end the same way', async () => {
        state.pin.bytes = FILE.length + 1;
        expect((await prepareKernelRuns(shared, [zoneRun])).runs[0].skip.detail).toMatch(/size 9, expected 10/);

        resetKernelForTests();
        state.pin.bytes = FILE.length;
        fetchMock.mockImplementationOnce(async () => ({ ok: false, status: 404 }));
        expect((await prepareKernelRuns(shared, [zoneRun])).runs[0].skip.detail).toBe('HTTP 404');

        resetKernelForTests();
        fetchMock.mockImplementationOnce(async () => {
            throw new TypeError('Failed to fetch');
        });
        const prepared = await prepareKernelRuns(shared, [zoneRun]);
        expect(prepared.runs[0].skip).toEqual({ reason: 'unavailable', detail: 'Failed to fetch' });
        expect(WebAssembly.compile).not.toHaveBeenCalled();
    });

    test('a failed load is not tried again for five minutes', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(1_000_000);
        fetchMock.mockImplementationOnce(async () => ({ ok: false, status: 503 }));

        await expect(getKernel()).rejects.toMatchObject({ reason: 'unavailable', detail: 'HTTP 503' });
        vi.setSystemTime(1_000_000 + 4 * 60 * 1000);
        await expect(getKernel()).rejects.toMatchObject({ reason: 'unavailable', detail: 'HTTP 503' });
        expect(fetchMock).toHaveBeenCalledTimes(1);

        vi.setSystemTime(1_000_000 + 6 * 60 * 1000);
        expect((await getKernel()).module).toBe(MODULE);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    test('each run of a batch gets its own answer', async () => {
        gameData.combatMonsterDetailMap['/monsters/cyclops'].experience = 5;
        state.info.features = { zones: true };

        const prepared = await prepareKernelRuns(shared, [
            zoneRun,
            { zoneHrid: '/actions/combat/nowhere', difficultyTier: 0 },
            { ...zoneRun, labyrinth: { monsterHrid: '/monsters/cyclops', roomLevel: 100, crates: [] } },
        ]);

        expect(prepared.runs[0].job.zone).toBe('/actions/combat/fly');
        expect(prepared.runs[1]).toEqual({ job: null, skip: { reason: 'setup', detail: '/actions/combat/nowhere' } });
        expect(prepared.runs[2]).toEqual({ job: null, skip: { reason: 'setup', detail: 'labyrinth' } });

        state.info.features = { zones: true, labyrinth: true };
        resetKernelForTests();
        const again = await prepareKernelRuns(shared, [
            { ...zoneRun, labyrinth: { monsterHrid: '/monsters/cyclops', roomLevel: 100, crates: [] } },
        ]);
        expect(again.runs[0].skip).toEqual({ reason: 'gameData', detail: '/monsters/cyclops' });
    });
});
