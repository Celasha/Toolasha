import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const kernel = vi.hoisted(() => ({ enabled: true, prepare: null }));

vi.mock('../../core/config.js', () => ({ default: { getSetting: () => 0 } }));
vi.mock('./kernel/kernel-service.js', () => ({
    isKernelEnabled: () => kernel.enabled,
    prepareKernelRuns: (shared, runs) => kernel.prepare(shared, runs),
    kernelMessageFor: (module, run) => {
        if (run.job && module) return { module, job: run.job };
        return run.skip ? { skip: run.skip } : undefined;
    },
}));

const {
    runSimulation,
    runLabyrinthSimulation,
    runLabyrinthAttempts,
    cancelSimulation,
    CHANNEL_DEFAULT,
    CHANNEL_TASKS,
} = await import('./combat-sim-runner.js');
const { runAllZonesSimulation, cancelAllZonesSimulation } = await import('./all-zones-runner.js');

const MODULE = { compiled: true };

/** A prepareKernelRuns() that answers when the test says so. */
function deferredPrepare() {
    const calls = [];
    kernel.prepare = (shared, runs) =>
        new Promise((resolve) => {
            calls.push({
                shared,
                runs,
                finish: () =>
                    resolve({ module: MODULE, runs: runs.map((run, index) => ({ job: { index, run }, skip: null })) }),
            });
        });
    return calls;
}

const settled = async (promise) => {
    try {
        await promise;
        return 'resolved';
    } catch (error) {
        return error.message;
    }
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('runs with the Metz kernel setting on', () => {
    let workers;

    beforeEach(() => {
        workers = [];
        kernel.enabled = true;
        class FakeWorker {
            constructor() {
                this.terminated = false;
                this.messages = [];
                workers.push(this);
            }
            postMessage(message) {
                this.messages.push(message);
            }
            terminate() {
                this.terminated = true;
            }
        }
        vi.stubGlobal('Worker', FakeWorker);
        vi.stubGlobal('Blob', class {});
        vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:fake', revokeObjectURL: () => {} });
    });

    afterEach(() => {
        cancelSimulation(CHANNEL_DEFAULT);
        cancelSimulation(CHANNEL_TASKS);
        cancelAllZonesSimulation(CHANNEL_DEFAULT);
        cancelAllZonesSimulation(CHANNEL_TASKS);
        vi.unstubAllGlobals();
    });

    const params = {
        gameData: { marker: 'data' },
        playerDTOs: [{ hrid: 'player1', hasMooPass: false }],
        zoneHrid: '/actions/combat/fly',
        difficultyTier: 1,
        hours: 2,
        communityBuffs: {},
    };

    test('the worker message carries the kernel job built for that run', async () => {
        const calls = deferredPrepare();
        const run = settled(runSimulation(params));

        expect(workers).toHaveLength(0);
        expect(calls).toHaveLength(1);
        expect(calls[0].shared.gameData).toBe(params.gameData);
        expect(calls[0].shared.playerDTOs).toBe(params.playerDTOs);
        expect(calls[0].runs).toEqual([
            {
                zoneHrid: '/actions/combat/fly',
                difficultyTier: 1,
                simulationTimeLimit: 2 * 3600e9,
                labyrinth: undefined,
            },
        ]);

        calls[0].finish();
        await tick();

        expect(workers).toHaveLength(1);
        const [message] = workers[0].messages;
        expect(message.type).toBe('start_simulation');
        expect(message.kernel.module).toBe(MODULE);
        expect(message.kernel.job.index).toBe(0);

        cancelSimulation();
        expect(await run).toBe('Cancelled');
    });

    test('a run that stays on the built-in simulator carries the reason instead', async () => {
        kernel.prepare = async (shared, runs) => ({
            module: null,
            runs: runs.map(() => ({ job: null, skip: { reason: 'unavailable', detail: 'HTTP 404' } })),
        });
        const run = settled(runSimulation(params));
        await tick();

        expect(workers[0].messages[0].kernel).toEqual({ skip: { reason: 'unavailable', detail: 'HTTP 404' } });

        cancelSimulation();
        expect(await run).toBe('Cancelled');
    });

    test('a run cancelled while the kernel is on its way never starts a worker', async () => {
        const calls = deferredPrepare();
        const run = settled(runSimulation(params));

        cancelSimulation();
        calls[0].finish();

        expect(await run).toBe('Cancelled');
        expect(workers).toHaveLength(0);
    });

    test('a newer run on the same channel replaces a waiting one; another channel is left alone', async () => {
        const calls = deferredPrepare();
        const first = settled(runSimulation(params));
        const task = settled(runSimulation(params, undefined, { channel: CHANNEL_TASKS }));
        const second = settled(runSimulation(params));

        for (const call of calls) call.finish();
        await tick();

        expect(await first).toBe('Cancelled');
        expect(workers).toHaveLength(2);
        expect(workers.every((worker) => !worker.terminated)).toBe(true);

        cancelSimulation(CHANNEL_DEFAULT);
        cancelSimulation(CHANNEL_TASKS);
        expect(await second).toBe('Cancelled');
        expect(await task).toBe('Cancelled');
    });

    test('a Lab Sim room and each share of a clear-rate run get their own job', async () => {
        const calls = deferredPrepare();
        const lab = { ...params, monsterHrid: '/monsters/cyclops', roomLevel: 120, crates: ['/items/crate'] };

        const room = settled(runLabyrinthSimulation(lab));
        expect(calls[0].runs[0].labyrinth).toEqual({
            monsterHrid: '/monsters/cyclops',
            roomLevel: 120,
            crates: ['/items/crate'],
        });
        calls[0].finish();
        await tick();
        expect(workers[0].messages[0].kernel.job.index).toBe(0);

        const attempts = settled(runLabyrinthAttempts({ ...lab, attempts: 10, workers: 4 }));
        expect(await room).toBe('Cancelled');
        expect(calls[1].runs.map((run) => run.labyrinth.maxAttempts)).toEqual([3, 3, 2, 2]);
        calls[1].finish();
        await tick();

        const started = workers.slice(1);
        expect(started).toHaveLength(4);
        expect(started.map((worker) => worker.messages[0].kernel.job.index)).toEqual([0, 1, 2, 3]);
        expect(started.map((worker) => worker.messages[0].labyrinth.maxAttempts)).toEqual([3, 3, 2, 2]);

        cancelSimulation();
        expect(await attempts).toBe('Cancelled');
    });

    test('All Zones hands the coordinator one kernel entry per zone, in zone order', async () => {
        const calls = deferredPrepare();
        const zones = [
            { zoneHrid: '/actions/combat/fly', difficultyTier: 0 },
            { zoneHrid: '/actions/combat/rat', difficultyTier: 2 },
        ];
        const run = settled(runAllZonesSimulation({ ...params, zones }));

        expect(workers).toHaveLength(0);
        expect(calls[0].shared.simulationTimeLimit).toBe(2 * 3600e9);
        expect(calls[0].runs).toEqual(zones);
        calls[0].finish();
        await tick();

        const [message] = workers[0].messages;
        expect(message.type).toBe('start_all_zones');
        expect(message.kernelRuns.map((entry) => entry.job.run.zoneHrid)).toEqual(zones.map((zone) => zone.zoneHrid));
        expect(message.kernelRuns[0].module).toBe(MODULE);

        cancelAllZonesSimulation();
        expect(await run).toBe('Cancelled');
    });

    test('an All Zones run cancelled while the kernel is on its way never starts', async () => {
        const calls = deferredPrepare();
        const run = settled(runAllZonesSimulation({ ...params, zones: [{ zoneHrid: '/actions/combat/fly' }] }));

        cancelAllZonesSimulation();
        calls[0].finish();

        expect(await run).toBe('Cancelled');
        expect(workers).toHaveLength(0);
    });
});

describe('runs with the Metz kernel setting off', () => {
    let workers;

    beforeEach(() => {
        workers = [];
        kernel.enabled = false;
        kernel.prepare = () => {
            throw new Error('must not be asked');
        };
        class FakeWorker {
            constructor() {
                this.messages = [];
                workers.push(this);
            }
            postMessage(message) {
                this.messages.push(message);
            }
            terminate() {}
        }
        vi.stubGlobal('Worker', FakeWorker);
        vi.stubGlobal('Blob', class {});
        vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:fake', revokeObjectURL: () => {} });
    });

    afterEach(() => {
        cancelSimulation();
        cancelAllZonesSimulation();
        vi.unstubAllGlobals();
    });

    test('the worker starts at once and its message is the one it always was', async () => {
        const params = {
            gameData: {},
            playerDTOs: [],
            zoneHrid: '/actions/combat/fly',
            difficultyTier: 0,
            hours: 1,
            communityBuffs: {},
        };
        const sim = settled(runSimulation(params));
        const zones = settled(runAllZonesSimulation({ ...params, zones: [{ zoneHrid: '/actions/combat/fly' }] }));

        // No waiting: both workers exist before this function gives up control
        expect(workers).toHaveLength(2);
        expect('kernel' in workers[0].messages[0]).toBe(false);
        expect(workers[1].messages[0].kernelRuns).toBeUndefined();

        cancelSimulation();
        cancelAllZonesSimulation();
        expect(await sim).toBe('Cancelled');
        expect(await zones).toBe('Cancelled');
    });
});
